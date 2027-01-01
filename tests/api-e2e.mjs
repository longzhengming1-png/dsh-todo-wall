// Live end-to-end API verification against the running DSH plugin.
// Creates items prefixed with 【E2E】 and removes them in a finally block.
const BASE = (process.env.WALL_BASE_URL || 'http://127.0.0.1:9086').replace(/\/$/, '') + '/api/todo-wall'
const results = []
function check(name, cond, detail) {
  results.push({ name, ok: !!cond, detail: cond ? undefined : detail })
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  -> ' + JSON.stringify(detail)}`)
}
async function getState() {
  const r = await fetch(`${BASE}/state`)
  const b = await r.json()
  if (!r.ok || b.ok !== true) throw new Error('state failed: ' + JSON.stringify(b))
  return b.data
}
async function action(actionName, payload = {}) {
  const r = await fetch(`${BASE}/action`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: actionName, ...payload }) })
  const b = await r.json()
  return { status: r.status, body: b }
}
const today = new Date()
const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
const y = new Date(today.getTime() - 86400000)
const yStr = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`

const baseline = await getState()
const basePending = baseline.todos.length
const baseAch = baseline.achievements.length
console.log('baseline:', basePending, 'todos,', baseAch, 'achievements, revision', baseline.revision)

let A, B, C, M, imported = []
try {
  // ---- validation + HTTP fences ----
  let r = await action('addTodo', { title: '   ' })
  check('empty title rejected', r.status === 400 && r.body.ok === false && r.body.error.code === 'title_required', r)
  r = await action('completeTodo', { id: 't-nope' })
  check('missing id -> 404 not_found', r.status === 404 && r.body.error.code === 'not_found', r)
  r = await action('bogus')
  check('unknown action -> 400', r.status === 400 && r.body.error.code === 'unknown_action', r)
  r = await fetch(`${BASE}/action`)
  check('GET /action -> 405 with Allow', r.status === 405 && r.headers.get('allow') === 'POST', r.status)
  r = await fetch(`${BASE}/action`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{"action":"pick"}' })
  check('non-JSON POST -> 415', r.status === 415, r.status)
  r = await fetch(`${BASE}/state`, { headers: { origin: 'https://evil.example' } })
  check('cross-origin Origin -> 403', r.status === 403, r.status)
  r = await fetch(`${BASE}/nope`)
  check('unknown subpath -> 404', r.status === 404, r.status)

  // ---- add ----
  r = await action('addTodo', { title: '【E2E】写一段测试', notes: '第一行说明\n第二行说明', priority: 'high', tags: ['测试', 'e2e', '#测试'], dueAt: todayStr, pinned: true, subtasks: ['步骤一', { text: '步骤二', done: true }] })
  A = r.body.result?.todo
  check('addTodo A', r.status === 200 && r.body.ok && /^t-[a-z0-9]+$/.test(A.id) && A.title === '【E2E】写一段测试' && A.notes === '第一行说明\n第二行说明' && A.priority === 'high' && A.tags.length === 2 && A.subtasks.length === 2 && A.subtasks[1].done === true && A.pinned === true && A.dueAt === todayStr, r.body)
  r = await action('addTodo', { title: '【E2E】普通待办', priority: 'normal' })
  B = r.body.result.todo
  r = await action('addTodo', { title: '【E2E】不急待办', priority: 'low', tags: ['生活'] })
  C = r.body.result.todo
  check('pending increments', r.body.data.todos.length === basePending + 3 && r.body.data.stats.pending === basePending + 3, r.body.data.stats)
  check('new items have distinct short ids', new Set([A.id, B.id, C.id]).size === 3)

  // ---- update ----
  r = await action('updateTodo', { id: A.id, patch: { title: '【E2E】写一段测试（已改）', tags: ['测试'], dueAt: yStr, subtasks: A.subtasks.map((s, i) => ({ ...s, done: i === 0 })) } })
  const A2 = r.body.result?.todo
  check('updateTodo patches title/tags/due/subtasks', r.body.ok && A2.title === '【E2E】写一段测试（已改）' && A2.tags.length === 1 && A2.dueAt === yStr && A2.subtasks[0].done === true && A2.subtasks[1].done === false && A2.priority === 'high', A2)
  r = await action('updateTodo', { id: A.id, patch: { title: '' } })
  check('updateTodo rejects empty title', r.status === 400 && r.body.error.code === 'title_required', r.body)
  r = await action('updateTodo', { id: A.id, patch: { dueAt: '2026-13-40' } })
  check('updateTodo rejects invalid date', r.status === 400 && r.body.error.code === 'invalid_due_date', r.body)

  // ---- pick ----
  r = await action('pick')
  const picked = r.body.result
  check('pick returns a pending todo with a reason', r.body.ok && picked && ['overdue', 'dueToday', 'dueSoon', 'highPriority', 'pinned', 'any'].includes(picked.reason) && [A.id, B.id, C.id].includes(picked.todo.id), picked)
  check('pick is read-only', r.body.data.revision === (await getState()).revision)

  // ---- complete -> achievement ----
  r = await action('completeTodo', { id: A.id })
  const achA = r.body.result?.achievement
  check('completeTodo creates gold achievement with snapshot', r.body.ok && /^a-[a-z0-9]+$/.test(achA.id) && achA.source === 'todo' && achA.todoId === A.id && achA.medal === 'gold' && achA.date === todayStr && achA.title === '【E2E】写一段测试（已改）' && achA.notes.includes('第二行') && achA.priority === 'high' && achA.subtasks.length === 2 && achA.tags[0] === '测试', achA)
  check('todo removed, achievement added', r.body.data.todos.length === basePending + 2 && r.body.data.achievements.length === baseAch + 1 && r.body.data.stats.doneToday >= 1, { s: r.body.data.stats })
  check('stats: next milestone reflects total', r.body.data.stats.totalAchievements === baseAch + 1 && r.body.data.stats.milestones.some((m) => m.reached === (baseAch + 1 >= m.target)), r.body.data.stats.milestones)

  // ---- restore ----
  r = await action('restoreAchievement', { id: achA.id })
  const back = r.body.result?.todo
  check('restoreAchievement returns todo with original id and fields', r.body.ok && back.id === A.id && back.title === achA.title && back.priority === 'high' && back.subtasks.length === 2 && back.tags[0] === '测试' && back.dueAt === yStr && r.body.data.achievements.length === baseAch && r.body.data.todos.length === basePending + 3, back)

  // ---- complete again, manual achievement ----
  r = await action('completeTodo', { id: A.id })
  const achA2 = r.body.result.achievement
  r = await action('addAchievement', { title: '【E2E】手动成就', notes: '心得：慢慢来', date: yStr, medal: 'gold', tags: ['健康'], pinned: false })
  M = r.body.result?.achievement
  check('addAchievement manual', r.body.ok && /^a-[a-z0-9]+$/.test(M.id) && M.source === 'manual' && M.medal === 'gold' && M.date === yStr && M.tags[0] === '健康', M)
  r = await action('updateAchievement', { id: M.id, patch: { medal: 'bronze', pinned: true, notes: '心得：慢慢来，睡够了' } })
  check('updateAchievement patches', r.body.ok && r.body.result.achievement.medal === 'bronze' && r.body.result.achievement.pinned === true && r.body.result.achievement.notes.includes('睡够了'), r.body.result)
  r = await action('restoreAchievement', { id: M.id })
  check('restore rejects manual achievement', r.status === 400 && r.body.error.code === 'not_from_todo', r.body)

  // ---- reorder ----
  r = await action('reorderTodos', { ids: [C.id, B.id] })
  check('reorderTodos ok', r.body.ok && r.body.data.todos[0].id === C.id && r.body.data.todos[1].id === B.id, r.body.data.todos.map((t) => t.title))

  // ---- stats + state ----
  const st = await getState()
  check('GET state shape', Array.isArray(st.todos) && Array.isArray(st.achievements) && typeof st.dataFile === 'string' && Array.isArray(st.stats.weekActivity) && st.stats.weekActivity.length === 7 && Array.isArray(st.stats.milestones), Object.keys(st))
  check('achievement sorting: pinned first then date desc', st.achievements[0].id === M.id && st.achievements[0].pinned === true, st.achievements.map((a) => [a.title, a.pinned, a.date]))

  // ---- merge import ----
  const before = await getState()
  r = await action('importData', { mode: 'merge', data: { format: 'dsh-todo-wall', version: 1, todos: [{ title: '【E2E】导入的待办', priority: 'high', notes: '来自导入' }, { title: '【E2E】导入的待办 2' }], achievements: [{ title: '【E2E】导入的成就', date: yStr, medal: 'silver', notes: '导入' }] } })
  check('import merge adds items', r.body.ok && r.body.result.imported.todos === 2 && r.body.result.imported.achievements === 1 && r.body.data.todos.length === before.todos.length + 2 && r.body.data.achievements.length === before.achievements.length + 1, r.body.result)
  r = await action('importData', { mode: 'merge', data: { todos: [{ title: '【E2E】无 id 的新条目' }] } })
  check('merge assigns fresh ids to id-less incoming items', r.body.ok && r.body.result.imported.todos === 1 && r.body.data.todos.length === before.todos.length + 3, r.body.result)
  r = await action('importData', { mode: 'merge', data: { todos: [{ title: '【E2E】写一段测试（已改）' }] } })
  check('merge of an export-shaped payload works', r.body.ok && r.body.result.imported.todos === 1, r.body.result)
  r = await action('importData', { mode: 'merge', data: {} })
  check('import rejects missing lists', r.status === 400 && r.body.error.code === 'invalid_import', r.body)
  const beforeUnknown = (await getState()).todos.length
  r = await action('importData', { mode: 'bogus', data: { todos: [{ title: '【E2E】未知模式导入' }] } })
  check('unknown import mode falls back to merge', r.body.ok && r.body.result.mode === 'merge' && r.body.data.todos.length === beforeUnknown + 1, r.body.result)

  // ---- persisted file ----
  const fs = await import('node:fs/promises')
  const disk = JSON.parse(await fs.readFile(st.dataFile, 'utf8'))
  check('data file holds latest state', disk.revision === (await getState()).revision && disk.todos.length === (await getState()).todos.length && disk.achievements.length === (await getState()).achievements.length, { rev: disk.revision })
  const dirEntries = await fs.readdir(st.dataFile.replace(/[\\/][^\\/]+$/, ''))
  check('no temp files left behind', dirEntries.every((n) => !n.includes('.tmp-')), dirEntries)
} finally {
  // cleanup everything tagged 【E2E】 (including state created by earlier partial runs)
  const st = await getState()
  for (const todo of st.todos.filter((t) => t.title.startsWith('【E2E】'))) {
    await action('deleteTodo', { id: todo.id })
  }
  for (const ach of st.achievements.filter((a) => a.title.startsWith('【E2E】'))) {
    await action('deleteAchievement', { id: ach.id })
  }
  const final = await getState()
  check('cleanup restored baseline counts', final.todos.length === basePending && final.achievements.length === baseAch, { todos: final.todos.length, ach: final.achievements.length, basePending, baseAch })
}
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length === 0 ? 0 : 1)
