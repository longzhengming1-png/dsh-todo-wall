/**
 * Durable state for the wall. One human-readable JSON file, atomic writes,
 * one serialized mutation queue shared by the browser routes and the Agent
 * tools. Each mutation works on a private draft and only commits after the
 * write succeeds, so a rejected action never leaves half-applied state.
 *
 * @module dsh-todo-wall/store
 */
import { copyFile, mkdir, open, readFile, readdir, rename, stat, unlink } from 'node:fs/promises'
import path from 'node:path'
import { homedir } from 'node:os'
import {
  LIMITS, WallError, newId, newShortId, nowIso, dateStr, isValidDateStr, cleanText, cleanLine,
  cleanTags, cleanPriority, cleanMedal, cleanSubtasks, cleanDueDate,
} from './util.js'
import {
  emptyDoc, normalizeDoc, computeStats, sortedTodos, sortedAchievements, pickTodo,
} from './model.js'

/**
 * DSH home directory: `$DSH_HOME`, else `~/.dsh`.
 * @param {Record<string, string | undefined>} [env]
 * @returns {string}
 */
export function resolveHomeDir(env = process.env) {
  const configured = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  return configured === '' ? path.join(homedir(), '.dsh') : configured
}

/**
 * Where the wall data lives: an explicit `dataFile` wins, else
 * `$DSH_HOME/todo-wall/data.json`.
 * @param {{ dataFile?: string }} [config]
 * @param {Record<string, string | undefined>} [env]
 * @returns {string}
 */
export function resolveDataFile(config = {}, env = process.env) {
  const configured = typeof config.dataFile === 'string' ? config.dataFile.trim() : ''
  if (configured !== '') return path.resolve(configured)
  return path.join(resolveHomeDir(env), 'todo-wall', 'data.json')
}

const BACKUP_KEEP = 14

/** Find one item by id or throw a 404 WallError. */
function findItem(list, id, message) {
  const index = list.findIndex((item) => item.id === id)
  if (index < 0) throw new WallError('not_found', message, 404)
  return index
}

/** Smallest `order` in the list minus one, so new items land on top. */
function nextOrder(list) {
  let min = 0
  for (const item of list) {
    if (typeof item.order === 'number' && item.order < min) min = item.order
  }
  return min - 1
}

/** Fresh short todo id, avoiding live todos and archived todo links. */
function nextTodoId(state) {
  const used = new Set(state.todos.map((t) => t.id))
  for (const ach of state.achievements) {
    if (typeof ach.todoId === 'string') used.add(ach.todoId)
  }
  return newShortId('t', used)
}

/** Fresh short achievement id. */
function nextAchId(state) {
  return newShortId('a', new Set(state.achievements.map((a) => a.id)))
}

/**
 * Apply one action to a private draft. Throws WallError on invalid input.
 * @param {object} state - cloned document, mutated in place.
 * @param {string} action
 * @param {Record<string, any>} payload
 * @param {Date} now
 * @returns {object | null} action-specific result.
 */
