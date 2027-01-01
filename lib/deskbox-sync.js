/**
 * DeskBox sync bridge — Host side.
 *
 * Mirrors the DSH todo wall into DeskBox's native Todo widget (one-way:
 * DSH → DeskBox) and writes completion changes made in DeskBox back to the
 * wall (checking a DeskBox task completes the DSH todo and hangs an
 * achievement; unchecking it moves the achievement back to the todo list).
 *
 * DeskBox owns the native todo data, so this module never edits todo.json.
 * It talks to the running DeskBox desktop host over its official per-user
 * Agent named pipe (`todo.list` / `todo.add` / `todo.update` /
 * `todo.remove` / `todo.restore`), using `externalSource` + `externalId` as
 * the stable link and `ifUpdatedAt` for optimistic concurrency.
 *
 * Every DeskBox operation of these kinds is approved by the user in a
 * DeskBox dialog. With `session: true` the approval is remembered by that
 * one pipe connection for 15 minutes per operation and list; we therefore
 * keep one connection open between sync runs when embedded in the plugin.
 *
 * No third-party imports; Node.js >= 22.
 *
 * @module dsh-todo-wall/deskbox-sync
 */
import net from 'node:net'
import { readdirSync } from 'node:fs'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { WallError } from './util.js'

/** Stable external-source key stored on every mirrored DeskBox task. */
export const EXTERNAL_SOURCE = 'dsh-todo-wall'

/** Production Agent pipe prefix (`DeskBox_Agent_Ipc_<scope>_S<session>`). */
export const PIPE_PREFIX = 'DeskBox_Agent_Ipc_'
export const PRODUCTION_PIPE_SCOPE = '7F3A9B2E'

/** Defaults for the `deskbox` block of the plugin config. */
export const DESKBOX_DEFAULTS = Object.freeze({
  enabled: true,
  widgetId: '',
  pipeName: '',
  autoSyncSeconds: 0,
})

/** Bump when the persisted sync-state shape changes. */
export const DESKBOX_SYNC_STATE_VERSION = 1

/** How long we wait for DeskBox to answer; its own approval dialog times out at 60 s. */
export const APPROVAL_TIMEOUT_MS = 75_000

const LIST_PAGE_SIZE = 200
const MAX_PAGES = 50
const MAX_STEPS = 100

/**
 * User-facing messages for the sync error codes. The client maps the same
 * codes to its own localized `error.<code>` keys; these are the Host/CLI
 * fallbacks and the HTTP error message.
 */
export const DESKBOX_ERROR_MESSAGES = Object.freeze({
  deskbox_disabled: 'DeskBox 同步已在插件配置中关闭',
  deskbox_offline: '没有连接到 DeskBox，请确认 DeskBox 正在运行',
  deskbox_denied: 'DeskBox 中拒绝了访问或等待超时；请重试并在 DeskBox 弹窗中点「允许」',
  deskbox_busy: '正在同步到 DeskBox，请稍等',
  deskbox_multiple_lists: 'DeskBox 里有多个已启用的待办格子，请在插件配置中填写 deskbox.widgetId',
  deskbox_no_list: 'DeskBox 里没有已启用的待办格子，请先在 DeskBox 添加「待办」格子',
  deskbox_conflict: 'DeskBox 待办刚被修改过，请再试一次',
  deskbox_timeout: '等待 DeskBox 响应超时，请确认弹窗已点「允许」后重试',
  deskbox_unavailable: 'DeskBox 的待办接口暂时不可用，请稍后重试',
  deskbox_error: '同步 DeskBox 时出了点问题，请稍后重试',
})

/** Normalise the `deskbox` config block (also accepts `false` / `true`). */
export function resolveDeskBoxConfig(raw) {
  const base = { ...DESKBOX_DEFAULTS }
  if (raw === false) return { ...base, enabled: false }
  if (raw === null || raw === undefined || raw === true) return base
  if (typeof raw !== 'object' || Array.isArray(raw)) return base
  const rawAuto = Number(raw.autoSyncSeconds)
  const auto = Number.isFinite(rawAuto) ? Math.max(0, Math.min(86_400, Math.floor(rawAuto))) : 0
  return {
    enabled: raw.enabled !== false,
    widgetId: typeof raw.widgetId === 'string' ? raw.widgetId.trim() : '',
    pipeName: typeof raw.pipeName === 'string' ? raw.pipeName.trim() : '',
    autoSyncSeconds: auto,
  }
}

