/**
 * The browser's HTTP surface for the wall. One prefix route
 * `/api/todo-wall` registered through the Host's `webServer`:
 *
 *   GET  /api/todo-wall/state    → { ok, data: snapshot }
 *   GET  /api/todo-wall/health   → { ok, version, counts, dataFile }
 *   POST /api/todo-wall/action   → { action, ...payload } → { ok, result, data }
 *   GET  /api/todo-wall/deskbox  → { ok, result: status } (no DeskBox I/O)
 *   POST /api/todo-wall/deskbox/sync → { ok, result: summary, data: snapshot }
 *
 * Admission is `anonymous` on purpose: DSH's connection layer still applies
 * its Host/Origin source checks to anonymous routes, and the data is a local
 * personal file that local processes can already read and write directly.
 * Leaving the credential requirement off keeps plain local tooling (curl,
 * scripts on the Host) usable for backups and diagnostics. Browser callers are
 * further fenced here: a present Origin must match this Host, POST bodies must
 * be JSON, cross-site fetch metadata and simple-form content types are refused.
 *
 * @module dsh-todo-wall/routes
 */
import { WallError, LIMITS } from './util.js'

/** Route prefix; the client resolves it against the document base. */
export const ROUTE_BASE = '/api/todo-wall'

const MAX_BODY_BYTES = 12 * 1024 * 1024

/**
 * Write one JSON response.
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {unknown} body
 * @param {Record<string, string>} [headers]
 */
function sendJson(res, status, body, headers = {}) {
  if (res.writableEnded) return
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...headers,
  })
  res.end(text)
}

/** Is the request's Origin the same authority as its Host? */
function sameOrigin(request) {
  const origin = request.headers.origin
  if (typeof origin !== 'string' || origin === '') return true
  if (origin === 'null') return false
  try {
    const host = request.headers.host
    if (typeof host !== 'string' || host === '') return false
    const parsed = new URL(origin)
    return parsed.host.toLowerCase() === host.toLowerCase()
  } catch {
    return false
  }
}

/** Refuse browser cross-site posts before reading any body. */
function browserFenceOk(request) {
  if (!sameOrigin(request)) return false
  const site = request.headers['sec-fetch-site']
  if (typeof site === 'string' && site !== '' && site !== 'same-origin' && site !== 'same-site' && site !== 'none') {
    return false
  }
  return true
}

/**
 * Read and parse a JSON request body with a hard size limit.
 * @param {import('node:http').IncomingMessage} request
 * @param {number} limit
 * @returns {Promise<any>}
 */
async function readJsonBody(request, limit) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > limit) throw new WallError('too_large', '内容太大了，无法处理', 413)
    chunks.push(buffer)
  }
  if (size === 0) throw new WallError('invalid_json', '请求内容为空', 400)
  let text = Buffer.concat(chunks).toString('utf8')
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  try {
    return JSON.parse(text)
  } catch {
    throw new WallError('invalid_json', '请求内容不是有效的 JSON', 400)
  }
}

/**
 * Build the route list for `ctx.webServer.register`.
 * @param {object} options
 * @param {import('./store.js').WallStore} options.store
 * @param {string} options.version
 * @param {{ getStatus: () => object, syncNow: (options?: object) => Promise<{ summary: object }> }} [options.deskbox]
 * @param {{ info?: Function, warn?: Function, error?: Function }} [options.logger]
 * @returns {object[]}
 */
