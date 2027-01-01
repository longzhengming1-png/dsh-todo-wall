/**
 * Domain model for the wall: normalisation (load / import), view ordering,
 * statistics (streak, milestones, 7-day activity) and the "pick for me"
 * recommendation. Pure functions only; persistence lives in store.js.
 *
 * @module dsh-todo-wall/model
 */
import {
  SCHEMA_VERSION, LIMITS, PRIORITIES, WallError, newId, nowIso, dateStr,
  isValidDateStr, addDays, dayDiff, cleanText, cleanLine, cleanTags,
  cleanPriority, cleanMedal, cleanSubtasks, safeOrder,
} from './util.js'

/** An empty, well-formed document. */
export function emptyDoc(now = new Date()) {
  const iso = nowIso(now)
  return {
    version: SCHEMA_VERSION,
    revision: 0,
    createdAt: iso,
    updatedAt: iso,
    todos: [],
    achievements: [],
  }
}

/** An ISO timestamp if the value is a parseable date, else the fallback. */
function isoOr(value, fallback) {
  if (typeof value !== 'string') return fallback
  const t = Date.parse(value)
  if (!Number.isFinite(t)) return fallback
  return new Date(t).toISOString()
}

/** Ids stay short strings; generated ids stay UUIDs. */
function cleanId(value) {
  if (typeof value !== 'string') return newId()
  const trimmed = value.trim()
  if (trimmed === '' || trimmed.length > 80) return newId()
  return trimmed
}

/** Lenient due-date cleaner for salvage paths (bad values become null). */
function looseDate(value) {
  return isValidDateStr(value) ? value : null
}

/**
 * Normalise one stored/imported todo. Returns null when it has no usable title.
 * @param {unknown} raw
 * @param {object} [options]
 * @returns {object | null}
 */
export function normalizeTodo(raw, { now = new Date(), fallbackOrder = 0 } = {}) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const title = cleanLine(raw.title, LIMITS.title)
  if (title === '') return null
  const iso = nowIso(now)
  const createdAt = isoOr(raw.createdAt, iso)
  return {
    id: cleanId(raw.id),
    title,
    notes: cleanText(raw.notes, LIMITS.notes),
    priority: cleanPriority(raw.priority),
    tags: cleanTags(raw.tags),
    dueAt: looseDate(raw.dueAt),
    pinned: raw.pinned === true,
    subtasks: cleanSubtasks(raw.subtasks),
    createdAt,
    updatedAt: isoOr(raw.updatedAt, createdAt),
    order: safeOrder(raw.order, fallbackOrder),
  }
}

/**
 * Normalise one stored/imported achievement. Returns null without a title.
 * @param {unknown} raw
 * @param {object} [options]
 * @returns {object | null}
 */
export function normalizeAchievement(raw, { now = new Date() } = {}) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const title = cleanLine(raw.title, LIMITS.title)
  if (title === '') return null
  const iso = nowIso(now)
  const createdAt = isoOr(raw.createdAt, iso)
  const source = raw.source === 'todo' ? 'todo' : 'manual'
  return {
    id: cleanId(raw.id),
    title,
    notes: cleanText(raw.notes, LIMITS.notes),
    date: isValidDateStr(raw.date) ? raw.date : dateStr(new Date(createdAt)),
    medal: cleanMedal(raw.medal),
    tags: cleanTags(raw.tags),
    pinned: raw.pinned === true,
    source,
    todoId: source === 'todo' ? cleanId(raw.todoId) : null,
    todoCreatedAt: source === 'todo' ? isoOr(raw.todoCreatedAt, createdAt) : null,
    priority: PRIORITIES.includes(raw.priority) ? raw.priority : null,
    dueAt: source === 'todo' ? looseDate(raw.dueAt) : null,
    subtasks: cleanSubtasks(raw.subtasks),
    createdAt,
    updatedAt: isoOr(raw.updatedAt, createdAt),
  }
}

/**
 * Salvage an arbitrary parsed document into the current shape. Never throws:
 * unusable entries are dropped, duplicate ids are regenerated.
 * @param {unknown} raw
 * @param {Date} [now]
 * @returns {object}
 */
export function normalizeDoc(raw, now = new Date()) {
  const doc = emptyDoc(now)
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return doc
  doc.createdAt = isoOr(raw.createdAt, doc.createdAt)
  doc.updatedAt = isoOr(raw.updatedAt, doc.createdAt)
  doc.revision = Math.max(0, safeOrder(raw.revision, 0))

  const todoIds = new Set()
  if (Array.isArray(raw.todos)) {
    let index = 0
    for (const item of raw.todos) {
      const todo = normalizeTodo(item, { now, fallbackOrder: index })
      if (todo === null) continue
      if (todoIds.has(todo.id)) todo.id = newId()
      todoIds.add(todo.id)
      todo.order = index
      doc.todos.push(todo)
      index += 1
    }
  }
  const achIds = new Set()
  if (Array.isArray(raw.achievements)) {
    for (const item of raw.achievements) {
      const ach = normalizeAchievement(item, { now })
      if (ach === null) continue
      if (achIds.has(ach.id)) ach.id = newId()
      achIds.add(ach.id)
      doc.achievements.push(ach)
    }
  }
  return doc
}

/** Todos in display order: pinned first, then manual order, newest first on ties. */
export function sortedTodos(todos) {
  return [...todos].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    if (a.order !== b.order) return a.order - b.order
    return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0
  })
}

