// Offline tests for the DeskBox sync engine, plugin service, and Agent-pipe client.
// Uses the real WallStore in temp dirs plus a faithful in-memory DeskBox fake.
import assert from 'node:assert/strict'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const load = (rel) => import(pathToFileURL(path.join(root, rel)).href)
const { WallStore } = await load('lib/store.js')
const { createRoutes } = await load('lib/routes.js')
const { WallError } = await load('lib/util.js')
const sync = await load('lib/deskbox-sync.js')
const {
  DeskBoxClient,
  DeskBoxRequestError,
  EXTERNAL_SOURCE,
  createDeskBoxSync,
  deskboxStateFile,
  loadDeskBoxState,
  mapDeskBoxError,
  mapPriorityToDeskBox,
  resolveDeskBoxConfig,
  runDeskBoxSync,
  saveDeskBoxState,
  todoToDeskBoxFields,
  achievementToDeskBoxFields,
} = sync

const quiet = { info() {}, warn() {} }
const clone = (value) => structuredClone(value)
const debug = (...args) => { if (process.env.DEBUG_DESKBOX_TEST) console.error('[debug]', ...args) }

/* ------------------------------------------------------------------ *
 * In-memory DeskBox fake (same high-level API as DeskBoxClient)
 * ------------------------------------------------------------------ */

class FakeDeskBox {
  constructor({ lists = [{ widgetId: 'list-1', name: '待办' }], denied = [], offline = false } = {}) {
    this.lists = lists.map((list) => ({ widgetId: list.widgetId, name: list.name, items: [] }))
    this.denied = new Set(denied)
    this.offline = offline
    this.calls = []
    this.clock = 0
    this.seq = 0
  }

  tick() {
    this.clock += 1
    return new Date(Date.UTC(2027, 0, 1) + this.clock * 1000).toISOString()
  }

  findList(widgetId) {
    const list = this.lists.find((row) => row.widgetId === widgetId)
    if (!list) throw new DeskBoxRequestError('todo.no_enabled_list')
    return list
  }

  findItem(args, { includeDeleted = true } = {}) {
    let found = []
    for (const list of this.lists) {
      if (args.widgetId && list.widgetId !== args.widgetId) continue
      for (const item of list.items) {
        if (!includeDeleted && item.deleted) continue
        if (args.id && item.id === args.id) found.push({ list, item })
        else if (args.externalSource && args.externalId && item.externalSource === args.externalSource && item.externalId === args.externalId) found.push({ list, item })
      }
    }
    if (found.length > 1) throw new DeskBoxRequestError('todo.ambiguous_key')
    return found[0] || null
  }

  reindex(list) {
    list.items.forEach((item, index) => { item.position = index })
  }

  applyFields(item, args) {
    if (Object.prototype.hasOwnProperty.call(args, 'text')) item.text = args.text
    if (Object.prototype.hasOwnProperty.call(args, 'notes')) item.notes = args.notes
    if (Object.prototype.hasOwnProperty.call(args, 'priority')) item.priority = args.priority
    if (Object.prototype.hasOwnProperty.call(args, 'completed')) item.completed = args.completed === true
    if (Object.prototype.hasOwnProperty.call(args, 'dueIso')) item.dueIso = args.dueIso === 'clear' ? null : args.dueIso
    if (Object.prototype.hasOwnProperty.call(args, 'dueAt')) item.dueAt = args.dueAt === 'clear' ? null : args.dueAt
    if (Object.prototype.hasOwnProperty.call(args, 'steps')) item.steps = clone(args.steps || [])
  }

  moveTo(list, item, position) {
    if (!Number.isInteger(position)) return
    const current = list.items.indexOf(item)
    if (current < 0) return
    list.items.splice(current, 1)
    const target = Math.max(0, Math.min(position, list.items.length))
    list.items.splice(target, 0, item)
    this.reindex(list)
  }

  fingerprint(item) {
    return JSON.stringify({
      text: item.text, notes: item.notes, priority: item.priority, dueIso: item.dueIso,
      steps: item.steps, completed: item.completed, deleted: item.deleted, position: item.position,
      externalSource: item.externalSource, externalId: item.externalId,
    })
  }

  listWire(args) {
    let list
    if (args.widgetId) {
      list = this.findList(args.widgetId)
    } else {
      if (this.lists.length === 0) throw new DeskBoxRequestError('todo.no_enabled_list')
      if (this.lists.length > 1) return { lists: this.lists.map((row) => ({ widgetId: row.widgetId, name: row.name })) }
      list = this.lists[0]
    }
    let rows = list.items.slice().sort((a, b) => a.position - b.position)
    if (!args.includeDeleted) rows = rows.filter((item) => !item.deleted)
    if (args.externalSource) rows = rows.filter((item) => item.externalSource === args.externalSource)
    if (args.completed === true) rows = rows.filter((item) => item.completed)
    if (args.completed === false) rows = rows.filter((item) => !item.completed)
    const offset = args.offset || 0
    const limit = args.limit || 100
    const page = rows.slice(offset, offset + limit)
    return { widgetId: list.widgetId, items: page.map(clone), ...(offset + limit < rows.length ? { nextOffset: offset + limit } : {}) }
  }

