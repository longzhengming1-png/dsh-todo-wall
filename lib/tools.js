/**
 * Agent-facing tool for the wall. One tool, `todo_wall`, whose `action`
 * parameter covers both walls. Every action goes through the same WallStore
 * mutations the browser uses, so Agent and UI can never disagree about state.
 *
 * Raw JSON Schema definitions (no `@deepseek-ai/*` imports) keep the bundle
 * dependency-free across DSH releases.
 *
 * @module dsh-todo-wall/tools
 */
import { WallError, preview, dayDiff, dateStr } from './util.js'

const toText = (value) => [{ type: 'text', text: String(value) }]

const ACTION_LABELS = {
  list: '查看待办墙和/或成就墙',
  add: '添加一条待办（title 必填；可带 notes、priority、tags、dueAt、subtasks）',
  update: '修改一条待办（需要 id，以及至少一个可改字段：title/notes/priority/tags/dueAt/subtasks/pinned）',
  complete: '把一条待办标记为完成，它会自动挂上成就墙（需要 id）',
  remove: '删除一条待办（需要 id）',
  restore: '把“由待办完成”的成就移回待办墙（需要成就 id）',
  add_achievement: '手动记录一项成就（title 必填；可带 notes、date、medal、tags、pinned）',
  update_achievement: '修改一项成就（需要 id，以及至少一个可改字段：title/notes/date/medal/tags/pinned）',
  remove_achievement: '删除一项成就（需要 id）',
  pick: '从待办墙推荐一件现在最值得先做的事',
  stats: '查看待办与成就的统计（数量、连续天数、本月完成、里程碑、常用标签等）',
}

const SUBTASK_INPUT = {
  type: 'array',
  description: '子任务清单（可选）。每项可以是一句话，或 { text, done }。已有的子任务请带上 done 表示是否勾掉。',
  items: {
    oneOf: [
      { type: 'string' },
      {
        type: 'object',
        properties: {
          text: { type: 'string', description: '子任务的一句话' },
          done: { type: 'boolean', description: '是否已完成' },
        },
        required: ['text'],
        additionalProperties: false,
      },
    ],
  },
}

/** One todo as the model sees it. */
function presentTodo(todo, today = dateStr()) {
  const meta = []
  if (todo.priority === 'high') meta.push('重要')
  else if (todo.priority === 'low') meta.push('不急')
  if (todo.dueAt) {
    const diff = dayDiff(todo.dueAt, today)
    const rel = diff < 0 ? `已逾期 ${-diff} 天` : diff === 0 ? '今天到期' : diff === 1 ? '明天到期' : `还有 ${diff} 天`
    meta.push(`截止 ${todo.dueAt}（${rel}）`)
  }
  if (todo.pinned) meta.push('置顶')
  if (todo.tags.length > 0) meta.push(todo.tags.map((t) => `#${t}`).join(' '))
  if (todo.subtasks.length > 0) {
    const done = todo.subtasks.filter((s) => s.done).length
    meta.push(`子任务 ${done}/${todo.subtasks.length}`)
  }
  const children = todo.subtasks.map((s) => `    ${s.done ? '[x]' : '[ ]'} ${s.text}`)
  const notes = todo.notes ? [`    说明：${preview(todo.notes, 160)}`] : []
  return [`- [${todo.id}] ${todo.title}${meta.length > 0 ? ` · ${meta.join(' · ')}` : ''}`, ...notes, ...children].join('\n')
}

/** One achievement as the model sees it. */
function presentAchievement(ach) {
  const meta = [`成就日期 ${ach.date}`]
  meta.push(ach.source === 'todo' ? '由待办完成' : '手动记录')
  if (ach.medal !== 'none') meta.push({ gold: '金牌', silver: '银牌', bronze: '铜牌' }[ach.medal] ?? ach.medal)
  if (ach.pinned) meta.push('置顶')
  if (ach.tags.length > 0) meta.push(ach.tags.map((t) => `#${t}`).join(' '))
  const notes = ach.notes ? [`    说明：${preview(ach.notes, 160)}`] : []
  return [`- [${ach.id}] ${ach.title} · ${meta.join(' · ')}`, ...notes].join('\n')
}