/** DSH high / normal / low → DeskBox high / medium / normal. */
export function mapPriorityToDeskBox(priority) {
  if (priority === 'high') return 'high'
  if (priority === 'low') return 'normal'
  return 'medium'
}

/**
 * Fields for a pending DSH todo mapped onto a native DeskBox task. The
 * caller adds `externalSource`, `externalId`, `completed` and `ifUpdatedAt`.
 */
export function todoToDeskBoxFields(todo, position = 0) {
  const steps = Array.isArray(todo.subtasks) ? todo.subtasks.slice(0, MAX_STEPS) : []
  return {
    text: String(todo.title ?? '').slice(0, 2048),
    notes: typeof todo.notes === 'string' ? todo.notes : '',
    priority: mapPriorityToDeskBox(todo.priority),
    dueIso: typeof todo.dueAt === 'string' && todo.dueAt !== '' ? todo.dueAt : 'clear',
    steps: steps.map((step) => ({ text: String(step?.text ?? ''), completed: step?.done === true })),
    position: Number.isInteger(position) && position >= 0 ? position : 0,
  }
}

/** Fields for an achievement completed from a DSH todo (historical backfill). */
export function achievementToDeskBoxFields(achievement, position = 0) {
  const steps = Array.isArray(achievement.subtasks) ? achievement.subtasks.slice(0, MAX_STEPS) : []
  return {
    text: String(achievement.title ?? '').slice(0, 2048),
    notes: typeof achievement.notes === 'string' ? achievement.notes : '',
    priority: mapPriorityToDeskBox(achievement.priority),
    dueIso: typeof achievement.dueAt === 'string' && achievement.dueAt !== '' ? achievement.dueAt : 'clear',
    steps: steps.map((step) => ({ text: String(step?.text ?? ''), completed: step?.done === true })),
    position: Number.isInteger(position) && position >= 0 ? position : 0,
  }
}

/** Error raised when DeskBox answers with `{ ok: false, error: "<raw>" }`. */
export class DeskBoxRequestError extends Error {
  constructor(raw) {
    super(String(raw))
    this.name = 'DeskBoxRequestError'
    this.raw = String(raw)
  }
}

/** Translate a raw DeskBox error string (or any thrown value) into a WallError. */
export function mapDeskBoxError(error) {
  if (error instanceof WallError) return error
  if (error instanceof DeskBoxRequestError) {
    const raw = error.raw
    if (raw === 'todo.denied' || raw === 'personal.denied' || raw === 'personal.cancelled') {
      return new WallError('deskbox_denied', DESKBOX_ERROR_MESSAGES.deskbox_denied, 403)
    }
    if (raw === 'todo.no_enabled_list') {
      return new WallError('deskbox_no_list', DESKBOX_ERROR_MESSAGES.deskbox_no_list, 409)
    }
    if (raw === 'todo.choose_widget' || raw.startsWith('todo.choose_widget')) {
      return new WallError('deskbox_multiple_lists', DESKBOX_ERROR_MESSAGES.deskbox_multiple_lists, 409)
    }
    if (raw.startsWith('todo.conflict')) {
      return new WallError('deskbox_conflict', DESKBOX_ERROR_MESSAGES.deskbox_conflict, 409)
    }
    if (raw === 'todo.unavailable' || raw === 'todo.read_only' || raw === 'todo.ambiguous_key'
      || raw === 'personal.approval_unavailable' || raw === 'personal.operation_failed') {
      return new WallError('deskbox_unavailable', `${DESKBOX_ERROR_MESSAGES.deskbox_unavailable}（${raw}）`, 503)
    }
    if (raw === 'todo.not_found' || raw === 'todo.deleted') {
      return new WallError('deskbox_conflict', DESKBOX_ERROR_MESSAGES.deskbox_conflict, 409)
    }
    return new WallError('deskbox_error', `${DESKBOX_ERROR_MESSAGES.deskbox_error}（${raw}）`, 502)
  }
  const code = error && typeof error === 'object' ? error.code : ''
  if (code === 'ENOENT' || code === 'ECONNREFUSED' || code === 'EPIPE' || code === 'ECONNRESET' || code === 'ENOTSOCK') {
    return new WallError('deskbox_offline', DESKBOX_ERROR_MESSAGES.deskbox_offline, 503)
  }
  return new WallError('deskbox_error', DESKBOX_ERROR_MESSAGES.deskbox_error, 502)
}