  addWire(args) {
    if (!args.text) throw new DeskBoxRequestError('personal.invalid.text')
    const found = this.findItem(args)
    if (!found) {
      const list = args.widgetId ? this.findList(args.widgetId) : (this.lists.length === 1 ? this.lists[0] : null)
      if (!list) throw new DeskBoxRequestError(this.lists.length > 1 ? 'todo.choose_widget' : 'todo.no_enabled_list')
      const item = {
        id: `dbx-${++this.seq}`, widgetId: list.widgetId,
        externalSource: args.externalSource ?? null, externalId: args.externalId ?? null,
        text: args.text, notes: '', priority: 'normal', dueIso: null, dueAt: null,
        steps: [], completed: false, position: list.items.length, deleted: false, updatedAt: this.tick(),
      }
      this.applyFields(item, args)
      const position = Number.isInteger(args.position) ? args.position : list.items.length
      list.items.splice(Math.max(0, Math.min(position, list.items.length)), 0, item)
      this.reindex(list)
      return { widgetId: list.widgetId, changed: true, item: clone(item) }
    }
    const { list, item } = found
    if (item.deleted) throw new DeskBoxRequestError('todo.deleted')
    if (args.ifUpdatedAt !== undefined && item.updatedAt !== args.ifUpdatedAt) throw new DeskBoxRequestError('todo.conflict: re-read updatedAt before retrying.')
    const before = this.fingerprint(item)
    this.applyFields(item, args)
    if (Number.isInteger(args.position)) this.moveTo(list, item, args.position)
    if (this.fingerprint(item) === before) return { widgetId: list.widgetId, changed: false, item: clone(item) }
    item.updatedAt = this.tick()
    return { widgetId: list.widgetId, changed: true, item: clone(item) }
  }

  updateWire(args) {
    const found = this.findItem(args)
    if (!found) throw new DeskBoxRequestError('todo.not_found')
    const { list, item } = found
    if (item.deleted) throw new DeskBoxRequestError('todo.deleted')
    if (args.ifUpdatedAt !== undefined && item.updatedAt !== args.ifUpdatedAt) throw new DeskBoxRequestError('todo.conflict: re-read updatedAt before retrying.')
    const before = this.fingerprint(item)
    this.applyFields(item, args)
    if (Number.isInteger(args.position)) this.moveTo(list, item, args.position)
    if (this.fingerprint(item) === before) return { widgetId: list.widgetId, changed: false, item: clone(item) }
    item.updatedAt = this.tick()
    return { widgetId: list.widgetId, changed: true, item: clone(item) }
  }

  removeWire(args) {
    const found = this.findItem(args)
    if (!found) throw new DeskBoxRequestError('todo.not_found')
    const { list, item } = found
    if (item.deleted) return { widgetId: list.widgetId, changed: false, item: clone(item) }
    if (args.ifUpdatedAt !== undefined && item.updatedAt !== args.ifUpdatedAt) throw new DeskBoxRequestError('todo.conflict: re-read updatedAt before retrying.')
    item.deleted = true
    item.restorable = true
    item.updatedAt = this.tick()
    return { widgetId: list.widgetId, changed: true, item: clone(item) }
  }

  restoreWire(args) {
    const found = this.findItem(args)
    if (!found) throw new DeskBoxRequestError('todo.not_found')
    const { list, item } = found
    if (!item.deleted) throw new DeskBoxRequestError('todo.not_deleted')
    if (item.restorable === false) throw new DeskBoxRequestError('todo.undo_expired')
    if (args.ifUpdatedAt !== undefined && item.updatedAt !== args.ifUpdatedAt) throw new DeskBoxRequestError('todo.conflict: re-read updatedAt before retrying.')
    item.deleted = false
    item.restorable = false
    item.updatedAt = this.tick()
    return { widgetId: list.widgetId, changed: true, item: clone(item) }
  }

  async request(op, args = {}) {
    this.calls.push({ op, args: clone(args) })
    if (this.offline) throw new WallError('deskbox_offline', 'offline', 503)
    if (this.denied.has(op) || this.denied.has('*')) {
      throw new DeskBoxRequestError(op.startsWith('note') ? 'personal.denied' : 'todo.denied')
    }
    switch (op) {
      case 'ping': return { status: 'online', appVersion: '1.6.5-test', mcpContractVersion: 5 }
      case 'todo.list': return this.listWire(args)
      case 'todo.add': return this.addWire(args)
      case 'todo.update': return this.updateWire(args)
      case 'todo.remove': return this.removeWire(args)
      case 'todo.restore': return this.restoreWire(args)
      default: throw new DeskBoxRequestError(`unsupported ${op}`)
    }
  }

