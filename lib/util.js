/**
 * Small shared helpers for the todo wall: limits, text sanitising, local dates
 * and a typed error. No third-party imports; the Host runs this file directly.
 *
 * @module dsh-todo-wall/util
 */
import { randomUUID, randomBytes } from 'node:crypto'

export const SCHEMA_VERSION = 1

/** Hard limits, mirrored by the client-side inputs. */
export const LIMITS = Object.freeze({
  title: 200,
  notes: 20000,
  tags: 8,
  tag: 24,
  subtasks: 50,
  subtask: 200,
  bodyBytes: 1024 * 1024,
  importBytes: 8 * 1024 * 1024,
})

export const PRIORITIES = Object.freeze(['low', 'normal', 'high'])
export const MEDALS = Object.freeze(['gold', 'silver', 'bronze', 'none'])

/** Expected, user-facing failure with a machine code and an HTTP status. */
export class WallError extends Error {
  /**
   * @param {string} code - stable machine code shown to the UI.
   * @param {string} message - human explanation.
   * @param {number} [status] - HTTP status for the route layer.
   */
  constructor(code, message, status = 400) {
    super(message)
    this.name = 'WallError'
    this.code = code
    this.status = status
  }
}

/** A fresh record identifier. */
export function newId() {
  return randomUUID()
}

/**
 * A short, readable identifier with a type prefix (`t-…` for todos, `a-…` for
 * achievements). Used in the UI, the Agent tools and deep links so ids stay
 * easy to read out and copy.
 * @param {string} prefix
 * @param {Iterable<string>} [taken] - existing ids to avoid colliding with.
 * @returns {string}
 */
export function newShortId(prefix, taken) {
  const used = taken instanceof Set ? taken : new Set(taken ?? [])
  for (let i = 0; i < 64; i += 1) {
    let suffix = ''
    for (const byte of randomBytes(4)) suffix += byte.toString(36).padStart(2, '0')
    const id = `${prefix}-${suffix.slice(0, 7)}`
    if (!used.has(id)) return id
  }
  return `${prefix}-${randomUUID()}`
}

/** Current time as an ISO-8601 string. */
export function nowIso(now = new Date()) {
  return new Date(now).toISOString()
}

const pad2 = (n) => String(n).padStart(2, '0')

/** Local calendar date of an instant, as YYYY-MM-DD. */
export function dateStr(now = new Date()) {
  const d = new Date(now)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/**
 * Does a value look like a real calendar date in YYYY-MM-DD form?
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidDateStr(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  if (y < 1970 || y > 9999) return false
  const dt = new Date(y, m - 1, d)
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
}

/** A local-midnight Date for a YYYY-MM-DD string (or today when absent). */
export function localDateOf(value) {
  if (!isValidDateStr(value)) return null
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/**
 * Add calendar days to a YYYY-MM-DD string, staying on local midnight.
 * @param {string} value
 * @param {number} days
 * @returns {string}
 */
export function addDays(value, days) {
  const dt = localDateOf(value) ?? localDateOf(dateStr()) ?? new Date()
  dt.setDate(dt.getDate() + days)
  return dateStr(dt)
}

/**
 * Whole days from `from` to `to` (positive when `to` is later).
 * @param {string} to
 * @param {string} from
 * @returns {number}
 */
export function dayDiff(to, from) {
  const a = localDateOf(to)
  const b = localDateOf(from)
  if (a === null || b === null) return 0
  return Math.round((a.getTime() - b.getTime()) / 86400000)
}

/**
 * Clean free text: drop control characters (keeping newlines and tabs), trim,
 * cap length. Anything that is not a string becomes ''.
 * @param {unknown} value
 * @param {number} max
 * @returns {string}
 */
export function cleanText(value, max) {
  if (typeof value !== 'string') return ''
  let out = ''
  for (const ch of value) {
    const code = ch.codePointAt(0)
    if (ch === '\n' || ch === '\t') {
      out += ch
    } else if (code < 0x20 || code === 0x7f || (code >= 0x80 && code <= 0x9f)) {
      // ignore control characters
    } else {
      out += ch
    }
  }
  if (out.length > max) out = out.slice(0, max)
  return out.trim()
}

/** One-line clean text: newlines collapse into spaces. */
export function cleanLine(value, max) {
  return cleanText(value, max).replace(/\s*\n+\s*/g, ' ').replace(/[ \t]+/g, ' ').trim()
}

/**
 * Normalise a tag list: trim, drop a leading '#', de-duplicate, bound count.
 * @param {unknown} value - array or comma-separated string.
 * @returns {string[]}
 */
export function cleanTags(value) {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[,，;；\n]/)
      : []
  const seen = new Set()
  const out = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const tag = cleanLine(item, LIMITS.tag * 2).replace(/^#+/, '').trim().slice(0, LIMITS.tag)
    if (tag === '') continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(tag)
    if (out.length >= LIMITS.tags) break
  }
  return out
}

/** Normalise a priority to one of low/normal/high. */
export function cleanPriority(value) {
  return PRIORITIES.includes(value) ? value : 'normal'
}

/** Normalise a medal to one of gold/silver/bronze/none. */
export function cleanMedal(value) {
  return MEDALS.includes(value) ? value : 'gold'
}

/**
 * Normalise a subtask list. Accepts plain strings or {text, done} objects.
 * Existing ids are preserved; missing ids are assigned.
 * @param {unknown} value
 * @returns {{ id: string, text: string, done: boolean }[]}
 */
export function cleanSubtasks(value) {
  if (!Array.isArray(value)) return []
  const out = []
  const seen = new Set()
  for (const item of value) {
    if (out.length >= LIMITS.subtasks) break
    let text = ''
    let done = false
    let id = ''
    if (typeof item === 'string') {
      text = item
    } else if (item !== null && typeof item === 'object') {
      text = item.text
      done = item.done === true
      if (typeof item.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(item.id)) id = item.id
    }
    const clean = cleanLine(text, LIMITS.subtask)
    if (clean === '') continue
    if (id === '' || seen.has(id)) id = newId()
    seen.add(id)
    out.push({ id, text: clean, done })
  }
  return out
}

/**
 * Normalise a due date: absent/empty means no deadline; anything unparseable
 * is rejected rather than silently dropped.
 * @param {unknown} value
 * @returns {string | null}
 */
export function cleanDueDate(value) {
  if (value === null || value === undefined || value === '') return null
  if (!isValidDateStr(value)) {
    throw new WallError('invalid_due_date', '截止日期格式应为 YYYY-MM-DD')
  }
  return value
}

/** A short single-line preview of free text for summaries. */
export function preview(text, max = 60) {
  const line = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (line.length <= max) return line
  return `${line.slice(0, max - 1)}…`
}

/** Clamp a numeric order into a safe integer. */
export function safeOrder(value, fallback = 0) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.trunc(n) : fallback
}