/** List the local named pipes; used only to auto-discover DeskBox's Agent pipe. */
function listWindowsPipes() {
  if (process.platform !== 'win32') return []
  try {
    return readdirSync('\\\\.\\pipe\\', { withFileTypes: false })
      .map((entry) => String(entry))
  } catch {
    return []
  }
}

/**
 * Minimal newline-delimited JSON client for DeskBox's per-user Agent pipe.
 * One connection is kept open so `session: true` approvals can be reused.
 */
export class DeskBoxClient {
  /**
   * @param {object} [options]
   * @param {string} [options.pipeName] - explicit pipe name/path; empty = discover.
   * @param {string} [options.pipePrefix] - prefix used when discovering.
   * @param {number} [options.timeoutMs] - wait for one response.
   * @param {() => string[]} [options.listPipes] - injectable pipe lister (tests).
   * @param {{ info?: Function, warn?: Function }} [options.logger]
   */
  constructor({ pipeName = '', pipePrefix = PIPE_PREFIX, timeoutMs = APPROVAL_TIMEOUT_MS, listPipes = listWindowsPipes, logger = null } = {}) {
    this.pipeName = pipeName
    this.pipePrefix = pipePrefix
    this.timeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : APPROVAL_TIMEOUT_MS
    this.listPipes = listPipes
    this.logger = logger
    this.socket = null
    this.queue = Promise.resolve()
    this.closed = false
  }

  /** Candidate pipe paths, production scope first. */
  candidatePipes() {
    const full = (name) => (name.startsWith('\\\\.\\pipe\\') || name.startsWith('/') ? name : `\\\\.\\pipe\\${name}`)
    if (this.pipeName) return [full(this.pipeName)]
    const names = this.listPipes().filter((name) => name.startsWith(this.pipePrefix))
    const productionPrefix = `${this.pipePrefix}${PRODUCTION_PIPE_SCOPE}_`
    const ordered = [
      ...names.filter((name) => name.startsWith(productionPrefix)),
      ...names.filter((name) => !name.startsWith(productionPrefix)),
    ]
    return ordered.map(full)
  }