  async listTodos({ widgetId = '', externalSource = EXTERNAL_SOURCE, includeDeleted = true } = {}) {
    const items = []
    let resolved = widgetId
    let offset = 0
    for (let page = 0; page < 50; page += 1) {
      const args = { session: true, externalSource, includeDeleted, limit: 200, offset }
      if (resolved) args.widgetId = resolved
      let result
      try { result = await this.request('todo.list', args) } catch (error) { throw mapDeskBoxError(error) }
      if (Array.isArray(result.lists)) {
        const names = result.lists.map((row) => `${row.name}(${row.widgetId})`).join('、')
        throw new WallError('deskbox_multiple_lists', `DeskBox 里有多个已启用的待办格子（${names}），请在插件配置中填写 deskbox.widgetId`, 409)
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

  addTodo(args) { return this.request('todo.add', { session: true, ...args }) }
  updateTodo(args) { return this.request('todo.update', { session: true, ...args }) }
  removeTodo(args) { return this.request('todo.remove', { session: true, ...args }) }
  restoreTodo(args) { return this.request('todo.restore', args) }
  close() {}

  /** Test helpers that emulate what the user does in the DeskBox UI. */
  active(listIndex = 0) { return this.lists[listIndex].items.filter((item) => !item.deleted).sort((a, b) => a.position - b.position) }
  byExternal(externalId, listIndex = 0) { return this.lists[listIndex].items.find((item) => item.externalId === externalId) }
  markCompleted(externalId, value = true, listIndex = 0) {
    const item = this.byExternal(externalId, listIndex)
    assert.ok(item, `no mirror item for ${externalId}`)
    item.completed = value
    item.updatedAt = this.tick()
  }
  deleteByUser(externalId, listIndex = 0) {
    const item = this.byExternal(externalId, listIndex)
    assert.ok(item, `no mirror item for ${externalId}`)
    item.deleted = true
    item.restorable = false
    item.updatedAt = this.tick()
  }
}

/* ------------------------------------------------------------------ *
 * Harness helpers
 * ------------------------------------------------------------------ */

async function withStore(fn) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'wall-deskbox-test-'))
  try {
    const store = new WallStore({ file: path.join(dir, 'data.json'), logger: quiet })
    await store.ready()
    return await fn({ store, dir })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

async function runOnce({ store, desk = new FakeDeskBox(), state = { version: 1, acks: {} }, widgetId = '' }) {
  return { outcome: await runDeskBoxSync({ wall: sync.createLocalWall(store), deskbox: desk, state, widgetId, logger: quiet }), state, desk }
}

const tests = []
const test = (name, fn) => tests.push({ name, fn })

/* ------------------------------------------------------------------ *
 * Pure mapping / config tests
 * ------------------------------------------------------------------ */

test('config defaults, boolean switches and clamps', () => {
  assert.deepEqual(resolveDeskBoxConfig(undefined), { enabled: true, widgetId: '', pipeName: '', autoSyncSeconds: 0 })
  assert.equal(resolveDeskBoxConfig(false).enabled, false)
  assert.equal(resolveDeskBoxConfig(true).enabled, true)
  assert.deepEqual(resolveDeskBoxConfig({ enabled: false, widgetId: '  abc  ', pipeName: ' p ', autoSyncSeconds: 9.9 }), { enabled: false, widgetId: 'abc', pipeName: 'p', autoSyncSeconds: 9 })
  assert.equal(resolveDeskBoxConfig({ autoSyncSeconds: -5 }).autoSyncSeconds, 0)
  assert.equal(resolveDeskBoxConfig({ autoSyncSeconds: 999999 }).autoSyncSeconds, 86400)
})

test('field mapping: title/notes/priority/due/steps/position', () => {
  assert.equal(mapPriorityToDeskBox('high'), 'high')
  assert.equal(mapPriorityToDeskBox('normal'), 'medium')
  assert.equal(mapPriorityToDeskBox('low'), 'normal')
  assert.equal(mapPriorityToDeskBox('weird'), 'medium')
  const fields = todoToDeskBoxFields({
    id: 't-1', title: '整理桌面', notes: '# 说明\n- 一', priority: 'high', dueAt: '2027-01-05',
    subtasks: [{ id: 's1', text: '擦桌子', done: false }, { id: 's2', text: '收纳', done: true }],
  }, 3)
  assert.deepEqual(fields, {
    text: '整理桌面', notes: '# 说明\n- 一', priority: 'high', dueIso: '2027-01-05',
    steps: [{ text: '擦桌子', completed: false }, { text: '收纳', completed: true }], position: 3,
  })
  const noDue = todoToDeskBoxFields({ title: '无日期', priority: 'low', notes: '' }, 0)
  assert.equal(noDue.dueIso, 'clear')
  assert.equal(noDue.priority, 'normal')
  assert.deepEqual(noDue.steps, [])
  const ach = achievementToDeskBoxFields({ title: '已完成', notes: '', priority: 'normal', dueAt: '2027-01-02', subtasks: [{ text: 's', done: true }] }, 9)
  assert.equal(ach.priority, 'medium')
  assert.equal(ach.dueIso, '2027-01-02')
  assert.equal(ach.position, 9)
})

test('raw DeskBox errors map to stable user-facing codes', () => {
  assert.equal(mapDeskBoxError(new DeskBoxRequestError('todo.denied')).code, 'deskbox_denied')
  assert.equal(mapDeskBoxError(new DeskBoxRequestError('todo.no_enabled_list')).code, 'deskbox_no_list')
  assert.equal(mapDeskBoxError(new DeskBoxRequestError('todo.choose_widget: list first')).code, 'deskbox_multiple_lists')
  assert.equal(mapDeskBoxError(new DeskBoxRequestError('todo.conflict: re-read')).code, 'deskbox_conflict')
  assert.equal(mapDeskBoxError(new DeskBoxRequestError('todo.unavailable')).code, 'deskbox_unavailable')
  assert.equal(mapDeskBoxError(new DeskBoxRequestError('todo.weird')).code, 'deskbox_error')
  assert.equal(mapDeskBoxError(new WallError('deskbox_offline', 'x', 503)).code, 'deskbox_offline')
})

/* ------------------------------------------------------------------ *
 * Sync behaviour
 * ------------------------------------------------------------------ */

test('initial mirror: creates pending + historical completed tasks, ignores local/manual items, is idempotent', async () => {
  await withStore(async ({ store }) => {
    const a = (await store.mutate('addTodo', {
      title: '整理桌面', notes: '# 说明\n- 第一条', priority: 'high', dueAt: '2027-01-05', pinned: true,
      subtasks: ['擦桌子', { text: '收纳', done: true }],
    })).result.todo
    const b = (await store.mutate('addTodo', { title: '普通任务', priority: 'normal' })).result.todo
    const c = (await store.mutate('addTodo', { title: '不急任务', priority: 'low' })).result.todo
    const d = (await store.mutate('addTodo', { title: '已经完成的事', priority: 'high', notes: '完成备注' })).result.todo
    await store.mutate('completeTodo', { id: d.id })
    await store.mutate('addAchievement', { title: '手动成就', medal: 'gold' })
    const desk = new FakeDeskBox()
    desk.lists[0].items.push({
      id: 'local-1', widgetId: 'list-1', externalSource: null, externalId: null, text: '本地原有待办',
      notes: '', priority: 'normal', dueIso: null, dueAt: null, steps: [], completed: false, position: 0, deleted: false,
      updatedAt: desk.tick(),
    })

    const first = await runOnce({ store, desk })
    assert.equal(first.outcome.widgetId, 'list-1')
    assert.equal(first.outcome.summary.created, 4)
    assert.equal(first.outcome.summary.updated, 0)
    assert.equal(first.outcome.summary.completed, 0)
    assert.equal(first.outcome.summary.removed, 0)
    const mirrored = desk.active().filter((item) => item.externalSource === EXTERNAL_SOURCE)
    assert.equal(mirrored.length, 4)
    assert.ok(desk.active().some((item) => item.id === 'local-1' && item.text === '本地原有待办'), 'local DeskBox task untouched')
    const ma = desk.byExternal(a.id)
    assert.equal(ma.text, '整理桌面')
    assert.equal(ma.notes, '# 说明\n- 第一条')
    assert.equal(ma.priority, 'high')
    assert.equal(ma.dueIso, '2027-01-05')
    assert.deepEqual(ma.steps, [{ text: '擦桌子', completed: false }, { text: '收纳', completed: true }])
    assert.equal(ma.completed, false)
    assert.equal(desk.byExternal(b.id).priority, 'medium')
    assert.equal(desk.byExternal(c.id).priority, 'normal')
    const md = desk.byExternal(d.id)
    assert.equal(md.completed, true)
    assert.equal(md.notes, '完成备注')
    assert.ok(first.state.acks[d.id], 'historical completion acknowledged')
    assert.equal(desk.active().some((item) => item.externalId === null && item.text === '手动成就'), false)
    // first pending item (pinned) was inserted at position 0, before the local item
    assert.equal(ma.position, 0)

    const beforeCalls = desk.calls.length
    const updatedBefore = new Map(desk.active().map((item) => [item.id, item.updatedAt]))
    const second = await runOnce({ store, desk, state: first.state })
    assert.equal(second.outcome.summary.created, 0)
    assert.equal(second.outcome.summary.updated, 0)
    assert.equal(second.outcome.summary.removed, 0)
    assert.equal(second.outcome.summary.unchanged, 4)
    const mutatingOps = desk.calls.slice(beforeCalls).filter((call) => !['todo.list', 'todo.add'].includes(call.op))
    assert.equal(mutatingOps.length, 0, 'second run issues no update/remove calls')
    assert.equal(desk.calls.slice(beforeCalls).filter((call) => call.op === 'todo.add').length, 3, 'only the 3 pending mirrors are re-offered via upsert (changed=false)')
    for (const item of desk.active()) {
      if (updatedBefore.has(item.id)) assert.equal(item.updatedAt, updatedBefore.get(item.id), `updatedAt churn on ${item.id}`)
    }
  })
})

test('changes on the wall update DeskBox; new todos are created; reorder does not cause churn', async () => {
  await withStore(async ({ store }) => {
    const a = (await store.mutate('addTodo', { title: '原任务', priority: 'low', notes: '旧备注' })).result.todo
    const desk = new FakeDeskBox()
    const first = await runOnce({ store, desk })
    assert.equal(first.outcome.summary.created, 1)
    const firstUpdatedAt = desk.byExternal(a.id).updatedAt

    await store.mutate('updateTodo', { id: a.id, patch: {
      title: '改过的任务', notes: '新备注\n第二行', priority: 'high', dueAt: '2027-02-01',
      subtasks: ['先做这个', { text: '再做那个', done: true }], pinned: true,
    } })
    const e = (await store.mutate('addTodo', { title: '新加的任务', priority: 'normal' })).result.todo
    const second = await runOnce({ store, desk, state: first.state })
    assert.equal(second.outcome.summary.updated, 1)
    assert.equal(second.outcome.summary.created, 1)
    const ma = desk.byExternal(a.id)
    assert.equal(ma.text, '改过的任务')
    assert.equal(ma.notes, '新备注\n第二行')
    assert.equal(ma.priority, 'high')
    assert.equal(ma.dueIso, '2027-02-01')
    assert.deepEqual(ma.steps, [{ text: '先做这个', completed: false }, { text: '再做那个', completed: true }])
    assert.notEqual(ma.updatedAt, firstUpdatedAt)
    assert.equal(desk.byExternal(e.id).text, '新加的任务')
    assert.equal(desk.byExternal(e.id).priority, 'medium')

    // Reorder + pin on the wall without changing fields: no write should happen (order is creation-time only).
    await store.mutate('reorderTodos', { ids: [e.id, a.id] })
    await store.mutate('updateTodo', { id: e.id, patch: { pinned: true } })
    const callsBefore = desk.calls.length
    const updatedBefore = new Map(desk.active().map((item) => [item.id, item.updatedAt]))
    const third = await runOnce({ store, desk, state: second.state })
    assert.equal(third.outcome.summary.updated, 0)
    assert.equal(third.outcome.summary.created, 0)
    assert.equal(third.outcome.summary.unchanged, 2)
    assert.equal(desk.calls.slice(callsBefore).filter((call) => !['todo.list', 'todo.add'].includes(call.op)).length, 0)
    for (const item of desk.active()) assert.equal(item.updatedAt, updatedBefore.get(item.id), `updatedAt churn on ${item.id}`)
  })
})

test('completion in DeskBox completes the DSH todo (creates achievement); repeated syncs do not duplicate it', async () => {
  await withStore(async ({ store }) => {
    const a = (await store.mutate('addTodo', { title: '写总结', priority: 'high', notes: '带备注' })).result.todo
    const b = (await store.mutate('addTodo', { title: '另一件事', priority: 'low' })).result.todo
    const desk = new FakeDeskBox()
    const first = await runOnce({ store, desk })
    assert.equal(first.outcome.summary.created, 2)

    desk.markCompleted(a.id, true)
    const second = await runOnce({ store, desk, state: first.state })
    assert.equal(second.outcome.summary.completed, 1)
    let snapshot = store.getSnapshot()
    assert.deepEqual(snapshot.todos.map((todo) => todo.id), [b.id])
    const achievement = snapshot.achievements.find((row) => row.todoId === a.id)
    assert.ok(achievement)
    assert.equal(achievement.source, 'todo')
    assert.equal(achievement.medal, 'gold')
    assert.equal(achievement.title, '写总结')
    assert.ok(second.state.acks[a.id])
    assert.equal(desk.byExternal(a.id).completed, true)

    const third = await runOnce({ store, desk, state: second.state })
    assert.equal(third.outcome.summary.completed, 0)
    assert.equal(third.outcome.summary.restored, 0)
    snapshot = store.getSnapshot()
    assert.equal(snapshot.achievements.filter((row) => row.todoId === a.id).length, 1)
    assert.equal(snapshot.achievements.length, 1)

    // Restore on the DSH wall → DeskBox task is unchecked again.
    await store.mutate('restoreAchievement', { id: achievement.id })
    const fourth = await runOnce({ store, desk, state: third.state })
    assert.equal(fourth.outcome.summary.restored, 1)
    assert.equal(desk.byExternal(a.id).completed, false)
    assert.equal(fourth.state.acks[a.id], undefined)
    snapshot = store.getSnapshot()
    assert.equal(snapshot.achievements.length, 0)
    assert.equal(snapshot.todos.length, 2)
    const fifth = await runOnce({ store, desk, state: fourth.state })
    assert.equal(fifth.outcome.summary.completed, 0)
    assert.equal(fifth.outcome.summary.restored, 0)
    assert.equal(desk.byExternal(a.id).completed, false)
  })
})

test('completion on the DSH wall mirrors completion to DeskBox; unchecking in DeskBox restores the achievement', async () => {
  await withStore(async ({ store }) => {
    const a = (await store.mutate('addTodo', { title: '做完了', priority: 'normal' })).result.todo
    const desk = new FakeDeskBox()
    const first = await runOnce({ store, desk })
    assert.equal(first.outcome.summary.created, 1)

    const ach = (await store.mutate('completeTodo', { id: a.id })).result.achievement
    const second = await runOnce({ store, desk, state: first.state })
    assert.equal(second.outcome.summary.completed, 0, 'DSH-origin completion is not written back again')
    assert.equal(second.outcome.summary.updated, 1)
    assert.equal(desk.byExternal(a.id).completed, true)
    assert.ok(second.state.acks[a.id])

    desk.markCompleted(a.id, false)
    const third = await runOnce({ store, desk, state: second.state })
    assert.equal(third.outcome.summary.restored, 1)
    let snapshot = store.getSnapshot()
    assert.equal(snapshot.achievements.length, 0)
    assert.equal(snapshot.todos.length, 1)
    assert.equal(snapshot.todos[0].id, a.id)
    assert.equal(third.state.acks[a.id], undefined)

    const fourth = await runOnce({ store, desk, state: third.state })
    assert.equal(fourth.outcome.summary.restored, 0)
    assert.equal(fourth.outcome.summary.completed, 0)
    assert.equal(desk.byExternal(a.id).completed, false)
    assert.equal(store.getSnapshot().todos.length, 1)
  })
})

test('deleting a todo or its achievement removes the DeskBox mirror; local items stay', async () => {
  await withStore(async ({ store }) => {
    const a = (await store.mutate('addTodo', { title: '要删除的', priority: 'normal' })).result.todo
    const b = (await store.mutate('addTodo', { title: '要完成的', priority: 'high' })).result.todo
    const c = (await store.mutate('addTodo', { title: '保留的', priority: 'low' })).result.todo
    const desk = new FakeDeskBox()
    desk.lists[0].items.push({
      id: 'local-1', widgetId: 'list-1', externalSource: null, externalId: null, text: '本地任务', notes: '',
      priority: 'normal', dueIso: null, dueAt: null, steps: [], completed: false, position: 3, deleted: false,
      updatedAt: desk.tick(),
    })
    const first = await runOnce({ store, desk })
    assert.equal(first.outcome.summary.created, 3)

    await store.mutate('deleteTodo', { id: a.id })
    const ach = (await store.mutate('completeTodo', { id: b.id })).result.achievement
    const second = await runOnce({ store, desk, state: first.state })
    assert.equal(second.outcome.summary.removed, 1)
    assert.equal(second.outcome.summary.updated, 1)
    assert.equal(desk.byExternal(a.id).deleted, true)
    assert.equal(desk.byExternal(b.id).completed, true)
    assert.equal(desk.byExternal(c.id).deleted, false)

    await store.mutate('deleteAchievement', { id: ach.id })
    const third = await runOnce({ store, desk, state: second.state })
    assert.equal(third.outcome.summary.removed, 1)
    assert.equal(desk.byExternal(b.id).deleted, true)
    assert.equal(third.state.acks[b.id], undefined)
    assert.equal(desk.byExternal(c.id).deleted, false)
    assert.equal(desk.active().some((item) => item.id === 'local-1'), true)
    assert.equal(store.getSnapshot().todos.length, 1)
  })
})

test('a task deleted by hand in DeskBox is reported as a warning and never deletes the DSH todo', async () => {
  await withStore(async ({ store }) => {
    const a = (await store.mutate('addTodo', { title: '别丢', priority: 'normal' })).result.todo
    const desk = new FakeDeskBox()
    const first = await runOnce({ store, desk })
    desk.deleteByUser(a.id)
    const second = await runOnce({ store, desk, state: first.state })
    assert.equal(second.outcome.summary.removed, 0)
    assert.equal(second.outcome.summary.completed, 0)
    assert.equal(second.outcome.summary.warnings.length, 1)
    assert.equal(second.outcome.summary.warnings[0].id, a.id)
    assert.equal(store.getSnapshot().todos.length, 1)
    assert.equal(desk.byExternal(a.id).deleted, true)
  })
})

test('a tombstone that DeskBox can still undo is restored and re-linked', async () => {
  await withStore(async ({ store }) => {
    const a = (await store.mutate('addTodo', { title: '撤回删除', priority: 'normal' })).result.todo
    const desk = new FakeDeskBox()
    const first = await runOnce({ store, desk })
    const item = desk.byExternal(a.id)
    item.deleted = true
    item.restorable = true
    item.updatedAt = desk.tick()
    const second = await runOnce({ store, desk, state: first.state })
    assert.equal(second.outcome.summary.warnings.length, 0)
    assert.equal(desk.byExternal(a.id).deleted, false)
    assert.equal(second.outcome.summary.created, 0)
  })
})

test('multiple enabled todo lists require widgetId; configured widgetId selects the list', async () => {
  await withStore(async ({ store }) => {
    await store.mutate('addTodo', { title: '任务一', priority: 'normal' })
    const desk = new FakeDeskBox({ lists: [{ widgetId: 'L1', name: '工作' }, { widgetId: 'L2', name: '生活' }] })
    await assert.rejects(
      () => runOnce({ store, desk }),
      (error) => error instanceof WallError && error.code === 'deskbox_multiple_lists' && /工作|生活/.test(error.message),
    )
    const chosen = await runOnce({ store, desk, widgetId: 'L2' })
    assert.equal(chosen.outcome.widgetId, 'L2')
    assert.equal(chosen.outcome.summary.created, 1)
    assert.equal(desk.lists[0].items.length, 0)
    assert.equal(desk.lists[1].items.length, 1)
    assert.equal(chosen.desk.calls[0].args.widgetId, undefined, 'first call discovers the list set without a widgetId')
    assert.ok(chosen.desk.calls.some((call) => call.op === 'todo.list' && call.args.widgetId === 'L2'))
    assert.ok(chosen.desk.calls.some((call) => call.op === 'todo.add' && call.args.widgetId === 'L2'))
  })
})

/* ------------------------------------------------------------------ *
 * Service, state file, real pipe
 * ------------------------------------------------------------------ */

test('service persists state, reports status and maps denied/offline errors', async () => {
  await withStore(async ({ store, dir }) => {
    await store.mutate('addTodo', { title: '服务测试', priority: 'normal' })
    const fake = new FakeDeskBox()
    const service = createDeskBoxSync({ store, config: { enabled: true }, client: fake, logger: quiet, now: () => new Date('2027-01-01T12:00:00Z') })
    assert.equal(service.stateFile, deskboxStateFile(store.file))
    assert.equal(service.getStatus().enabled, true)
    assert.equal(service.getStatus().lastSyncAt, null)
    const result = await service.syncNow()
    assert.equal(result.summary.created, 1)
    assert.equal(service.getStatus().lastSyncAt, '2027-01-01T12:00:00.000Z')
    assert.equal(service.getStatus().lastResult.created, 1)
    assert.equal(service.getStatus().lastError, null)
    const saved = JSON.parse(await readFile(service.stateFile, 'utf8'))
    assert.equal(saved.version, 1)
    assert.ok(saved.acks)
    assert.equal(saved.lastSyncAt, '2027-01-01T12:00:00.000Z')

    const denied = new FakeDeskBox({ denied: ['todo.list'] })
    const service2 = createDeskBoxSync({ store, config: { enabled: true }, client: denied, logger: quiet })
    await assert.rejects(() => service2.syncNow(), (error) => error.code === 'deskbox_denied' && error.status === 403)
    assert.equal(service2.getStatus().lastError.code, 'deskbox_denied')
    assert.equal(service2.getStatus().busy, false)

    const offline = new FakeDeskBox({ offline: true })
    const service3 = createDeskBoxSync({ store, config: { enabled: true }, client: offline, logger: quiet })
    await assert.rejects(() => service3.syncNow(), (error) => error.code === 'deskbox_offline')

    const disabled = createDeskBoxSync({ store, config: { enabled: false }, client: new FakeDeskBox(), logger: quiet })
    assert.equal(disabled.getStatus().enabled, false)
    await assert.rejects(() => disabled.syncNow(), (error) => error.code === 'deskbox_disabled')
  })
})

test('corrupt sync-state file falls back to empty state without touching the wall', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'wall-deskbox-state-'))
  try {
    const file = path.join(dir, 'deskbox-sync.json')
    await writeFile(file, '{ not json', 'utf8')
    const state = await loadDeskBoxState(file, quiet)
    assert.deepEqual(state.acks, {})
    const full = { version: 1, acks: { 't-1': { at: 'x' }, bad: 'ignore-me' }, lastSyncAt: null, lastResult: null }
    await saveDeskBoxState(file, full)
    const round = await loadDeskBoxState(file, quiet)
    assert.ok(round.acks['t-1'])
    assert.equal(round.acks.bad, undefined)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('real named pipe: newline JSON protocol, pagination, session flag, state and error paths', async () => {
  const pipePath = process.platform === 'win32'
    ? `\\\\.\\pipe\\dsh-todo-wall-test-${process.pid}-${Date.now()}`
    : path.join(os.tmpdir(), `dsh-todo-wall-test-${process.pid}-${Date.now()}.sock`)
  const fake = new FakeDeskBox()
  let denyNext = false
  let connections = 0
  const server = net.createServer((socket) => {
    connections += 1
    let buffer = ''
    socket.setEncoding('utf8')
    socket.on('data', (chunk) => {
      buffer += chunk
      let index
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim()
        buffer = buffer.slice(index + 1)
        if (!line) continue
        const request = JSON.parse(line)
        debug('server <-', request.op, request.widgetId ?? '', request.externalId ?? '')
        if (denyNext) {
          denyNext = false
          socket.write(`${JSON.stringify({ ok: false, error: 'todo.denied' })}\n`)
          continue
        }
        Promise.resolve(fake.request(request.op, request)).then(
          (result) => { debug('server ->', request.op, 'ok'); socket.write(`${JSON.stringify({ ok: true, result })}\n`) },
          (error) => { debug('server ->', request.op, 'ERR', error?.raw || error?.message || error); socket.write(`${JSON.stringify({ ok: false, error: error instanceof DeskBoxRequestError ? error.raw : 'todo.unavailable' })}\n`) },
        )
      }
    })
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(pipePath, resolve) })
  debug('server listening', pipePath)
  try {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'wall-deskbox-pipe-'))
    try {
      const store = new WallStore({ file: path.join(dir, 'data.json'), logger: quiet })
      await store.ready()
      const todo = (await store.mutate('addTodo', { title: '管道任务', notes: '备注一', priority: 'high', subtasks: ['步骤一', { text: '步骤二', done: true }] })).result.todo
      const client = new DeskBoxClient({ pipeName: pipePath, timeoutMs: 5000 })
      const service = createDeskBoxSync({ store, config: { enabled: true }, client, logger: quiet })
      debug('before first sync')
      const first = await service.syncNow()
      debug('after first sync', first.summary)
      assert.equal(first.summary.created, 1)
      assert.equal(fake.byExternal(todo.id).notes, '备注一')
      assert.equal(fake.byExternal(todo.id).priority, 'high')
      const addCall = fake.calls.find((call) => call.op === 'todo.add')
      assert.equal(addCall.args.session, true)
      assert.equal(addCall.args.externalSource, EXTERNAL_SOURCE)
      assert.equal(addCall.args.externalId, todo.id)
      assert.equal(addCall.args.ifUpdatedAt, undefined, 'no optimistic token when creating')
      assert.equal(connections, 1)

      // The same connection is reused on the next run so DeskBox's 15-minute session grant can apply.
      const second = await service.syncNow()
      assert.equal(second.summary.unchanged, 1)
      assert.equal(connections, 1)

      // Completion round-trip over the wire.
      fake.markCompleted(todo.id, true)
      const third = await service.syncNow()
      assert.equal(third.summary.completed, 1)
      assert.equal(store.getSnapshot().todos.length, 0)
      assert.equal(store.getSnapshot().achievements.length, 1)
      assert.equal(fake.byExternal(todo.id).completed, true)

      // Denied approval surfaces as deskbox_denied.
      denyNext = true
      debug('before denied sync')
      await assert.rejects(() => service.syncNow(), (error) => error.code === 'deskbox_denied')
      debug('after denied sync')
      assert.equal(service.getStatus().lastError.code, 'deskbox_denied')

      // After a denial the client can still reconnect/continue on the next attempt.
      const fourth = await service.syncNow()
      debug('after fourth sync')
      assert.equal(fourth.summary.completed, 0)
      service.dispose()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }

    const missing = new DeskBoxClient({ pipeName: `${pipePath}-missing`, timeoutMs: 1200 })
    await assert.rejects(() => missing.request('ping', {}), (error) => error.code === 'deskbox_offline')
    missing.close()
  } finally {
    debug('closing server')
    await new Promise((resolve) => server.close(resolve))
    debug('server closed')
  }
})

