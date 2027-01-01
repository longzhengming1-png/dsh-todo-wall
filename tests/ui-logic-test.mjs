// Component-level verification with real React 19 SSR:
//  - rich / empty / en renders
//  - both modal dialogs render (confirm + import)
//  - client store accepts same-revision stats changes (midnight rollover)
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// React is not bundled with the plugin. Point WALL_REACT_BASE at any package.json whose
// project has react + react-dom installed (e.g. a temp `npm install --no-save react@19 react-dom@19`).
const reactBase = process.env.WALL_REACT_BASE || path.join(ROOT, 'package.json')
let req
let React
let ReactDOMServer
try {
  req = createRequire(reactBase)
  React = req('react')
  ReactDOMServer = req('react-dom/server')
} catch (error) {
  console.error('Cannot load react / react-dom. Set WALL_REACT_BASE to a package.json in a project that has them installed.')
  console.error(String(error && error.message ? error.message : error))
  process.exit(2)
}
const clientSource = readFileSync(path.join(ROOT, 'client.js'), 'utf8')
const { WallStore } = await import(pathToFileURL(path.join(ROOT, 'lib/store.js')).href)

const tmp = path.join(os.tmpdir(), 'wall-ui-test-' + process.pid)
mkdirSync(tmp, { recursive: true })
const checks = []
const check = (name, cond, detail) => { checks.push({ name, ok: !!cond, detail }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  -> ' + detail}`) }

// --- build realistic data with the real store ---
const host = new WallStore({ file: path.join(tmp, 'data.json') })
await host.ready()
const today = new Date()
const ds = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const todayS = ds(today), yesterdayS = ds(new Date(today.getTime() - 86400000)), tomorrowS = ds(new Date(today.getTime() + 86400000))
const add = (await host.mutate('addTodo', { title: '整理桌面', notes: '把桌上的东西归位。\n第二行说明：把杯子洗了。', priority: 'high', tags: ['生活'], dueAt: todayS, pinned: true, subtasks: ['擦桌子', { text: '收纳', done: true }, '倒垃圾'] })).result.todo
await host.mutate('addTodo', { title: '读 10 页书', priority: 'low', dueAt: tomorrowS })
await host.mutate('addTodo', { title: '给朋友发条消息', dueAt: yesterdayS })
await host.mutate('completeTodo', { id: add.id })
await host.mutate('addAchievement', { title: '早睡了一次', notes: '11 点前关灯，睡到自然醒。', date: yesterdayS, medal: 'gold', tags: ['健康'] })
await host.mutate('addAchievement', { title: '连续一周每天读书', date: ds(new Date(today.getTime() - 2 * 86400000)), medal: 'silver' })
const rich = host.getSnapshot()
const emptyRaw = JSON.parse(JSON.stringify(rich))
emptyRaw.revision = 9000
emptyRaw.todos = []
emptyRaw.achievements = []
emptyRaw.stats.pending = 0; emptyRaw.stats.overdue = 0; emptyRaw.stats.dueToday = 0; emptyRaw.stats.pinned = 0; emptyRaw.stats.highPriority = 0
emptyRaw.stats.totalAchievements = 0; emptyRaw.stats.fromTodo = 0; emptyRaw.stats.manual = 0; emptyRaw.stats.doneToday = 0; emptyRaw.stats.doneThisWeek = 0; emptyRaw.stats.doneThisMonth = 0
emptyRaw.stats.streak = 0; emptyRaw.stats.longestStreak = 0; emptyRaw.stats.topTags = []
for (const m of emptyRaw.stats.milestones) { m.reached = false; m.remaining = m.target }
emptyRaw.stats.nextMilestone = { target: 1, reached: false, remaining: 1 }
emptyRaw.stats.weekActivity = emptyRaw.stats.weekActivity.map((d) => ({ ...d, count: 0 }))
emptyRaw.stats.today = todayS

let serve = rich
globalThis.window = { __ModuleLoader__: { load(reg) { globalThis.__REG__ = reg } }, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false }) }
globalThis.document = { baseURI: 'http://127.0.0.1:9086/', hidden: false, addEventListener() {}, removeEventListener() {}, getElementById: () => null, activeElement: null, body: { appendChild() {} }, createElement: () => ({ click() {}, remove() {} }) }
globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: true, data: serve }) })