/** Achievements in display order: pinned first, newest achievement date first. */
export function sortedAchievements(achievements) {
  return [...achievements].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
    if (a.date !== b.date) return a.date < b.date ? 1 : -1
    return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0
  })
}

/** Milestone totals shown on the achievement wall. */
export const MILESTONES = Object.freeze([1, 3, 5, 10, 20, 50, 100, 200, 500])

/**
 * Compute every statistic the page, the sidebar and the model need.
 * @param {object} state
 * @param {Date} [now]
 * @returns {object}
 */
export function computeStats(state, now = new Date()) {
  const today = dateStr(now)
  const todos = state.todos
  const achievements = state.achievements

  let overdue = 0
  let dueToday = 0
  let pinned = 0
  let highPriority = 0
  for (const todo of todos) {
    if (todo.dueAt !== null && todo.dueAt < today) overdue += 1
    else if (todo.dueAt === today) dueToday += 1
    if (todo.pinned) pinned += 1
    if (todo.priority === 'high') highPriority += 1
  }

  const countByDate = new Map()
  const tagCounts = new Map()
  let fromTodo = 0
  let manual = 0
  let validDates = 0
  for (const ach of achievements) {
    if (ach.source === 'todo') fromTodo += 1
    else manual += 1
    if (isValidDateStr(ach.date) && ach.date <= today) {
      countByDate.set(ach.date, (countByDate.get(ach.date) ?? 0) + 1)
      validDates += 1
    }
    for (const tag of ach.tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
  }

  // Monday-first calendar week containing today.
  const todayDate = new Date(now)
  const weekdayIndex = (todayDate.getDay() + 6) % 7
  const monday = addDays(today, -weekdayIndex)
  const sunday = addDays(monday, 6)
  const monthPrefix = today.slice(0, 7)
  let doneToday = 0
  let doneThisWeek = 0
  let doneThisMonth = 0
  for (const [date, count] of countByDate) {
    if (date === today) doneToday += count
    if (date >= monday && date <= sunday) doneThisWeek += count
    if (date.startsWith(monthPrefix)) doneThisMonth += count
  }

  // Streak: consecutive days with an achievement, ending today (or yesterday
  // while today is still in progress, so a fresh morning does not read as broken).
  const has = (d) => (countByDate.get(d) ?? 0) > 0
  let streak = 0
  let cursor = has(today) ? today : addDays(today, -1)
  while (has(cursor)) {
    streak += 1
    cursor = addDays(cursor, -1)
  }

  // Longest streak across every recorded achievement date.
  let longestStreak = 0
  {
    const dates = [...countByDate.keys()].sort()
    let run = 0
    let prev = null
    for (const date of dates) {
      run = prev !== null && addDays(prev, 1) === date ? run + 1 : 1
      if (run > longestStreak) longestStreak = run
      prev = date
    }
  }

  const weekActivity = []
  for (let offset = -6; offset <= 0; offset += 1) {
    const date = addDays(today, offset)
    weekActivity.push({ date, count: countByDate.get(date) ?? 0 })
  }

  const topTags = [...tagCounts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, 6)

  const total = achievements.length
  const milestones = MILESTONES.map((target) => ({
    target,
    reached: total >= target,
    remaining: Math.max(0, target - total),
  }))
  const nextMilestone = milestones.find((m) => !m.reached) ?? null

  return {
    today,
    pending: todos.length,
    overdue,
    dueToday,
    pinned,
    highPriority,
    totalAchievements: total,
    fromTodo,
    manual,
    doneToday,
    doneThisWeek,
    doneThisMonth,
    streak,
    longestStreak,
    validDates,
    topTags,
    weekActivity,
    milestones,
    nextMilestone,
  }
}

/**
 * Recommend one pending todo. Overdue and due-today items lead; importance and
 * pinning add weight; a little randomness keeps repeat clicks interesting.
 * @param {object} state
 * @param {() => number} [rng]
 * @param {Date} [now]
 * @returns {{ todo: object, reason: string } | null}
 */
export function pickTodo(state, rng = Math.random, now = new Date()) {
  const todos = state.todos
  if (todos.length === 0) return null
  const today = dateStr(now)
  const weight = { high: 30, normal: 12, low: 0 }
  let best = null
  let bestScore = -Infinity
  for (const todo of todos) {
    let score = weight[todo.priority] ?? 12
    let reason = todo.priority === 'high' ? 'highPriority' : 'any'
    if (todo.pinned) {
      score += 18
      if (reason === 'any') reason = 'pinned'
    }
    if (todo.dueAt !== null) {
      const diff = dayDiff(todo.dueAt, today)
      if (diff < 0) {
        score += 120
        reason = 'overdue'
      } else if (diff === 0) {
        score += 70
        reason = 'dueToday'
      } else if (diff <= 2) {
        score += 25
        if (reason === 'any') reason = 'dueSoon'
      }
    }
    score += rng() * 20
    if (score > bestScore) {
      bestScore = score
      best = { todo, reason }
    }
  }
  return best
}

/** Basic shape assertions for the stored document (used by tests and load). */
export function assertDoc(doc) {
  if (doc === null || typeof doc !== 'object') throw new WallError('invalid_doc', '数据文件格式不正确')
  if (!Array.isArray(doc.todos) || !Array.isArray(doc.achievements)) {
    throw new WallError('invalid_doc', '数据文件缺少待办或成就列表')
  }
  return doc
}
