/**
 * dsh-todo-wall — Host half.
 *
 * Wires three optional surfaces around one durable store:
 *   - `webServer`   : the browser's HTTP API under /api/todo-wall
 *   - `tools`       : the `todo_wall` Agent tool
 *   - `systemPrompt`: a short, live "what is on your wall" note
 *
 * The store starts loading immediately but never blocks activation; every
 * entry point awaits `store.ready()` before touching state. The bundle imports
 * no `@deepseek-ai/*` packages, so it carries no dependencies.
 *
 * @module dsh-todo-wall
 */
import { WallStore, resolveDataFile } from './lib/store.js'
import { createRoutes } from './lib/routes.js'
import { createTools } from './lib/tools.js'
import { buildGuidance } from './lib/guidance.js'
import { createDeskBoxSync, resolveDeskBoxConfig } from './lib/deskbox-sync.js'

/** Must match package.json's version. */
export const VERSION = '1.0.0'

/** Plugin id; also the Loader row id in cordis.patch.yml. */
export const name = 'dsh-todo-wall'

/** Defaults when the row's config is missing or partial. */
export const DEFAULTS = Object.freeze({
  dataFile: '',
  tools: true,
  guidance: true,
  deskbox: Object.freeze({ enabled: true, widgetId: '', pipeName: '', autoSyncSeconds: 0 }),
})

/**
 * Coerce the row's config to the supported keys. Unknown keys are ignored; a
 * typo must not break activation.
 * @param {unknown} raw
 * @returns {{ dataFile: string, tools: boolean, guidance: boolean, deskbox: { enabled: boolean, widgetId: string, pipeName: string, autoSyncSeconds: number } }}
 */
export function resolveConfig(raw) {
  const c = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  return {
    dataFile: typeof c.dataFile === 'string' ? c.dataFile.trim() : DEFAULTS.dataFile,
    tools: c.tools !== false,
    guidance: c.guidance !== false,
    deskbox: resolveDeskBoxConfig(c.deskbox),
  }
}

/**
 * Activate the Host half.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {unknown} [config]
 */
export function apply(ctx, config) {
  const resolved = resolveConfig(config)
  const logger = ctx.logger
  const store = new WallStore({ file: resolveDataFile(resolved), logger })
  const deskbox = createDeskBoxSync({ store, config: resolved.deskbox, logger })

  // Kick off the first read immediately; failures surface on the first request
  // instead of taking the plugin down during activation.
  store.ready().then(
    () => logger?.info?.(`todo-wall: 数据文件 ${store.file}`),
    (error) => logger?.warn?.(`todo-wall: 初始化数据文件失败：${error?.message ?? error}`),
  )

  // Browser API.
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => {
      const routes = createRoutes({ store, version: VERSION, logger: webCtx.logger ?? logger, deskbox })
      const disposers = routes.map((route) => webCtx.webServer.register(route))
      const stopDeskBoxAuto = deskbox.startAutoSync()
      ;(webCtx.logger ?? logger)?.info?.(`todo-wall: 已注册 ${disposers.length} 条路由（/api/todo-wall）`)
      return () => {
        try { stopDeskBoxAuto?.() } catch { /* unloading must not throw */ }
        try { deskbox.dispose() } catch { /* unloading must not throw */ }
        for (const dispose of disposers) {
          try { dispose?.() } catch { /* unloading must not throw */ }
        }
      }
    }, 'todo-wall: routes')
  })

  // Agent tool.
  if (resolved.tools) {
    ctx.inject(['tools'], (toolCtx) => {
      toolCtx.effect(() => {
        try {
          const definitions = createTools(store)
          const disposers = definitions.map((definition) => toolCtx.tools.register(definition))
          ;(toolCtx.logger ?? logger)?.info?.(`todo-wall: 已注册 ${definitions.length} 个 Agent 工具（${definitions.map((d) => d.name).join(', ')}）`)
          return () => {
            for (const dispose of disposers) {
              try { dispose?.() } catch { /* unloading must not throw */ }
            }
          }
        } catch (error) {
          logger?.warn?.(`todo-wall: 注册 Agent 工具失败：${error?.message ?? error}`)
          return () => {}
        }
      }, 'todo-wall: agent tools')
    })
  }

  // Prompt awareness.
  if (resolved.guidance) {
    ctx.inject(['systemPrompt'], (promptCtx) => {
      promptCtx.effect(() => {
        try {
          const dispose = promptCtx.systemPrompt.section({
            name: 'todo-wall:awareness',
            order: 3030,
            text: () => buildGuidance(store),
          })
          return () => {
            try { dispose?.() } catch { /* unloading must not throw */ }
          }
        } catch (error) {
          logger?.warn?.(`todo-wall: 注册提示词指引失败：${error?.message ?? error}`)
          return () => {}
        }
      }, 'todo-wall: guidance')
    })
  }
}
