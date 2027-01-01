/**
 * The short, always-current system-prompt note that tells the model the user
 * has a wall and what is on it right now. Evaluated on every prompt assembly,
 * so it never goes stale when the page or the Agent changes the wall.
 *
 * @module dsh-todo-wall/guidance
 */
import { preview } from './util.js'

/**
 * Compose the guidance text from the live store snapshot.
 * @param {import('./store.js').WallStore} store
 * @returns {string}
 */
export function buildGuidance(store) {
  let snapshot
  try {
    snapshot = store.getSnapshot()
  } catch {
    return ''
  }
  const s = snapshot.stats
  const lines = []
  lines.push('## 用户的「待办墙」与「成就墙」')
  lines.push(
    '用户在本机有一个私人待办墙和成就墙（dsh-todo-wall 插件），入口在 DSH 左侧边栏的「待办墙」。'
    + '你可以用 `todo_wall` 工具读写它：待办墙是用户想做的事（可带详细说明、优先级、截止日期、标签、子任务），'
    + '成就墙是用户已经做到的事（待办点完成会自动挂上成就墙，也可以手动记录）。',
  )
  lines.push(
    `当前（${s.today}）：待办 ${s.pending} 件（逾期 ${s.overdue}、今天到期 ${s.dueToday}、置顶 ${s.pinned}）；`
    + `成就 ${s.totalAchievements} 项（今日完成 ${s.doneToday}、本周 ${s.doneThisWeek}、本月 ${s.doneThisMonth}）；连续 ${s.streak} 天。`,
  )
  const top = snapshot.todos.slice(0, 5)
  if (top.length > 0) {
    lines.push('待办墙最靠前的几件：')
    for (const todo of top) {
      const marks = []
      if (todo.dueAt !== null && todo.dueAt < s.today) marks.push('已逾期')
      else if (todo.dueAt === s.today) marks.push('今天到期')
      if (todo.priority === 'high') marks.push('重要')
      if (todo.pinned) marks.push('置顶')
      lines.push(`- [${todo.id}] ${todo.title}${marks.length > 0 ? `（${marks.join('、')}）` : ''}${todo.notes ? ` —— ${preview(todo.notes, 40)}` : ''}`)
    }
    if (s.pending > top.length) lines.push(`- …还有 ${s.pending - top.length} 件，需要完整清单时用 todo_wall(action="list")。`)
  } else {
    lines.push('待办墙目前是空的。')
  }
  lines.push(
    '用法建议：',
    '- 用户说“不知道干什么 / 现在该做什么 / 帮我挑一件 / 好无聊”时，用 todo_wall(action="pick") 或 list 看看墙上有什么，挑一件小而具体的建议用户现在开始；不要一次倒出一长串。',
    '- 用户明确提到想做或要记的事时，用 add 记到待办墙；用户说完成了某件事时，先 list 找到对应待办再 complete，让它进入成就墙（找不到就 add_achievement）。',
    '- 完成、修改、删除、移回已有条目之前先征得用户同意；只读的 list / pick / stats 可以直接调用。',
    '- 向用户转述时不要暴露内部 id。',
  )
  return lines.join('\n')
}
