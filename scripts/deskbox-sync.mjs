#!/usr/bin/env node
/**
 * One-shot DeskBox sync from the command line.
 *
 * Reads the wall through its local HTTP API (so the running DSH Host stays the
 * single owner of the in-memory state), talks to DeskBox's official Agent
 * named pipe, and saves completion acknowledgements next to the plugin's
 * sync state file. The running plugin exposes the same engine through
 * `POST /api/todo-wall/deskbox/sync` and its "同步 DeskBox" button.
 *
 * Usage:
 *   node scripts/deskbox-sync.mjs --url http://127.0.0.1:10504 [--widget-id <id>]
 *                                 [--pipe <name>] [--state <file>] [--json]
 *
 * DeskBox asks for approval in its own window. With this one-shot CLI each
 * invocation opens a fresh pipe connection, so DeskBox may ask once per
 * operation type (list / add / update / remove) that it needs.
 */
import path from 'node:path'
import { homedir } from 'node:os'
import {
  APPROVAL_TIMEOUT_MS,
  DeskBoxClient,
  EXTERNAL_SOURCE,
  createRemoteWall,
  deskboxStateFile,
  loadDeskBoxState,
  mapDeskBoxError,
  runDeskBoxSync,
  saveDeskBoxState,
} from '../lib/deskbox-sync.js'

function usage() {
  return `用法：node scripts/deskbox-sync.mjs [选项]

把 DSH 待办墙单向镜像到 DeskBox 原生的「待办」格子，并把 DeskBox 里的
勾选/取消完成回写到待办墙。以待办墙为准；DeskBox 里新增的本地待办不会被
导入墙上，标题/备注等编辑也不回写（只有完成状态双向）。

选项：
  --url <url>          DSH Web 地址（默认 $DSH_WEB_URL，否则 http://127.0.0.1:10504）
  --widget-id <id>     DeskBox 待办格子 ID；只有一个已启用的待办格子时可省略
  --pipe <name>        DeskBox Agent 管道名；默认自动发现
  --state <file>       同步状态文件（默认 ~/.dsh/todo-wall/deskbox-sync.json）
  --timeout-ms <ms>    等待 DeskBox 审批/响应的时间（默认 ${APPROVAL_TIMEOUT_MS}）
  --json               输出机器可读的 JSON
  -h, --help           显示这段帮助

提示：运行期间 DeskBox 会弹出「允许访问待办？」窗口，请点「允许」。`
}

function parseArgs(argv) {
  const options = {
    url: process.env.DSH_WEB_URL || process.env.WALL_BASE_URL || 'http://127.0.0.1:10504',
    widgetId: '',
    pipe: '',
    state: '',
    timeoutMs: APPROVAL_TIMEOUT_MS,
    json: false,
    help: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`选项 ${arg} 缺少参数`)
      i += 1
      return argv[i]
    }
    if (arg === '--url') options.url = next()
    else if (arg === '--widget-id') options.widgetId = next()
    else if (arg === '--pipe') options.pipe = next()
    else if (arg === '--state') options.state = next()
    else if (arg === '--timeout-ms') {
      const value = Number(next())
      if (!Number.isFinite(value) || value < 1000) throw new Error('--timeout-ms 需要至少 1000 的毫秒数')
      options.timeoutMs = value
    } else if (arg === '--json') options.json = true
    else if (arg === '-h' || arg === '--help') options.help = true
    else throw new Error(`未知选项：${arg}`)
  }
  return options
}

function defaultStateFile() {
  const home = process.env.DSH_HOME || path.join(homedir(), '.dsh')
  return deskboxStateFile(path.join(home, 'todo-wall', 'data.json'))
}

function formatSummary(summary) {
  const parts = []
  if (summary.created) parts.push(`新增 ${summary.created}`)
  if (summary.updated) parts.push(`更新 ${summary.updated}`)
  if (summary.completed) parts.push(`回写完成 ${summary.completed}`)
  if (summary.restored) parts.push(`移回待办 ${summary.restored}`)
  if (summary.removed) parts.push(`移除 ${summary.removed}`)
  if (parts.length === 0) parts.push('两边已经一致')
  if (summary.unchanged) parts.push(`未变化 ${summary.unchanged}`)
  return parts.join(' · ')
}

let options
try {
  options = parseArgs(process.argv.slice(2))
} catch (error) {
  console.error(`参数错误：${error.message}`)
  console.error('用 --help 查看用法。')
  process.exit(2)
}
if (options.help) {
  console.log(usage())
  process.exit(0)
}

const stateFile = options.state || defaultStateFile()
const wall = createRemoteWall(options.url)
const deskbox = new DeskBoxClient({ pipeName: options.pipe, timeoutMs: options.timeoutMs })
try {
  const state = await loadDeskBoxState(stateFile, console)
  const outcome = await runDeskBoxSync({
    wall,
    deskbox,
    state,
    widgetId: options.widgetId,
    logger: { info: (message) => { if (options.json) console.error(message) }, warn: (message) => console.error(message) },
  })
  await saveDeskBoxState(stateFile, state)
  if (options.json) {
    console.log(JSON.stringify({ ok: true, summary: outcome.summary, widgetId: outcome.widgetId, externalSource: EXTERNAL_SOURCE, stateFile }, null, 2))
  } else {
    console.log(`DeskBox 同步完成（${outcome.summary.at}）：${formatSummary(outcome.summary)}`)
    console.log(`DeskBox 待办格子：${outcome.widgetId} · 同步状态：${stateFile}`)
    for (const warning of outcome.summary.warnings) {
      console.error(`提示 [${warning.id}] ${warning.message}`)
    }
  }
  process.exitCode = 0
} catch (error) {
  const mapped = mapDeskBoxError(error)
  if (options.json) console.log(JSON.stringify({ ok: false, error: { code: mapped.code, message: mapped.message } }))
  else console.error(`DeskBox 同步未完成：${mapped.message}`)
  process.exitCode = 1
} finally {
  deskbox.close()
}