export function applyAction(state, action, payload, now) {
  const p = payload !== null && typeof payload === 'object' ? payload : {}
  const iso = nowIso(now)
  const today = dateStr(now)

  switch (action) {
    case 'addTodo': {
      const title = cleanLine(p.title, LIMITS.title)
      if (title === '') throw new WallError('title_required', '请先写一下要做的事')
      const todo = {
        id: nextTodoId(state),
        title,
        notes: cleanText(p.notes, LIMITS.notes),
        priority: cleanPriority(p.priority),
        tags: cleanTags(p.tags),
        dueAt: cleanDueDate(p.dueAt),
        pinned: p.pinned === true,
        subtasks: cleanSubtasks(p.subtasks),
        createdAt: iso,
        updatedAt: iso,
        order: nextOrder(state.todos),
      }
      state.todos.push(todo)
      return { todo }
    }

    case 'updateTodo': {
      const index = findItem(state.todos, p.id, '这条待办已经不在了，可能刚被删除')
      const current = state.todos[index]
      const patch = p.patch !== null && typeof p.patch === 'object' ? p.patch : {}
      const next = { ...current }
      if (Object.prototype.hasOwnProperty.call(patch, 'title')) {
        const title = cleanLine(patch.title, LIMITS.title)
        if (title === '') throw new WallError('title_required', '标题不能为空')
        next.title = title
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'notes')) next.notes = cleanText(patch.notes, LIMITS.notes)
      if (Object.prototype.hasOwnProperty.call(patch, 'priority')) next.priority = cleanPriority(patch.priority)
      if (Object.prototype.hasOwnProperty.call(patch, 'tags')) next.tags = cleanTags(patch.tags)
      if (Object.prototype.hasOwnProperty.call(patch, 'dueAt')) next.dueAt = cleanDueDate(patch.dueAt)
      if (Object.prototype.hasOwnProperty.call(patch, 'pinned')) next.pinned = patch.pinned === true
      if (Object.prototype.hasOwnProperty.call(patch, 'subtasks')) next.subtasks = cleanSubtasks(patch.subtasks)
      next.updatedAt = iso
      state.todos[index] = next
      return { todo: next }
    }

    case 'deleteTodo': {
      const index = findItem(state.todos, p.id, '这条待办已经不在了')
      const [removed] = state.todos.splice(index, 1)
      return { id: removed.id }
    }

    case 'toggleSubtask': {
      const index = findItem(state.todos, p.todoId, '这条待办已经不在了，可能刚被删除')
      const current = state.todos[index]
      const subIndex = current.subtasks.findIndex((sub) => sub.id === p.subId)
      if (subIndex < 0) throw new WallError('not_found', '这个子任务已经不在了，可能刚被删除', 404)
      // Flip against the authoritative state, so two rapid toggles on different
      // subtasks of the same todo can never overwrite each other.
      const subtasks = current.subtasks.map((sub, i) => (i === subIndex ? { ...sub, done: !sub.done } : sub))
      const next = { ...current, subtasks, updatedAt: iso }
      state.todos[index] = next
      return { todo: next }
    }

    case 'completeTodo': {
      const index = findItem(state.todos, p.id, '这条待办已经不在了，可能刚被删除')
      const [todo] = state.todos.splice(index, 1)
      // Importance maps onto the medal the achievement is hung with.
      const medal = todo.priority === 'high' ? 'gold' : todo.priority === 'low' ? 'bronze' : 'silver'
      const achievement = {
        id: nextAchId(state),
        title: todo.title,
        notes: todo.notes,
        date: today,
        medal,
        tags: [...todo.tags],
        pinned: false,
        source: 'todo',
        todoId: todo.id,
        todoCreatedAt: todo.createdAt,
        priority: todo.priority,
        dueAt: todo.dueAt,
        subtasks: todo.subtasks.map((s) => ({ ...s })),
        createdAt: iso,
        updatedAt: iso,
      }
      state.achievements.push(achievement)
      return { achievement }
    }

    case 'restoreAchievement': {
      const index = findItem(state.achievements, p.id, '这项成就已经不在了')
      const ach = state.achievements[index]
      if (ach.source !== 'todo' || !ach.todoId) {
        throw new WallError('not_from_todo', '只有从待办完成的成就才能移回待办')
      }
      state.achievements.splice(index, 1)
      const idTaken = state.todos.some((t) => t.id === ach.todoId)
      const todo = {
        id: idTaken ? nextTodoId(state) : ach.todoId,
        title: ach.title,
        notes: ach.notes,
        priority: ach.priority ?? 'normal',
        tags: [...ach.tags],
        dueAt: ach.dueAt ?? null,
        pinned: false,
        subtasks: ach.subtasks.map((s) => ({ ...s })),
        createdAt: ach.todoCreatedAt ?? ach.createdAt,
        updatedAt: iso,
        order: nextOrder(state.todos),
      }
      state.todos.push(todo)
      return { todo }
    }

    case 'addAchievement': {
      const title = cleanLine(p.title, LIMITS.title)
      if (title === '') throw new WallError('title_required', '请先写一下你做到了什么')
      let date = today
      if (p.date !== undefined && p.date !== null && p.date !== '') {
        if (!isValidDateStr(p.date)) throw new WallError('invalid_date', '成就日期格式应为 YYYY-MM-DD')
        date = p.date
      }
      const achievement = {
        id: nextAchId(state),
        title,
        notes: cleanText(p.notes, LIMITS.notes),
        date,
        medal: cleanMedal(p.medal ?? 'gold'),
        tags: cleanTags(p.tags),
        pinned: p.pinned === true,
        source: 'manual',
        todoId: null,
        todoCreatedAt: null,
        priority: null,
        dueAt: null,
        subtasks: [],
        createdAt: iso,
        updatedAt: iso,
      }
      state.achievements.push(achievement)
      return { achievement }
    }

    case 'updateAchievement': {
      const index = findItem(state.achievements, p.id, '这项成就已经不在了')
      const current = state.achievements[index]
      const patch = p.patch !== null && typeof p.patch === 'object' ? p.patch : {}
      const next = { ...current }
      if (Object.prototype.hasOwnProperty.call(patch, 'title')) {
        const title = cleanLine(patch.title, LIMITS.title)
        if (title === '') throw new WallError('title_required', '标题不能为空')
        next.title = title
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'notes')) next.notes = cleanText(patch.notes, LIMITS.notes)
      if (Object.prototype.hasOwnProperty.call(patch, 'date')) {
        if (!isValidDateStr(patch.date)) throw new WallError('invalid_date', '成就日期格式应为 YYYY-MM-DD')
        next.date = patch.date
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'medal')) next.medal = cleanMedal(patch.medal)
      if (Object.prototype.hasOwnProperty.call(patch, 'tags')) next.tags = cleanTags(patch.tags)
      if (Object.prototype.hasOwnProperty.call(patch, 'pinned')) next.pinned = patch.pinned === true
      next.updatedAt = iso
      state.achievements[index] = next
      return { achievement: next }
    }

    case 'deleteAchievement': {
      const index = findItem(state.achievements, p.id, '这项成就已经不在了')
      const [removed] = state.achievements.splice(index, 1)
      return { id: removed.id }
    }

    case 'reorderTodos': {
      const ids = Array.isArray(p.ids) ? p.ids.filter((id) => typeof id === 'string') : []
      if (ids.length === 0) throw new WallError('invalid_order', '排序列表为空')
      const byId = new Map(state.todos.map((t) => [t.id, t]))
      const seen = new Set()
      let order = 0
      for (const id of ids) {
        if (seen.has(id)) continue
        const todo = byId.get(id)
        if (!todo) continue
        seen.add(id)
        todo.order = order
        order += 1
      }
      for (const todo of state.todos) {
        if (seen.has(todo.id)) continue
        todo.order = order
        order += 1
      }
      return { count: order }
    }

    case 'importData': {
      const mode = p.mode === 'replace' ? 'replace' : 'merge'
      let raw = p.data
      if (raw !== null && typeof raw === 'object' && !Array.isArray(raw) && raw.data !== null && typeof raw.data === 'object' && !Array.isArray(raw.data)) {
        raw = raw.data
      }
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new WallError('invalid_import', '导入内容不是有效的待办墙数据')
      }
      if (!Array.isArray(raw.todos) && !Array.isArray(raw.achievements)) {
        throw new WallError('invalid_import', '导入内容里没有找到待办或成就')
      }
      const incoming = normalizeDoc(raw, now)
      if (mode === 'replace') {
        state.todos = incoming.todos.map((todo, index) => ({ ...todo, order: index }))
        state.achievements = incoming.achievements
        return {
          mode,
          imported: { todos: state.todos.length, achievements: state.achievements.length },
          skipped: 0,
        }
      }
      const haveTodos = new Set(state.todos.map((t) => t.id))
      const haveAch = new Set(state.achievements.map((a) => a.id))
      let addedTodos = 0
      let addedAch = 0
      let skipped = 0
      for (const todo of incoming.todos) {
        if (haveTodos.has(todo.id)) {
          skipped += 1
          continue
        }
        haveTodos.add(todo.id)
        state.todos.push({ ...todo, order: nextOrder(state.todos) })
        addedTodos += 1
      }
      for (const ach of incoming.achievements) {
        if (haveAch.has(ach.id)) {
          skipped += 1
          continue
        }
        haveAch.add(ach.id)
        state.achievements.push(ach)
        addedAch += 1
      }
      return { mode, imported: { todos: addedTodos, achievements: addedAch }, skipped }
    }

    default:
      throw new WallError('unknown_action', `没有这个操作：${String(action)}`, 400)
  }
}