  connectOnce(pipePath) {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ path: pipePath })
      let settled = false
      const onConnect = () => {
        if (settled) return
        settled = true
        socket.off('error', onError)
        this.socket = socket
        socket.setEncoding('utf8')
        socket.on('error', () => { if (this.socket === socket) this.socket = null })
        socket.on('close', () => { if (this.socket === socket) this.socket = null })
        // An idle bridge connection must not keep a short-lived CLI process alive.
        socket.unref?.()
        resolve(socket)
      }
      const onError = (error) => {
        if (settled) return
        settled = true
        socket.off('connect', onConnect)
        socket.destroy()
        reject(error)
      }
      socket.once('connect', onConnect)
      socket.once('error', onError)
    })
  }

  async ensureSocket() {
    if (this.socket && !this.socket.destroyed && this.socket.writable) return this.socket
    const candidates = this.candidatePipes()
    if (candidates.length === 0) {
      throw new WallError('deskbox_offline', DESKBOX_ERROR_MESSAGES.deskbox_offline, 503)
    }
    for (const pipePath of candidates) {
      try {
        return await this.connectOnce(pipePath)
      } catch (error) {
        this.logger?.info?.(`todo-wall: DeskBox 管道连接失败 ${pipePath}: ${error?.code ?? error?.message ?? error}`)
      }
    }
    throw new WallError('deskbox_offline', DESKBOX_ERROR_MESSAGES.deskbox_offline, 503)
  }

  /** Send one JSON request and resolve its `result` object. */
  request(op, args = {}) {
    const run = this.queue.then(() => this.send(op, args))
    this.queue = run.then(() => undefined, () => undefined)
    return run
  }

  async send(op, args) {
    const socket = await this.ensureSocket()
    return await new Promise((resolve, reject) => {
      let buffer = ''
      let done = false
      const finish = (fn, value) => {
        if (done) return
        done = true
        clearTimeout(timer)
        socket.off('data', onData)
        socket.off('error', onError)
        socket.off('close', onClose)
        fn(value)
      }
      const timer = setTimeout(() => {
        finish(reject, new WallError('deskbox_timeout', DESKBOX_ERROR_MESSAGES.deskbox_timeout, 504))
        socket.destroy()
        if (this.socket === socket) this.socket = null
      }, this.timeoutMs)
      const onData = (chunk) => {
        buffer += chunk
        const newline = buffer.indexOf('\n')
        if (newline < 0) return
        const line = buffer.slice(0, newline).trim()
        if (line === '') {
          buffer = buffer.slice(newline + 1)
          return
        }
        let parsed
        try {
          parsed = JSON.parse(line)
        } catch {
          finish(reject, new WallError('deskbox_error', 'DeskBox 返回了无法解析的数据', 502))
          return
        }
        if (parsed && parsed.ok === true) finish(resolve, parsed.result === undefined ? {} : parsed.result)
        else finish(reject, new DeskBoxRequestError(parsed && typeof parsed.error === 'string' ? parsed.error : 'unknown'))
      }
      const onError = () => {
        if (this.socket === socket) this.socket = null
        finish(reject, new WallError('deskbox_offline', DESKBOX_ERROR_MESSAGES.deskbox_offline, 503))
      }
      const onClose = () => {
        if (this.socket === socket) this.socket = null
        finish(reject, new WallError('deskbox_offline', DESKBOX_ERROR_MESSAGES.deskbox_offline, 503))
      }
      socket.on('data', onData)
      socket.once('error', onError)
      socket.once('close', onClose)
      try {
        socket.write(`${JSON.stringify({ op, ...args })}\n`)
      } catch {
        finish(reject, new WallError('deskbox_offline', DESKBOX_ERROR_MESSAGES.deskbox_offline, 503))
      }
    })
  }

  close() {
    this.closed = true
    const socket = this.socket
    this.socket = null
    if (socket) {
      try { socket.destroy() } catch { /* already gone */ }
    }
  }

  /**
   * Read every page of our mirrored tasks from one native todo list.
   * @returns {Promise<{ widgetId: string, items: object[] }>}
   */
  async listTodos({ widgetId = '', externalSource = EXTERNAL_SOURCE, includeDeleted = true } = {}) {
    const items = []
    let resolved = widgetId
    let offset = 0
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const args = { session: true, externalSource, includeDeleted, limit: LIST_PAGE_SIZE, offset }
      if (resolved) args.widgetId = resolved
      const result = await this.request('todo.list', args)
      if (Array.isArray(result.lists)) {
        if (result.lists.length === 1 && !resolved) {
          resolved = String(result.lists[0]?.widgetId ?? '')
          offset = 0
          continue
        }
        const names = result.lists.map((list) => list?.name || list?.widgetId).filter(Boolean).join('、')
        throw new WallError(
          'deskbox_multiple_lists',
          names
            ? `DeskBox 里有多个已启用的待办格子（${names}），请在插件配置中填写 deskbox.widgetId`
            : DESKBOX_ERROR_MESSAGES.deskbox_multiple_lists,
          409,
        )
      }
      if (typeof result.widgetId === 'string' && result.widgetId) resolved = result.widgetId
      const pageItems = Array.isArray(result.items) ? result.items : []
      items.push(...pageItems)
      if (typeof result.nextOffset === 'number' && result.nextOffset > offset && pageItems.length > 0) {
        offset = result.nextOffset
        continue
      }
      break
    }
    return { widgetId: resolved, items }
  }

  addTodo(args) {
    return this.request('todo.add', { session: true, ...args })
  }

  updateTodo(args) {
    return this.request('todo.update', { session: true, ...args })
  }

  removeTodo(args) {
    return this.request('todo.remove', { session: true, ...args })
  }

  restoreTodo(args) {
    // `todo.restore` does not accept the pipe `session` grant.
    return this.request('todo.restore', args)
  }
}

/** Default sync-state file: next to the wall's data file. */
export function deskboxStateFile(dataFile) {
  return path.join(path.dirname(dataFile), 'deskbox-sync.json')
}