export function createRoutes({ store, version, logger, deskbox = null }) {
  const deskboxStatus = () => (deskbox
    ? deskbox.getStatus()
    : { enabled: false, autoSyncSeconds: 0, busy: false, widgetId: '', lastSyncAt: null, lastTrigger: null, lastResult: null, lastError: null })
  const handler = async (request, response) => {
    try {
      if (!browserFenceOk(request)) {
        sendJson(response, 403, { ok: false, error: { code: 'forbidden', message: '请求来源不被允许' } })
        return
      }
      const url = new URL(request.url ?? '/', 'http://127.0.0.1')
      let sub = url.pathname.slice(ROUTE_BASE.length)
      if (sub === '') sub = '/'
      const method = request.method ?? 'GET'

      if (sub === '/state') {
        if (method !== 'GET' && method !== 'HEAD') {
          sendJson(response, 405, { ok: false, error: { code: 'method_not_allowed', message: '请用 GET' } }, { allow: 'GET, HEAD' })
          return
        }
        await store.ready()
        sendJson(response, 200, { ok: true, data: store.getSnapshot() })
        return
      }

      if (sub === '/health') {
        if (method !== 'GET' && method !== 'HEAD') {
          sendJson(response, 405, { ok: false, error: { code: 'method_not_allowed', message: '请用 GET' } }, { allow: 'GET, HEAD' })
          return
        }
        await store.ready()
        const snapshot = store.getSnapshot()
        sendJson(response, 200, {
          ok: true,
          version,
          dataFile: store.file,
          counts: {
            pending: snapshot.todos.length,
            achievements: snapshot.achievements.length,
            revision: snapshot.revision,
          },
        })
        return
      }

      if (sub === '/deskbox') {
        if (method !== 'GET' && method !== 'HEAD') {
          sendJson(response, 405, { ok: false, error: { code: 'method_not_allowed', message: '请用 GET' } }, { allow: 'GET, HEAD' })
          return
        }
        sendJson(response, 200, { ok: true, result: deskboxStatus() })
        return
      }

      if (sub === '/deskbox/sync') {
        if (method !== 'POST') {
          sendJson(response, 405, { ok: false, error: { code: 'method_not_allowed', message: '请用 POST' } }, { allow: 'POST' })
          return
        }
        if (!deskbox) {
          throw new WallError('deskbox_disabled', 'DeskBox 同步已在插件配置中关闭', 409)
        }
        const outcome = await deskbox.syncNow({ trigger: 'manual' })
        await store.ready()
        sendJson(response, 200, { ok: true, result: outcome.summary, data: store.getSnapshot() })
        return
      }

      if (sub === '/action') {
        if (method !== 'POST') {
          sendJson(response, 405, { ok: false, error: { code: 'method_not_allowed', message: '请用 POST' } }, { allow: 'POST' })
          return
        }
        const type = String(request.headers['content-type'] ?? '').toLowerCase()
        if (!type.startsWith('application/json')) {
          sendJson(response, 415, { ok: false, error: { code: 'unsupported_media_type', message: '请求需要 application/json' } })
          return
        }
        const body = await readJsonBody(request, MAX_BODY_BYTES)
        if (body === null || typeof body !== 'object' || Array.isArray(body) || typeof body.action !== 'string') {
          throw new WallError('invalid_request', '请求缺少 action', 400)
        }
        await store.ready()
        if (body.action === 'pick') {
          const picked = store.pick()
          sendJson(response, 200, { ok: true, result: picked, data: store.getSnapshot() })
          return
        }
        const { action, ...payload } = body
        const { result, snapshot } = await store.mutate(action, payload)
        sendJson(response, 200, { ok: true, result, data: snapshot })
        return
      }

      sendJson(response, 404, { ok: false, error: { code: 'not_found', message: '没有这个接口' } })
    } catch (error) {
      if (error instanceof WallError) {
        sendJson(response, error.status ?? 400, { ok: false, error: { code: error.code, message: error.message } })
        return
      }
      logger?.warn?.(`todo-wall: 请求处理失败：${error?.stack ?? error?.message ?? error}`)
      if (!response.headersSent) {
        sendJson(response, 500, { ok: false, error: { code: 'internal', message: '服务器内部错误，请稍后重试' } })
      } else if (!response.writableEnded) {
        response.end()
      }
    }
  }

  return [
    {
      kind: 'prefix',
      path: ROUTE_BASE,
      auth: 'anonymous',
      handler,
    },
  ]
}