test('real named pipe: list pagination follows nextOffset', async () => {
  const pipePath = process.platform === 'win32'
    ? `\\\\.\\pipe\\dsh-todo-wall-page-${process.pid}-${Date.now()}`
    : path.join(os.tmpdir(), `dsh-todo-wall-page-${process.pid}-${Date.now()}.sock`)
  const pages = new Map()
  const server = net.createServer((socket) => {
    let buffer = ''
    socket.setEncoding('utf8')
    socket.on('data', (chunk) => {
      buffer += chunk
      let index
      while ((index = buffer.indexOf('\n')) >= 0) {
        const request = JSON.parse(buffer.slice(0, index))
        buffer = buffer.slice(index + 1)
        assert.equal(request.op, 'todo.list')
        assert.equal(request.session, true)
        const offset = request.offset
        if (offset === 0) socket.write(`${JSON.stringify({ ok: true, result: { widgetId: 'L1', items: [{ externalSource: 'dsh-todo-wall', externalId: 'a', deleted: false }], nextOffset: 1 } })}\n`)
        else socket.write(`${JSON.stringify({ ok: true, result: { widgetId: 'L1', items: [{ externalSource: 'dsh-todo-wall', externalId: 'b', deleted: false }] } })}\n`)
      }
    })
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(pipePath, resolve) })
  try {
    const client = new DeskBoxClient({ pipeName: pipePath, timeoutMs: 3000 })
    const result = await client.listTodos({ includeDeleted: true })
    assert.equal(result.widgetId, 'L1')
    assert.deepEqual(result.items.map((item) => item.externalId), ['a', 'b'])
    client.close()
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('CLI module parses and --help exits cleanly', async () => {
  const { spawnSync } = await import('node:child_process')
  const cli = path.join(root, 'scripts', 'deskbox-sync.mjs')
  const help = spawnSync(process.execPath, [cli, '--help'], { encoding: 'utf8' })
  assert.equal(help.status, 0, help.stderr)
  assert.match(help.stdout, /--widget-id/)
  const bad = spawnSync(process.execPath, [cli, '--bogus'], { encoding: 'utf8' })
  assert.equal(bad.status, 2)
  assert.match(bad.stderr, /未知选项/)
})

test('HTTP routes: GET status, POST sync, method fences, disabled and denied errors', async () => {
  await withStore(async ({ store }) => {
    await store.mutate('addTodo', { title: '路由任务', priority: 'normal' })
    const fake = new FakeDeskBox()
    const service = createDeskBoxSync({ store, config: { enabled: true }, client: fake, logger: quiet })
    const route = createRoutes({ store, version: '1.0.0', logger: quiet, deskbox: service })[0]
    const call = async (url, { method = 'GET', headers = {} } = {}) => {
      const response = {
        statusCode: null, headers: null, body: null, writableEnded: false,
        writeHead(status, responseHeaders) { this.statusCode = status; this.headers = responseHeaders },
        end(text) { this.body = text; this.writableEnded = true },
      }
      await route.handler({ url, method, headers }, response)
      return { status: response.statusCode, headers: response.headers, body: JSON.parse(response.body) }
    }

    let r = await call('/api/todo-wall/deskbox')
    assert.equal(r.status, 200)
    assert.equal(r.body.ok, true)
    assert.equal(r.body.result.enabled, true)
    assert.equal(r.body.result.lastSyncAt, null)

    r = await call('/api/todo-wall/deskbox/sync', { method: 'GET' })
    assert.equal(r.status, 405)
    assert.equal(r.headers.allow, 'POST')

    r = await call('/api/todo-wall/deskbox/sync', { method: 'POST', headers: { origin: 'https://evil.example' } })
    assert.equal(r.status, 403)
    assert.equal(r.body.error.code, 'forbidden')

    r = await call('/api/todo-wall/deskbox/sync', { method: 'POST' })
    assert.equal(r.status, 200)
    assert.equal(r.body.ok, true)
    assert.equal(r.body.result.created, 1)
    assert.equal(r.body.data.todos.length, 1)
    assert.equal(r.body.data.revision, store.getSnapshot().revision)
    assert.equal(fake.active().length, 1)

    r = await call('/api/todo-wall/deskbox')
    assert.equal(r.body.result.lastSyncAt, service.getStatus().lastSyncAt)
    assert.equal(r.body.result.lastResult.created, 1)
    service.dispose()

    const deniedService = createDeskBoxSync({ store, config: { enabled: true }, client: new FakeDeskBox({ denied: ['todo.list'] }), logger: quiet })
    const deniedRoute = createRoutes({ store, version: '1.0.0', logger: quiet, deskbox: deniedService })[0]
    const deniedResponse = {
      statusCode: null, headers: null, body: null, writableEnded: false,
      writeHead(status, responseHeaders) { this.statusCode = status; this.headers = responseHeaders },
      end(text) { this.body = text; this.writableEnded = true },
    }
    await deniedRoute.handler({ url: '/api/todo-wall/deskbox/sync', method: 'POST', headers: {} }, deniedResponse)
    assert.equal(deniedResponse.statusCode, 403)
    assert.equal(JSON.parse(deniedResponse.body).error.code, 'deskbox_denied')
    deniedService.dispose()

    const bareRoute = createRoutes({ store, version: '1.0.0', logger: quiet })[0]
    const bareResponse = {
      statusCode: null, headers: null, body: null, writableEnded: false,
      writeHead(status, responseHeaders) { this.statusCode = status; this.headers = responseHeaders },
      end(text) { this.body = text; this.writableEnded = true },
    }
    await bareRoute.handler({ url: '/api/todo-wall/deskbox/sync', method: 'POST', headers: {} }, bareResponse)
    assert.equal(bareResponse.statusCode, 409)
    assert.equal(JSON.parse(bareResponse.body).error.code, 'deskbox_disabled')
  })
})

/* ------------------------------------------------------------------ *
 * Run
 * ------------------------------------------------------------------ */

let passed = 0
let failed = 0
for (const { name, fn } of tests) {
  try {
    await fn()
    passed += 1
    console.log(`PASS  ${name}`)
  } catch (error) {
    failed += 1
    console.log(`FAIL  ${name}\n      ${error?.stack || error}`)
  }
}
console.log(`\n${passed}/${tests.length} tests passed`)
process.exit(failed === 0 ? 0 : 1)
