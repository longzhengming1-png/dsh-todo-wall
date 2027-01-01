import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const load = (rel) => import(pathToFileURL(path.join(root, rel)).href)
const { WallStore } = await load('lib/store.js')
const util = await load('lib/util.js')
const { createTools } = await load('lib/tools.js')
const { buildGuidance } = await load('lib/guidance.js')

const dir = await mkdtemp(path.join(os.tmpdir(), 'wall-test-'))
const file = path.join(dir, 'data.json')
const logs = []
const logger = { info: (m) => logs.push(m), warn: (m) => logs.push('WARN ' + m), error: (m) => logs.push('ERR ' + m) }
let now = new Date('2026-12-31T10:00:00+08:00')
const store = new WallStore({ file, logger, now: () => now })
await store.ready()

let r = await store.mutate('addTodo', { title: '  整理桌面  ', notes: '把桌上的东西归位\n第二行', priority: 'high', tags: ['生活', '#生活', 'home'], dueAt: '2026-12-31', subtasks: ['擦桌子', { text: '收纳', done: true }] })
const t1 = r.result.todo
console.log('ADD', t1.id, t1.title, t1.tags, t1.subtasks.length, t1.order)

r = await store.mutate('addTodo', { title: '读 10 页书', priority: 'low' })
const t2 = r.result.todo
console.log('ADD2', t2.id, t2.order)

r = await store.mutate('addTodo', { title: '   ' }).catch((e) => ({ err: e.code }))
console.log('EMPTY TITLE', r)

r = await store.mutate('updateTodo', { id: t1.id, patch: { pinned: true, subtasks: [{ id: t1.subtasks[0].id, text: '擦桌子', done: true }, '收纳', '倒垃圾'] } })
console.log('UPDATE', r.result.todo.pinned, r.result.todo.subtasks.map((s) => `${s.text}:${s.done}`).join(','))

const pick = store.pick()
console.log('PICK', pick.todo.title, pick.reason)

r = await store.mutate('completeTodo', { id: t1.id })
const a1 = r.result.achievement
console.log('COMPLETE', a1.id, a1.source, a1.medal, a1.date, a1.todoId === t1.id, a1.subtasks.length, 'pending=', r.snapshot.todos.length)

r = await store.mutate('addAchievement', { title: '早睡了一次', date: '2026-12-30', medal: 'gold', notes: '11 点前关灯' })
const a2 = r.result.achievement
console.log('ACH', a2.id, a2.date, a2.medal)
r = await store.mutate('updateAchievement', { id: a2.id, patch: { notes: '11 点前关灯，睡到自然醒', tags: ['健康'] } })
console.log('ACH UPDATE', r.result.achievement.notes)

const s = store.getSnapshot().stats
console.log('STATS', JSON.stringify({ pending: s.pending, total: s.totalAchievements, doneToday: s.doneToday, doneThisWeek: s.doneThisWeek, doneThisMonth: s.doneThisMonth, streak: s.streak, longest: s.longestStreak, next: s.nextMilestone, tags: s.topTags, week: s.weekActivity.map((d) => d.count) }))

// rollover: next day, streak should still hold via yesterday
now = new Date('2027-01-01T09:00:00+08:00')
console.log('STATS NEXT DAY streak=', store.getSnapshot().stats.streak, 'doneToday=', store.getSnapshot().stats.doneToday)

r = await store.mutate('restoreAchievement', { id: a1.id })
console.log('RESTORE', r.result.todo.id === t1.id, r.result.todo.title, r.result.todo.priority, r.result.todo.subtasks.length)
r = await store.mutate('restoreAchievement', { id: a2.id }).catch((e) => ({ err: e.code }))
console.log('RESTORE MANUAL ->', r)

const reorderIds = store.getSnapshot().todos.map((t) => t.id).reverse()
r = await store.mutate('reorderTodos', { ids: reorderIds }).catch((e) => ({ err: e.code }))
console.log('REORDER', store.getSnapshot().todos.map((t) => t.title).join(' | '))

// persistence across reload
const disk = JSON.parse(await readFile(file, 'utf8'))
console.log('DISK', disk.todos.length, disk.achievements.length, 'revision', disk.revision)
const store2 = new WallStore({ file, logger })
await store2.ready()
console.log('RELOAD', store2.getSnapshot().todos.map((t) => t.title).join(' | '), '|', store2.getSnapshot().achievements.length)

// import
const exported = JSON.stringify({ format: 'dsh-todo-wall', version: 1, todos: [{ title: '导入的待办', priority: 'high' }], achievements: [{ title: '导入的成就', date: '2026-12-01', medal: 'bronze' }] })
r = await store2.mutate('importData', { mode: 'merge', data: JSON.parse(exported) })
console.log('IMPORT MERGE', JSON.stringify(r.result.imported), 'skipped', r.result.skipped)
r = await store2.mutate('importData', { mode: 'replace', data: JSON.parse(exported) })
console.log('IMPORT REPLACE', r.snapshot.todos.length, r.snapshot.achievements.length)

// tools smoke
const tools = createTools(store2)
const tool = tools[0]
const list = await tool.execute({ action: 'list', status: 'all' })
console.log('TOOL LIST\n' + list.summary)
const added = await tool.execute({ action: 'add', title: '工具加的待办', notes: '来自 Agent' })
console.log('TOOL ADD ->', added.summary)
const id = added.items[0].id
console.log('TOOL COMPLETE ->', (await tool.execute({ action: 'complete', id })).summary)
console.log('TOOL BAD ->', (await tool.execute({ action: 'complete', id: 't-nope' })).summary)
console.log('TOOL PICK ->', (await tool.execute({ action: 'pick' })).summary)
console.log('GUIDANCE\n' + buildGuidance(store2))

// corrupt file handling
const dir2 = await mkdtemp(path.join(os.tmpdir(), 'wall-test2-'))
const file2 = path.join(dir2, 'data.json')
await writeFile(file2, '{ not json', 'utf8')
const store3 = new WallStore({ file: file2, logger })
await store3.ready()
console.log('CORRUPT ->', store3.getSnapshot().todos.length, store3.getSnapshot().notice)
console.log('LOGS', logs.slice(-3))

await rm(dir, { recursive: true, force: true })
await rm(dir2, { recursive: true, force: true })