function matchQuery(item, query) {
  if (!query) return true
  const q = query.trim().toLowerCase()
  if (q === '') return true
  const hay = [item.title, item.notes, ...(item.tags ?? [])].join('\n').toLowerCase()
  return hay.includes(q)
}

const REASON_TEXT = {
  overdue: '已经逾期了，先把它处理掉',
  dueToday: '今天到期，适合今天解决',
  dueSoon: '这两天就到期了',
  highPriority: '你把它标成了重要',
  pinned: '你把它置顶了',
  any: '从待办里挑了一件',
}

/**
 * Build the `todo_wall` tool definition.
 * @param {import('./store.js').WallStore} store
 * @returns {object[]}
 */
export function createTools(store) {
  const parameters = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: Object.keys(ACTION_LABELS),
        description: Object.entries(ACTION_LABELS).map(([name, text]) => `${name}: ${text}`).join('；'),
      },
      id: { type: 'string', description: '目标条目的 id（如 t-k3f9a2 / a-9x2k1p）。update/complete/remove/restore/update_achievement/remove_achievement 需要；不确定时先 list。' },
      title: { type: 'string', description: '标题，一句话说清是什么事 / 做到了什么。' },
      notes: { type: 'string', description: '详细说明：背景、验收标准、心得、下一步等，可多行。' },
      priority: { type: 'string', enum: ['low', 'normal', 'high'], description: '待办重要程度：low 不急 / normal 普通（缺省）/ high 重要（完成后挂金牌）。' },
      tags: { type: 'array', items: { type: 'string' }, description: '标签，最多 8 个，每个不超过 24 字。' },
      dueAt: { type: 'string', description: '待办截止日期，YYYY-MM-DD；传空字符串表示清除截止日期。' },
      date: { type: 'string', description: '成就日期，YYYY-MM-DD；缺省为今天。' },
      medal: { type: 'string', enum: ['gold', 'silver', 'bronze', 'none'], description: '成就徽章：gold 金牌（缺省）/ silver 银牌 / bronze 铜牌 / none 不挂徽章。' },
      pinned: { type: 'boolean', description: '是否置顶。' },
      subtasks: SUBTASK_INPUT,
      status: { type: 'string', enum: ['pending', 'all', 'achievements'], description: 'list 的范围：pending 只列待办（缺省）/ achievements 只列成就 / all 两者都列。' },
      query: { type: 'string', description: 'list 的搜索词：在标题、说明、标签里模糊匹配。' },
      limit: { type: 'integer', description: 'list 最多返回多少条，缺省 30，最多 100。' },
    },
    required: ['action'],
    additionalProperties: false,
  }

  const definition = {
    name: 'todo_wall',
    description:
      '读写用户的私人「待办墙 / 成就墙」（dsh-todo-wall 插件；用户可在 DSH 左侧边栏的「待办墙」入口看到它）。'
      + '待办墙 = 用户想做的事，每条可以带详细说明、优先级、截止日期、标签和子任务；成就墙 = 用户已经做到的事——待办点完成后会自动挂上成就墙，也可以手动记录。'
      + '适用场景：用户问“现在该干嘛 / 不知道做什么 / 帮我挑一件”时，用 action="pick" 或 action="list" 看看墙上有什么；'
      + '用户提到要做某件事、想记住某件事时用 action="add"；用户说自己完成了某件事时先 list 找到对应待办再 action="complete"（找不到就 action="add_achievement" 记一笔）。'
      + '完成、修改、删除、移回已有条目之前必须得到用户的明确同意；只读的 list/pick/stats 不需要。'
      + '回复用户时用自然语言转述，不要把内部 id 直接丢给用户（除非用户要）。',
    parameters,
    timeoutMs: 8000,
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          summary: { type: 'string' },
          items: { type: 'array' },
          stats: { type: 'object' },
          pick: { type: 'object' },
        },
        required: ['ok', 'summary'],
        additionalProperties: true,
      },
      render: (_args, value) => toText(value?.summary ?? '（没有结果）'),
    },
    async execute(args) {
      const action = args?.action
      try {
        switch (action) {
          case 'list': {
            await store.ready()
            const snapshot = store.getSnapshot()
            const status = args.status === 'achievements' || args.status === 'all' ? args.status : 'pending'
            const query = typeof args.query === 'string' ? args.query : ''
            const limit = Number.isInteger(args.limit) && args.limit > 0 ? Math.min(args.limit, 100) : 30
            const today = snapshot.stats.today
            const lines = []
            const items = []
            let total = 0
            let shown = 0
            const pending = store.state.todos.length === 0 ? [] : [...snapshot.todos]
            const achievements = [...snapshot.achievements]
            if (status === 'pending' || status === 'all') {
              const filtered = pending.filter((t) => matchQuery(t, query))
              total += filtered.length
              if (filtered.length > 0) {
                lines.push(`【待办墙】${filtered.length} 件（今天 ${today}）`)
                for (const todo of filtered) {
                  if (shown >= limit) break
                  lines.push(presentTodo(todo, today))
                  items.push({ kind: 'todo', id: todo.id, title: todo.title, notes: preview(todo.notes, 200), priority: todo.priority, tags: todo.tags, dueAt: todo.dueAt, pinned: todo.pinned, subtasks: todo.subtasks, createdAt: todo.createdAt })
                  shown += 1
                }
              }
            }
            if (status === 'achievements' || status === 'all') {
              const filtered = achievements.filter((a) => matchQuery(a, query))
              total += filtered.length
              if (filtered.length > 0) {
                if (lines.length > 0) lines.push('')
                lines.push(`【成就墙】${filtered.length} 项`)
                for (const ach of filtered) {
                  if (shown >= limit) break
                  lines.push(presentAchievement(ach))
                  items.push({ kind: 'achievement', id: ach.id, title: ach.title, notes: preview(ach.notes, 200), date: ach.date, medal: ach.medal, source: ach.source, tags: ach.tags, pinned: ach.pinned })
                  shown += 1
                }
              }
            }
            if (total === 0) {
              const what = status === 'achievements' ? '成就墙' : status === 'pending' ? '待办墙' : '两堵墙'
              lines.push(query ? `${what}里没有找到和「${query}」相关的内容。` : `${what}目前是空的。`)
            } else if (shown < total) {
              lines.push(`…还有 ${total - shown} 条没有显示（可用 query 缩小范围或调大 limit）。`)
            }
            const s = snapshot.stats
            const tail = `\n统计：待办 ${s.pending} 件（逾期 ${s.overdue}、今天到期 ${s.dueToday}、置顶 ${s.pinned}）｜成就 ${s.totalAchievements} 项（今日完成 ${s.doneToday}、本周 ${s.doneThisWeek}、本月 ${s.doneThisMonth}）｜连续 ${s.streak} 天`
            return { ok: true, summary: `${lines.join('\n')}\n${tail}`, items, stats: s }
          }

          case 'pick': {
            await store.ready()
            const picked = store.pick()
            const s = store.getSnapshot().stats
            if (picked === null) {
              return { ok: true, summary: `待办墙是空的，没有可以推荐的事。如果用户想开始做点什么，可以先用 add 记下一件很小的事；或者问问用户最近有什么一直想做却没开始的事。`, stats: s }
            }
            const reason = REASON_TEXT[picked.reason] ?? REASON_TEXT.any
            return {
              ok: true,
              summary: `推荐先做这一件（${reason}）：\n${presentTodo(picked.todo, s.today)}\n\n待办墙里还有 ${s.pending} 件。可以把这一件告诉用户，问要不要现在开始；如果用户说做完了，再调用 complete。`,
              pick: { id: picked.todo.id, title: picked.todo.title, reason: picked.reason },
              stats: s,
            }
          }

          case 'stats': {
            await store.ready()
            const snapshot = store.getSnapshot()
            const s = snapshot.stats
            const lines = [
              `今天 ${s.today}`,
              `待办墙：${s.pending} 件待办（逾期 ${s.overdue}，今天到期 ${s.dueToday}，置顶 ${s.pinned}，重要 ${s.highPriority}）`,
              `成就墙：${s.totalAchievements} 项成就（由待办完成 ${s.fromTodo}，手动记录 ${s.manual}）`,
              `完成节奏：今日 ${s.doneToday} 项，本周 ${s.doneThisWeek} 项，本月 ${s.doneThisMonth} 项`,
              `连续天数：当前 ${s.streak} 天，最长 ${s.longestStreak} 天`,
            ]
            if (s.nextMilestone) lines.push(`下一里程碑：累计 ${s.nextMilestone.target} 项成就（还差 ${s.nextMilestone.remaining} 项）`)
            else lines.push('里程碑：所有徽章都已点亮')
            if (s.topTags.length > 0) lines.push(`常用标签：${s.topTags.map((x) => `#${x.tag}×${x.count}`).join(' ')}`)
            return { ok: true, summary: lines.join('\n'), stats: s }
          }

          case 'add': {
            const { result } = await store.mutate('addTodo', {
              title: args.title, notes: args.notes, priority: args.priority, tags: args.tags,
              dueAt: args.dueAt, pinned: args.pinned, subtasks: args.subtasks,
            })
            const todo = result.todo
            return { ok: true, summary: `已加入待办墙：\n${presentTodo(todo)}`, items: [{ kind: 'todo', id: todo.id, title: todo.title }] }
          }

          case 'update': {
            const patch = {}
            for (const key of ['title', 'notes', 'priority', 'tags', 'dueAt', 'pinned', 'subtasks']) {
              if (Object.prototype.hasOwnProperty.call(args, key)) patch[key] = args[key]
            }
            if (Object.keys(patch).length === 0) {
              return { ok: false, summary: '没有改任何东西：update 需要 id 和至少一个要改的字段（title/notes/priority/tags/dueAt/pinned/subtasks）。' }
            }
            const { result } = await store.mutate('updateTodo', { id: args.id, patch })
            const todo = result.todo
            return { ok: true, summary: `已更新待办：\n${presentTodo(todo)}`, items: [{ kind: 'todo', id: todo.id, title: todo.title }] }
          }

          case 'complete': {
            const { result } = await store.mutate('completeTodo', { id: args.id })
            const ach = result.achievement
            return { ok: true, summary: `已把待办标记为完成，并挂上成就墙：\n${presentAchievement(ach)}\n\n如果用户想补充心得，可以用 update_achievement 修改它的 notes。`, items: [{ kind: 'achievement', id: ach.id, title: ach.title }] }
          }

          case 'remove': {
            await store.mutate('deleteTodo', { id: args.id })
            return { ok: true, summary: `已从待办墙删除条目 ${args.id}。` }
          }

          case 'restore': {
            const { result } = await store.mutate('restoreAchievement', { id: args.id })
            const todo = result.todo
            return { ok: true, summary: `已把这项成就移回待办墙：\n${presentTodo(todo)}`, items: [{ kind: 'todo', id: todo.id, title: todo.title }] }
          }

          case 'add_achievement': {
            const { result } = await store.mutate('addAchievement', {
              title: args.title, notes: args.notes, date: args.date, medal: args.medal, tags: args.tags, pinned: args.pinned,
            })
            const ach = result.achievement
            return { ok: true, summary: `已记录到成就墙：\n${presentAchievement(ach)}`, items: [{ kind: 'achievement', id: ach.id, title: ach.title }] }
          }

          case 'update_achievement': {
            const patch = {}
            for (const key of ['title', 'notes', 'date', 'medal', 'tags', 'pinned']) {
              if (Object.prototype.hasOwnProperty.call(args, key)) patch[key] = args[key]
            }
            if (Object.keys(patch).length === 0) {
              return { ok: false, summary: '没有改任何东西：update_achievement 需要 id 和至少一个要改的字段（title/notes/date/medal/tags/pinned）。' }
            }
            const { result } = await store.mutate('updateAchievement', { id: args.id, patch })
            const ach = result.achievement
            return { ok: true, summary: `已更新成就：\n${presentAchievement(ach)}`, items: [{ kind: 'achievement', id: ach.id, title: ach.title }] }
          }

          case 'remove_achievement': {
            await store.mutate('deleteAchievement', { id: args.id })
            return { ok: true, summary: `已从成就墙删除条目 ${args.id}。` }
          }

          default:
            return { ok: false, summary: `没有这个 action：${String(action)}。可用：${Object.keys(ACTION_LABELS).join('、')}。` }
        }
      } catch (error) {
        if (error instanceof WallError) {
          return { ok: false, summary: `操作没有成功：${error.message} (${error.code})`, error: { code: error.code, message: error.message } }
        }
        return { ok: false, summary: `操作失败：${error?.message ?? error}` }
      }
    },
  }

  return [definition]
}