/** Load persisted completion acknowledgements; missing/corrupt → empty state. */
export async function loadDeskBoxState(file, logger = null) {
  const empty = { version: DESKBOX_SYNC_STATE_VERSION, acks: {}, lastSyncAt: null, lastResult: null }
  let text
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if (error?.code !== 'ENOENT') logger?.warn?.(`todo-wall: 读取 DeskBox 同步状态失败：${error?.message ?? error}`)
    return empty
  }
  try {
    const raw = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
    const acks = raw && typeof raw.acks === 'object' && raw.acks !== null && !Array.isArray(raw.acks)
      ? Object.fromEntries(Object.entries(raw.acks).filter(([key, value]) => typeof key === 'string' && value && typeof value === 'object'))
      : {}
    return {
      version: DESKBOX_SYNC_STATE_VERSION,
      acks,
      lastSyncAt: typeof raw?.lastSyncAt === 'string' ? raw.lastSyncAt : null,
      lastResult: raw?.lastResult && typeof raw.lastResult === 'object' ? raw.lastResult : null,
    }
  } catch (error) {
    logger?.warn?.(`todo-wall: DeskBox 同步状态不是有效 JSON，已从空状态继续：${error?.message ?? error}`)
    return empty
  }
}

/** Atomic save: temp file → rename over the target. */
export async function saveDeskBoxState(file, state) {
  await mkdir(path.dirname(file), { recursive: true })
  const text = `${JSON.stringify(state, null, 2)}\n`
  const tmp = `${file}.tmp-${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  try {
    await writeFile(tmp, text, 'utf8')
    await rename(tmp, file)
  } catch (error) {
    try { await unlink(tmp) } catch { /* best effort */ }
    throw error
  }
}

/**
 * Compare and push the wall into DeskBox, and pull completion changes back.
 *
 * @param {object} options
 * @param {{ getSnapshot: () => Promise<object>|object, completeTodo: (id: string) => Promise<any>, restoreAchievement: (id: string) => Promise<any> }} options.wall
 * @param {DeskBoxClient} options.deskbox
 * @param {{ acks: Record<string, object> }} options.state - mutated in place (acks + lastSyncAt/lastResult).
 * @param {string} [options.widgetId]
 * @param {() => Date} [options.now]
 * @param {{ info?: Function, warn?: Function }} [options.logger]
 * @returns {Promise<{ summary: object, widgetId: string }>}
 */
export async function runDeskBoxSync({ wall, deskbox, state, widgetId = '', now = () => new Date(), logger = null }) {
  if (!state.acks || typeof state.acks !== 'object') state.acks = {}
  const acks = state.acks
  const iso = () => new Date(now()).toISOString()
  const summary = {
    at: iso(),
    created: 0,
    updated: 0,
    completed: 0,
    restored: 0,
    removed: 0,
    unchanged: 0,
    warnings: [],
  }
  const warn = (id, code, message) => {
    summary.warnings.push({ id, code, message })
    logger?.warn?.(`todo-wall: DeskBox 同步提示 ${id}: ${message}`)
  }
  const snapshot = await wall.getSnapshot()
  const pending = Array.isArray(snapshot?.todos) ? snapshot.todos : []
  const achievements = Array.isArray(snapshot?.achievements) ? snapshot.achievements : []

  const pendingById = new Map(pending.map((todo, position) => [todo.id, { todo, position }]))
  const completedByTodoId = new Map()
  for (const achievement of achievements) {
    if (achievement?.source !== 'todo' || typeof achievement.todoId !== 'string' || achievement.todoId === '') continue
    if (!completedByTodoId.has(achievement.todoId)) completedByTodoId.set(achievement.todoId, achievement)
  }
  const knownIds = new Set([...pendingById.keys(), ...completedByTodoId.keys()])

  let list
  try {
    list = await deskbox.listTodos({ widgetId, externalSource: EXTERNAL_SOURCE, includeDeleted: true })
  } catch (error) {
    throw mapDeskBoxError(error)
  }
  const resolvedWidgetId = widgetId || list.widgetId
  if (!resolvedWidgetId) throw new WallError('deskbox_no_list', DESKBOX_ERROR_MESSAGES.deskbox_no_list, 409)

  const active = new Map()
  const deleted = new Map()
  for (const item of list.items) {
    if (!item || item.externalSource !== EXTERNAL_SOURCE || typeof item.externalId !== 'string') continue
    if (item.deleted === true) deleted.set(item.externalId, item)
    else active.set(item.externalId, item)
  }

  const base = { widgetId: resolvedWidgetId, externalSource: EXTERNAL_SOURCE }
  const blocked = new Set()
  const safeDeskBox = async (id, action) => {
    try {
      return await action()
    } catch (error) {
      if (error instanceof DeskBoxRequestError) {
        if (error.raw === 'todo.not_found' || error.raw === 'todo.deleted') {
          warn(id, error.raw, 'DeskBox 中的对应待办已不存在或已被删除')
          return null
        }
      }
      throw error
    }
  }

  // 1) A deleted mirror whose DSH todo still exists: try to restore it in DeskBox.
  //    DeskBox only keeps an in-memory undo for deletions made through the Agent
  //    bridge; a task removed by hand in DeskBox may no longer be restorable.
  for (const id of [...deleted.keys()]) {
    if (!knownIds.has(id)) {
      deleted.delete(id)
      delete acks[id]
      continue
    }
    const tombstone = deleted.get(id)
    try {
      const result = await deskbox.restoreTodo({ ...base, externalId: id, ifUpdatedAt: tombstone.updatedAt })
      deleted.delete(id)
      if (result?.item) {
        active.set(id, result.item)
        summary.updated += 1
      }
    } catch (error) {
      if (error instanceof DeskBoxRequestError) {
        blocked.add(id)
        warn(id, 'deskbox_deleted', '这个待办在 DeskBox 里被删除且无法自动恢复，已跳过；请在 DeskBox 撤销删除或清理后重试')
      } else {
        throw error
      }
    }
  }

  // 2) Mirror items that no longer exist on the DSH wall (neither pending nor achieved).
  for (const [id, item] of [...active.entries()]) {
    if (knownIds.has(id)) continue
    const result = await safeDeskBox(id, () => deskbox.removeTodo({ ...base, externalId: id, ifUpdatedAt: item.updatedAt }))
    if (result !== null) {
      active.delete(id)
      delete acks[id]
      if (result.changed !== false) summary.removed += 1
    }
  }

  const applyTodoFields = (id, item, index) => {
    const fields = todoToDeskBoxFields(pendingById.get(id).todo, index)
    // `position` is an insertion index, not a stable id. Sending it on every
    // update can make DeskBox report a change forever once completed/stale
    // tasks shift the list. Order is applied when the mirror task is created.
    if (item) delete fields.position
    return { ...base, externalId: id, ...fields, ...(item ? { ifUpdatedAt: item.updatedAt } : {}) }
  }

  // 3) Pending DSH todos → DeskBox tasks, plus completion write-back.
  for (const [index, todo] of pending.entries()) {
    const id = todo.id
    if (blocked.has(id)) continue
    let item = active.get(id)

    if (item && item.completed === true) {
      if (acks[id]) {
        // The completion was already written back; DSH now showing it as pending
        // means it was restored from the achievement wall → uncheck it in DeskBox.
        const result = await safeDeskBox(id, () => deskbox.updateTodo({ ...base, externalId: id, completed: false, ifUpdatedAt: item.updatedAt }))
        if (result === null) continue
        item = result.item || { ...item, completed: false, updatedAt: new Date(now()).toISOString() }
        active.set(id, item)
        delete acks[id]
        summary.restored += 1
      } else {
        // Checked off in DeskBox → complete the DSH todo (creates the achievement).
        let achievement = null
        try {
          achievement = await wall.completeTodo(id)
        } catch (error) {
          if (error instanceof WallError && (error.code === 'not_found' || error.code === 'bad_request')) {
            warn(id, error.code, error.message)
            continue
          }
          throw error
        }
        if (achievement === null || achievement === undefined) {
          warn(id, 'not_found', '这条待办已经不在墙上，无法回写完成状态')
          continue
        }
        acks[id] = { at: iso(), deskboxUpdatedAt: item.updatedAt }
        summary.completed += 1
        continue
      }
    }

    // Create or update the mirror task with the DSH fields.
    let result
    try {
      result = await deskbox.addTodo(applyTodoFields(id, item, index))
    } catch (error) {
      if (error instanceof DeskBoxRequestError && error.raw === 'todo.deleted') {
        warn(id, 'deskbox_deleted', '这个待办在 DeskBox 里被删除且无法自动恢复，已跳过')
        continue
      }
      throw error
    }
    const returned = result?.item
    if (returned) active.set(id, returned)
    if (item && item.completed === true && returned && returned.completed === false) {
      // Defensive: if add cleared the flag, we already counted the uncheck above.
    }
    delete acks[id]
    if (result?.changed === true) {
      if (item) summary.updated += 1
      else summary.created += 1
    } else {
      summary.unchanged += 1
    }
  }

  // 4) Achievements completed from a todo → completed DeskBox tasks.
  let completedIndex = 0
  for (const [id, achievement] of completedByTodoId.entries()) {
    if (pendingById.has(id)) continue
    if (blocked.has(id)) continue
    let item = active.get(id)
    const position = pending.length + completedIndex
    completedIndex += 1

    if (item && item.completed === false) {
      if (acks[id]) {
        // Unchecked in DeskBox → move the DSH achievement back to the todo wall.
        let restored = null
        try {
          restored = await wall.restoreAchievement(achievement.id)
        } catch (error) {
          if (error instanceof WallError && (error.code === 'not_found' || error.code === 'not_from_todo')) {
            warn(id, error.code, error.message)
            delete acks[id]
            continue
          }
          throw error
        }
        if (restored === null || restored === undefined) {
          warn(id, 'not_found', '这项成就已经不在墙上，无法移回待办')
          delete acks[id]
          continue
        }
        delete acks[id]
        summary.restored += 1
        if (restored.id && restored.id !== id) {
          warn(id, 'id_changed', '移回待办后编号发生变化，下次同步会重新建立对应关系')
        }
        continue
      }
      // Completed directly on the DSH wall → mirror completion into DeskBox.
      const result = await safeDeskBox(id, () => deskbox.updateTodo({ ...base, externalId: id, completed: true, ifUpdatedAt: item.updatedAt }))
      if (result === null) continue
      const returned = result.item
      const after = returned || { ...item, completed: true }
      active.set(id, after)
      acks[id] = { at: iso(), deskboxUpdatedAt: after.updatedAt ?? null }
      if (result.changed !== false) summary.updated += 1
      continue
    }

    if (item && item.completed === true) {
      if (!acks[id]) acks[id] = { at: iso(), deskboxUpdatedAt: item.updatedAt ?? null }
      summary.unchanged += 1
      continue
    }

    // No mirror yet: backfill this historical achievement as a completed task.
    const fields = achievementToDeskBoxFields(achievement, position)
    let result
    try {
      result = await deskbox.addTodo({ ...base, externalId: id, ...fields, completed: true })
    } catch (error) {
      if (error instanceof DeskBoxRequestError && error.raw === 'todo.deleted') {
        warn(id, 'deskbox_deleted', '历史成就在 DeskBox 中对应的待办已被删除，已跳过')
        continue
      }
      throw error
    }
    const returned = result?.item
    if (returned) active.set(id, returned)
    if (result?.changed === true) summary.created += 1
    else summary.unchanged += 1
    acks[id] = { at: iso(), deskboxUpdatedAt: returned?.updatedAt ?? null }
  }

  // 5) Drop acknowledgement markers for ids that were removed from the wall.
  for (const id of Object.keys(acks)) {
    if (!knownIds.has(id)) delete acks[id]
  }

  state.lastSyncAt = summary.at
  state.lastResult = { ...summary }
  return { summary, widgetId: resolvedWidgetId }
}

/** Adapter over the local WallStore used inside the DSH plugin Host. */
export function createLocalWall(store) {
  return {
    async getSnapshot() {
      await store.ready()
      return store.getSnapshot()
    },
    async completeTodo(id) {
      const result = await store.mutate('completeTodo', { id })
      return result.result?.achievement ?? null
    },
    async restoreAchievement(id) {
      const result = await store.mutate('restoreAchievement', { id })
      return result.result?.todo ?? null
    },
  }
}

/**
 * Adapter over the wall's local HTTP API (used by the standalone CLI, so the
 * running DSH Host stays authoritative and its in-memory state is updated).
 */
export function createRemoteWall(baseUrl) {
  const trimmed = String(baseUrl || '').replace(/\/+$/, '')
  if (!trimmed) throw new WallError('deskbox_error', '缺少 DSH 待办墙地址（--url）', 400)
  const api = trimmed.endsWith('/api/todo-wall') ? trimmed : `${trimmed}/api/todo-wall`
  const call = async (pathname, init = {}) => {
    const response = await fetch(`${api}${pathname}`, {
      ...init,
      headers: { ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers || {}) },
      signal: AbortSignal.timeout(20_000),
    })
    let body = null
    try { body = await response.json() } catch { body = null }
    if (!response.ok || !body || body.ok !== true) {
      const code = body?.error?.code || `http_${response.status}`
      const message = body?.error?.message || `待办墙接口返回 HTTP ${response.status}`
      throw new WallError(code, message, response.status)
    }
    return body
  }
  return {
    async getSnapshot() {
      const body = await call('/state')
      return body.data
    },
    async completeTodo(id) {
      const body = await call('/action', { method: 'POST', body: JSON.stringify({ action: 'completeTodo', id }) })
      return body.result?.achievement ?? null
    },
    async restoreAchievement(id) {
      const body = await call('/action', { method: 'POST', body: JSON.stringify({ action: 'restoreAchievement', id }) })
      return body.result?.todo ?? null
    },
  }
}

/**
 * Plugin-side sync service: owns the persistent DeskBox pipe, a serialized
 * run, the on-disk acknowledgement state, the optional auto-sync timer and a
 * small status object for the UI.
 */
export function createDeskBoxSync({ store, config, logger = null, now = () => new Date(), client = null, wall = null, stateFile = null }) {
  const cfg = resolveDeskBoxConfig(config)
  const file = stateFile || deskboxStateFile(store.file)
  const deskbox = client || new DeskBoxClient({ pipeName: cfg.pipeName, logger })
  const targetWall = wall || createLocalWall(store)
  let busy = false
  let lastSyncAt = null
  let lastResult = null
  let lastError = null
  let lastTrigger = null
  let resolvedWidgetId = ''
  let timer = null
  let disposed = false

  function getStatus() {
    return {
      enabled: cfg.enabled,
      autoSyncSeconds: cfg.autoSyncSeconds,
      busy,
      widgetId: cfg.widgetId || resolvedWidgetId || '',
      lastSyncAt,
      lastTrigger,
      lastResult,
      lastError,
    }
  }

  async function syncNow({ trigger = 'manual' } = {}) {
    if (!cfg.enabled) throw new WallError('deskbox_disabled', DESKBOX_ERROR_MESSAGES.deskbox_disabled, 409)
    if (busy) throw new WallError('deskbox_busy', DESKBOX_ERROR_MESSAGES.deskbox_busy, 409)
    busy = true
    lastTrigger = trigger === 'auto' ? 'auto' : 'manual'
    try {
      const state = await loadDeskBoxState(file, logger)
      let outcome
      try {
        outcome = await runDeskBoxSync({ wall: targetWall, deskbox, state, widgetId: cfg.widgetId, now, logger })
      } catch (error) {
        throw mapDeskBoxError(error)
      }
      await saveDeskBoxState(file, state)
      lastSyncAt = outcome.summary.at
      lastResult = outcome.summary
      lastError = null
      resolvedWidgetId = outcome.widgetId
      logger?.info?.(`todo-wall: DeskBox 同步完成 新增=${outcome.summary.created} 更新=${outcome.summary.updated} 回写完成=${outcome.summary.completed} 移回=${outcome.summary.restored} 移除=${outcome.summary.removed} 提示=${outcome.summary.warnings.length}`)
      return { summary: outcome.summary, status: getStatus() }
    } catch (error) {
      const mapped = mapDeskBoxError(error)
      lastError = { code: mapped.code, message: mapped.message }
      logger?.warn?.(`todo-wall: DeskBox 同步未完成：${mapped.message}`)
      throw mapped
    } finally {
      busy = false
    }
  }

  function startAutoSync() {
    if (disposed || !cfg.enabled || cfg.autoSyncSeconds <= 0 || timer !== null) return () => {}
    timer = setInterval(() => {
      if (busy) return
      syncNow({ trigger: 'auto' }).catch(() => { /* status + log already recorded */ })
    }, cfg.autoSyncSeconds * 1000)
    timer.unref?.()
    return stopAutoSync
  }

  function stopAutoSync() {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }

  function dispose() {
    disposed = true
    stopAutoSync()
    deskbox.close?.()
  }

  return { getStatus, syncNow, startAutoSync, stopAutoSync, dispose, stateFile: file, config: cfg }
}