/**
 * One wall store bound to one data file.
 */
export class WallStore {
  /**
   * @param {object} options
   * @param {string} options.file - absolute path of the JSON data file.
   * @param {{ info?: Function, warn?: Function, error?: Function }} [options.logger]
   * @param {() => Date} [options.now]
   */
  constructor({ file, logger, now = () => new Date() }) {
    this.file = file
    this.dir = path.dirname(file)
    this.backupDir = path.join(this.dir, 'backups')
    this.logger = logger
    this.now = now
    this.state = emptyDoc(now())
    this._loaded = false
    this._initPromise = null
    this._queue = Promise.resolve()
    this._lastBackupDay = null
    this._loadNotice = null
  }

  /** Load once; safe to call from every entry point. */
  ready() {
    if (this._initPromise === null) this._initPromise = this._init()
    return this._initPromise
  }

  async _init() {
    await mkdir(this.dir, { recursive: true })
    let text = null
    try {
      text = await readFile(this.file, 'utf8')
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        this.logger?.warn?.(`todo-wall: 读取数据文件失败：${error?.message ?? error}`)
        this._loadNotice = '数据文件暂时无法读取，本次从空墙开始；原文件未被改动。'
      }
    }
    if (text !== null) {
      try {
        const raw = JSON.parse(text)
        const doc = normalizeDoc(raw, this.now())
        this.state = doc
      } catch (error) {
        this.logger?.warn?.(`todo-wall: 数据文件不是有效 JSON，已另存损坏副本并从空墙开始：${error?.message ?? error}`)
        try {
          const stamp = new Date().toISOString().replace(/[:.]/g, '-')
          await copyFile(this.file, path.join(this.dir, `data.corrupt-${stamp}.json`))
        } catch { /* keep the original untouched even if the copy fails */ }
        this._loadNotice = '原数据文件无法解析，已保留损坏副本，本次从空墙开始。'
        this.state = emptyDoc(this.now())
      }
    }
    this._loaded = true
    return this
  }

  /** Run tasks one at a time so read-modify-write never interleaves. */
  _enqueue(task) {
    const run = this._queue.then(task, task)
    this._queue = run.then(() => undefined, () => undefined)
    return run
  }

  /** Public, display-ready snapshot (includes computed statistics). */
  getSnapshot() {
    const now = this.now()
    const stats = computeStats(this.state, now)
    return {
      version: this.state.version,
      revision: this.state.revision,
      createdAt: this.state.createdAt,
      updatedAt: this.state.updatedAt,
      todos: sortedTodos(this.state.todos),
      achievements: sortedAchievements(this.state.achievements),
      stats,
      dataFile: this.file,
      notice: this._loadNotice,
    }
  }

  /** One recommendation from the current pending list. */
  pick() {
    return pickTodo(this.state, Math.random, this.now())
  }

  /**
   * Apply one browser action and return its outcome with the fresh snapshot.
   * @param {string} action
   * @param {Record<string, any>} payload
   */
  mutate(action, payload = {}) {
    return this._enqueue(async () => {
      await this.ready()
      const now = this.now()
      const draft = structuredClone(this.state)
      const result = applyAction(draft, action, payload, now)
      draft.revision = (draft.revision ?? 0) + 1
      draft.updatedAt = nowIso(now)
      await this._persist(draft)
      this.state = draft
      return { result: result ?? null, snapshot: this.getSnapshot() }
    })
  }

  /** Keep one daily copy of the file before the first write of the day. */
  async _dailyBackup() {
    const day = dateStr(this.now())
    if (this._lastBackupDay === day) return
    this._lastBackupDay = day
    try {
      const info = await stat(this.file)
      if (!info.isFile()) return
      await mkdir(this.backupDir, { recursive: true })
      await copyFile(this.file, path.join(this.backupDir, `data-${day}.json`))
      const names = (await readdir(this.backupDir)).filter((n) => /^data-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort()
      while (names.length > BACKUP_KEEP) {
        const oldest = names.shift()
        try { await unlink(path.join(this.backupDir, oldest)) } catch { /* best effort */ }
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') this.logger?.warn?.(`todo-wall: 每日备份失败（不影响保存）：${error?.message ?? error}`)
    }
  }

  /** Atomic write: temp file → fsync → rename over the target. */
  async _persist(draft) {
    await mkdir(this.dir, { recursive: true })
    await this._dailyBackup()
    const text = `${JSON.stringify(draft, null, 2)}\n`
    const tmp = `${this.file}.tmp-${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    let handle = null
    try {
      handle = await open(tmp, 'w')
      await handle.writeFile(text, 'utf8')
      await handle.sync()
      await handle.close()
      handle = null
      await rename(tmp, this.file)
    } catch (error) {
      if (handle !== null) {
        try { await handle.close() } catch { /* ignore */ }
      }
      try { await unlink(tmp) } catch { /* ignore */ }
      this.logger?.warn?.(`todo-wall: 保存数据失败：${error?.message ?? error}`)
      throw new WallError('write_failed', `保存失败：${error?.message ?? error}`, 500)
    }
  }
}