function loadPlugin(source) {
  new Function(source)()
  const reg = globalThis.__REG__
  return reg.factory((id) => {
    if (id === 'react') return React
    if (id === 'react-dom') return { createPortal: (node) => node }
    throw new Error('unexpected require ' + id)
  })
}
function makeCtx() {
  const regs = new Map(); const dicts = {}
  const ctx = {
    locale: { register(ns, d) { dicts[ns] = d }, bind(ns) { return (k) => dicts[ns].zh[k] ?? k }, getLocale() { return { active: 'zh' } } },
    effect(fn) { const c = fn(); return () => { if (typeof c === 'function') c() } },
    slots: { inject(key, cb) { cb() }, register(opts, comp) { regs.set(`${opts.name}|${opts.id || opts.key}`, { opts, comp }); return () => {} } },
  }
  return { ctx, regs, dicts }
}
async function ready(store) {
  for (let i = 0; i < 200; i++) { if (store.getSnapshot().status === 'ready') return; await new Promise((r) => setTimeout(r, 10)) }
  throw new Error('store never got ready')
}

try {
  // ---------- 1. normal render, zh / en, rich + empty ----------
  const plugin = loadPlugin(clientSource)
  {
    serve = rich
    const { ctx, regs, dicts } = makeCtx()
    plugin.apply(ctx)
    const main = regs.get('main|todo-wall'), icon = regs.get('sidebar.panellist|todo-wall'), badge = regs.get('sidebar.panellist.trailing|todo-wall')
    check('all three slots registered', !!main && !!icon && !!badge, [...regs.keys()])
    const injected = main.opts.inject()
    await ready(injected.store)
    const tzh = (k) => dicts.todoWall.zh[k] ?? k
    const ten = (k) => dicts.todoWall.en[k] ?? k
    const html = ReactDOMServer.renderToString(React.createElement(main.comp, { t: tzh, ...injected }))
    check('zh rich: title & hero', html.includes('待办墙 · 成就墙') && html.includes('待办墙') && html.includes('成就墙'), '')
    check('zh rich: remaining todo, achievement subtasks snapshot, tags', html.includes('给朋友发条消息') && html.includes('完成时的子任务 1/3') && html.includes('#生活') && html.includes('读 10 页书'), '')
    check('zh rich: completed todo became achievement', html.includes('整理桌面') && html.includes('由待办完成') && html.includes('金牌'), '')
    check('zh rich: milestones & activity present', html.includes('下一里程碑') && html.includes('最近 7 天') && html.includes('已点亮'), '')
    check('zh rich: overdue badge is rendered', html.includes('已逾期 1 天'), '')
    check('zh rich: dialog ids exist in markup (useId works)', /id="[^"]+"/.test(html), '')
    const htmlEn = ReactDOMServer.renderToString(React.createElement(main.comp, { t: ten, ...injected }))
    check('en rich render', htmlEn.includes('Todo wall · Achievement wall') && htmlEn.includes('Overdue by 1d') && htmlEn.includes('From a completed todo'), '')
    const tEnHtml = htmlEn + htmlEn // noop
    const badgeHtml = ReactDOMServer.renderToString(React.createElement(badge.comp, { wide: true, active: false, store: injected.store, t: tzh }))
    check('badge shows count and aria label', badgeHtml.includes('>2<') && badgeHtml.includes('aria-label="待办墙：2 件待办"'), badgeHtml)

    // ---------- 2. midnight rollover: same revision, new stats ----------
    const rolled = JSON.parse(JSON.stringify(rich))
    rolled.stats.today = tomorrowS
    rolled.stats.overdue = rich.stats.overdue + 1
    rolled.stats.dueToday = 0
    rolled.stats.weekActivity = rich.stats.weekActivity.map((d, i) => ({ date: i === 6 ? tomorrowS : d.date, count: i === 6 ? 0 : d.count }))
    serve = rolled
    const beforeToday = injected.store.getSnapshot().data.stats.today
    await injected.store.load({ silent: true })
    const after = injected.store.getSnapshot().data
    check('same-revision stats change is accepted (midnight rollover)', beforeToday === todayS && after.stats.today === tomorrowS && after.stats.dueToday === 0, { beforeToday, afterToday: after.stats.today })

    // ---------- 3. empty render ----------
    serve = emptyRaw
    const second = makeCtx()
    plugin.apply(second.ctx)
    const main2 = second.regs.get('main|todo-wall')
    const inj2 = main2.opts.inject()
    await ready(inj2.store)
    const tzh2 = (k) => second.dicts.todoWall.zh[k] ?? k
    const emptyHtml = ReactDOMServer.renderToString(React.createElement(main2.comp, { t: tzh2, ...inj2 }))
    check('empty: todo empty state + suggestions', emptyHtml.includes('待办墙还是空的') && emptyHtml.includes('整理桌面 5 分钟'), '')
    check('empty: achievement empty state + add form open', emptyHtml.includes('成就墙在等第一枚徽章') && emptyHtml.includes('挂上成就墙'), '')
    check('empty: stats zero and milestone 1', emptyHtml.includes('再完成 1 项点亮下一枚徽章'), '')
  }

  // ---------- 4. modal dialogs render (force open state in-memory) ----------
  {
    const forced = clientSource
      .replace('const [confirm, setConfirm] = useState(null)', "const [confirm, setConfirm] = useState({ title: '删除这条待办？', body: '「整理桌面」会被永久删除，不能恢复。', confirmLabel: '删除', cancelLabel: '取消', tone: 'danger', onConfirm: () => {} })")
      .replace('const [importOpen, setImportOpen] = useState(false)', 'const [importOpen, setImportOpen] = useState(true)')
    check('test transform applied', forced !== clientSource && forced.includes("title: '删除这条待办？'") && forced.includes('useState(true)'), '')
    const plugin2 = loadPlugin(forced)
    serve = rich
    const { ctx, regs, dicts } = makeCtx()
    plugin2.apply(ctx)
    const main = regs.get('main|todo-wall')
    const inj = main.opts.inject()
    await ready(inj.store)
    const tzh = (k) => dicts.todoWall.zh[k] ?? k
    const html = ReactDOMServer.renderToString(React.createElement(main.comp, { t: tzh, ...inj }))
    check('confirm dialog renders with title/body/buttons', html.includes('删除这条待办？') && html.includes('「整理桌面」会被永久删除，不能恢复。') && html.includes('aria-modal="true"'), '')
    check('import dialog renders with modes, ack-free merge, file input, textarea', html.includes('导入备份') && html.includes('合并到现有数据') && html.includes('覆盖现有数据') && html.includes('type="file"') && html.includes('粘贴 JSON'), '')
    check('import dialog has no replace-ack checkbox in merge mode', !html.includes('我确认覆盖现有两堵墙上的全部内容'), '')
    // english dialogs
    const ten = (k) => dicts.todoWall.en[k] ?? k
    const htmlEn = ReactDOMServer.renderToString(React.createElement(main.comp, { t: ten, ...inj }))
    check('en dialogs render', htmlEn.includes('Import a backup') && htmlEn.includes('Start import') && htmlEn.includes('Merge into existing data'), '')
  }

  // ---------- 5. regression: the picked todo is gone before the effect can clear it ----------
  // Found while recording the promo: completing the picked todo made `pickedTodo` undefined for one
  // render, so `pickedTodo !== null && pickedTodo.id` threw and the whole wall hit the error boundary.
  {
    const stale = clientSource.replace('const [picked, setPicked] = useState(null)', "const [picked, setPicked] = useState({ id: 'gone-todo', reason: 'any' })")
    check('regression transform applied', stale !== clientSource && stale.includes("id: 'gone-todo'"), '')
    const plugin3 = loadPlugin(stale)
    serve = rich
    const { ctx, regs, dicts } = makeCtx()
    plugin3.apply(ctx)
    const main = regs.get('main|todo-wall')
    const inj = main.opts.inject()
    await ready(inj.store)
    const tzh = (k) => dicts.todoWall.zh[k] ?? k
    let html = ''
    let err = null
    try {
      html = ReactDOMServer.renderToString(React.createElement(main.comp, { t: tzh, ...inj }))
    } catch (e) { err = e }
    check('stale picked todo does not crash the wall (pickedTodo normalised to null)',
      !err && html.includes('待办墙 · 成就墙') && !html.includes('class="tw-focus"'), err ? String(err.message) : '')
  }

  console.log(`\n${checks.filter((c) => c.ok).length}/${checks.length} checks passed`)
  process.exit(checks.every((c) => c.ok) ? 0 : 1)
} finally {
  try { rmSync(tmp, { recursive: true, force: true }) } catch { /* ignore */ }
}
