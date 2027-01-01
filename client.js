/**
 * dsh-todo-wall — browser half.
 *
 * Registers three contributions into the DSH Web client:
 *   1. `sidebar.panellist`         : the prominent "待办墙" entry in the left sidebar
 *   2. `sidebar.panellist.trailing`: a small pending-count badge beside it
 *   3. `main` (key `todo-wall`)    : the wall page — todo wall + achievement wall
 *
 * Plain classic bundle: `window.__ModuleLoader__.load({ id, factory(require) })`.
 * React and ReactDOM come from the shared baseline table; no other imports.
 * All visible copy goes through the Client locale service (`todoWall` namespace).
 * Styles use only theme tokens (plus a few fixed artwork colours for medals and
 * confetti) and are rendered inside the component, so unmounting removes them.
 */
window.__ModuleLoader__.load({
  id: 'dsh-todo-wall',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement
    const { useState, useEffect, useRef, useMemo, useSyncExternalStore, useContext, useCallback, createContext, useId } = React

    const NS = 'todoWall'
    const PANEL_ID = 'todo-wall'
    const POLL_MS = 6000
    const TITLE_MAX = 200
    const NOTES_MAX = 20000

    /* ------------------------------------------------------------------ *
     *  Dictionaries (zh is primary; other locales fall back to en)
     * ------------------------------------------------------------------ */

    const ZH = {
      panel: '待办墙',
      'page.title': '待办墙 · 成就墙',
      'page.subtitle.morning': '早上好，把想做的事放上来，把做到的事挂上去。',
      'page.subtitle.afternoon': '下午好，把想做的事放上来，把做到的事挂上去。',
      'page.subtitle.evening': '晚上好，把想做的事放上来，把做到的事挂上去。',
      'quote.0': '不必一下子做完所有事，先挑一件最小的开始。',
      'quote.1': '你不需要很厉害才开始，开始了才会很厉害。',
      'quote.2': '今天的你，比昨天多往前走了一小步就够了。',
      'quote.3': '把大事拆小，把小事做完。',
      'quote.4': '完成比完美更重要。',
      'quote.5': '哪怕只做了五分钟，也比原地打转强。',
      'action.export': '导出备份',
      'action.exportTitle': '把整面墙下载为 JSON 备份文件',
      'action.import': '导入',
      'action.importTitle': '从 JSON 备份恢复或合并',
      'action.refresh': '刷新',
      'action.refreshTitle': '立刻读取最新数据',
      'deskbox.sync': '同步 DeskBox',
      'deskbox.syncing': '同步中…',
      'deskbox.syncTitle': '把待办单向镜像到 DeskBox 桌面的「待办」格子；在 DeskBox 里勾选完成会回写到成就墙',
      'deskbox.waiting': '正在同步到 DeskBox，如弹出「允许访问待办？」请点「允许」',
      'deskbox.synced': 'DeskBox 同步完成：{summary}',
      'deskbox.summary.created': '新增 {n} 项',
      'deskbox.summary.updated': '更新 {n} 项',
      'deskbox.summary.completed': '回写完成 {n} 项',
      'deskbox.summary.restored': '移回待办 {n} 项',
      'deskbox.summary.removed': '移除 {n} 项',
      'deskbox.summary.nothing': '两边已经一致',
      'deskbox.summary.warnings': '，另有 {n} 条提示',
      'deskbox.summary.separator': '、',
      'stats.pending': '待办中',
      'stats.pendingHintOverdue': '{n} 件已逾期',
      'stats.pendingHintDueToday': '{n} 件今天到期',
      'stats.pendingHintNone': '慢慢来，一件件做',
      'stats.doneToday': '今日完成',
      'stats.doneTodayHint': '本周 {n} 项',
      'stats.streak': '连续达成',
      'stats.streakUnit': '天',
      'stats.streakUnitOne': '天',
      'stats.streakHint': '最长 {n} 天',
      'stats.achievements': '成就总数',
      'stats.achievementsHintNext': '再完成 {n} 项点亮下一枚徽章',
      'stats.achievementsHintAll': '所有里程碑都已点亮',
      'toolbar.searchPlaceholder': '搜索待办和成就…',
      'toolbar.clearSearch': '清除搜索',
      'toolbar.synced': '已自动保存到本机',
      'toolbar.syncing': '同步中…',
      'toolbar.syncError': '同步失败，稍后会自动重试',
      'state.loading': '正在把墙搬出来…',
      'state.loadingHint': '读取这台电脑上的数据文件。',
      'state.loadError': '暂时读不到墙上的数据',
      'state.loadErrorHint': '数据保存在本机，通常重试一下就好。',
      'state.retry': '重试',
      'state.crash': '待办墙出了点小状况',
      'state.crashHint': '别担心，你的数据还在本机。点下面按钮重新加载这面墙。',
      'state.reload': '重新加载',
      'wall.todo.title': '待办墙',
      'wall.todo.subtitle': '想做的事，先放上来',
      'wall.ach.title': '成就墙',
      'wall.ach.subtitle': '你已经做到的，都值得被记住',
      'wall.todo.filterAria': '筛选待办',
      'wall.ach.filterAria': '筛选成就',
      'todo.filter.all': '全部',
      'todo.filter.pinned': '置顶',
      'todo.filter.important': '重要',
      'todo.filter.due': '有截止',
      'todo.sort.label': '排序',
      'todo.sort.manual': '手动排序',
      'todo.sort.newest': '最新添加',
      'todo.sort.due': '按截止日期',
      'todo.sort.priority': '按重要程度',
      'todo.noMatch': '没有符合条件的待办',
      'todo.empty.title': '待办墙还是空的',
      'todo.empty.body': '把脑子里的事先放上来，哪怕小到“喝杯水”也算。',
      'todo.empty.try': '不知道干什么？试试这些：',
      'suggest.0': '整理桌面 5 分钟',
      'suggest.0.notes': '把桌上的东西归位，只做五分钟也算开始。',
      'suggest.1': '读 10 页书',
      'suggest.1.notes': '挑一本一直想读的，从第一页开始。',
      'suggest.2': '写下明天最重要的三件事',
      'suggest.2.notes': '给明天留一个清晰的起点。',
      'suggest.3': '给久没联系的朋友发条消息',
      'suggest.3.notes': '不用很长，一句“最近怎么样”就好。',
      'suggest.4': '拉伸或做 20 个深蹲',
      'suggest.4.notes': '让身体先醒过来。',
      'suggest.5': '清理 5 张不需要的照片',
      'suggest.5.notes': '给相册减一点重量。',
      'suggest.6': '学 10 分钟一直想学的东西',
      'suggest.6.notes': '打开教程，只看一小节。',
      'suggest.7': '把一件拖了很久的小事做掉',
      'suggest.7.notes': '三分钟能做完的那件，现在就做。',
      'todo.pick': '帮我挑一件',
      'todo.pickAnother': '换一件',
      'todo.focus.title': '不如先做这件',
      'todo.focus.dismiss': '知道了',
      'pick.reason.overdue': '它已经逾期了，先处理掉最轻松',
      'pick.reason.dueToday': '今天到期，适合今天解决',
      'pick.reason.dueSoon': '这两天就到期了',
      'pick.reason.highPriority': '你把它标成了重要',
      'pick.reason.pinned': '你把它置顶了',
      'pick.reason.any': '从待办里挑了一件',
      'todo.add.placeholder': '想做什么？写下来，回车添加',
      'todo.add.titleAria': '待办标题',
      'todo.add.notesPlaceholder': '详细说明（可选）：背景、步骤、做到什么程度算完成…',
      'todo.add.notesAria': '详细说明',
      'todo.add.details': '添加详细说明',
      'todo.add.hideDetails': '收起详细说明',
      'todo.add.options': '优先级、截止日期、标签',
      'todo.add.hideOptions': '收起选项',
      'todo.add.submit': '添加',
      'todo.add.priorityLabel': '重要程度',
      'todo.add.dueLabel': '截止日期',
      'todo.add.tagsLabel': '标签',
      'todo.add.tagsPlaceholder': '用逗号分隔，如：生活, 学习',
      'todo.add.emptyError': '先写一下要做的事吧',
      'priority.low': '不急',
      'priority.normal': '普通',
      'priority.high': '重要',
      'todo.complete': '标记完成：{title}',
      'todo.editAria': '编辑待办',
      'todo.pin': '置顶',
      'todo.unpin': '取消置顶',
      'todo.moveUp': '上移',
      'todo.moveDown': '下移',
      'todo.delete': '删除待办',
      'todo.drag': '拖动排序',
      'todo.notesExpand': '展开说明',
      'todo.notesCollapse': '收起说明',
      'todo.badge.overdue': '已逾期 {n} 天',
      'todo.badge.today': '今天到期',
      'todo.badge.tomorrow': '明天到期',
      'todo.badge.due': '{date} 到期',
      'todo.badge.pinned': '置顶',
      'todo.badge.important': '重要',
      'todo.badge.low': '不急',
      'todo.subtasks.progress': '子任务 {done}/{total}',
      'todo.subtasks.allDone': '子任务全部完成',
      'todo.subtasks.toggle': '勾选子任务：{text}',
      'edit.save': '保存',
      'edit.cancel': '取消',
      'edit.saving': '保存中…',
      'edit.titleLabel': '标题',
      'edit.notesLabel': '详细说明',
      'edit.notesPlaceholder': '背景、步骤、做到什么程度算完成…',
      'edit.priorityLabel': '重要程度',
      'edit.dueLabel': '截止日期',
      'edit.dateLabel': '成就日期',
      'edit.tagsLabel': '标签',
      'edit.tagsPlaceholder': '用逗号分隔，如：生活, 学习',
      'edit.subtasksLabel': '子任务',
      'edit.subtaskPlaceholder': '添加一个子任务，回车确认',
      'edit.subtaskAdd': '添加子任务',
      'edit.subtaskRemove': '删除子任务：{text}',
      'edit.subtaskEmpty': '把大事拆成几步，会更容易开始。',
      'edit.titleEmptyError': '标题不能为空',
      'edit.dateError': '请选择一个有效的日期',
      'confirm.deleteTodo.title': '删除这条待办？',
      'confirm.deleteTodo.body': '「{title}」会被永久删除，不能恢复。',
      'confirm.deleteAch.title': '删除这项成就？',
      'confirm.deleteAch.body': '「{title}」会从成就墙上移除，不能恢复。',
      'confirm.delete': '删除',
      'confirm.cancel': '取消',
      'ach.add.open': '记录一项成就',
      'ach.add.titlePlaceholder': '你做到了什么？',
      'ach.add.titleAria': '成就标题',
      'ach.add.notesPlaceholder': '想补充点什么？（可选）比如当时的心情、怎么做到的…',
      'ach.add.notesAria': '成就说明',
      'ach.add.dateLabel': '完成日期',
      'ach.add.medalLabel': '徽章',
      'ach.add.tagsLabel': '标签',
      'ach.add.tagsPlaceholder': '用逗号分隔，如：健康, 学习',
      'ach.add.submit': '挂上成就墙',
      'ach.add.cancel': '取消',
      'ach.add.emptyError': '先写一下你做到了什么',
      'medal.gold': '金牌',
      'medal.silver': '银牌',
      'medal.bronze': '铜牌',
      'medal.none': '不挂徽章',
      'ach.source.todo': '由待办完成',
      'ach.source.manual': '手动记录',
      'ach.achievedOn': '达成于 {date}',
      'ach.empty.title': '成就墙在等第一枚徽章',
      'ach.empty.body': '完成一件待办，它就会自动挂上来；也可以手动记下任何你做到的事，哪怕别人看来很小。',
      'ach.filter.all': '全部',
      'ach.filter.todo': '来自待办',
      'ach.filter.manual': '手动记录',
      'ach.filter.month': '本月',
      'ach.noMatch': '没有符合条件的成就',
      'ach.restore': '移回待办',
      'ach.restoreTitle': '还没做完？把它移回待办墙',
      'ach.pin': '置顶',
      'ach.unpin': '取消置顶',
      'ach.edit': '编辑成就',
      'ach.delete': '删除成就',
      'ach.subtasksSummary': '完成时的子任务 {done}/{total}',
      'ach.pinnedBadge': '已置顶',
      'milestone.progress': '下一里程碑：累计 {target} 项成就，还差 {n} 项',
      'milestone.allDone': '所有里程碑徽章都已点亮！',
      'milestone.label': '里程碑',
      'milestone.reached': '已点亮 {n}/{total} 枚里程碑',
      'milestone.pillReached': '累计 {target} 项：已点亮',
      'milestone.pillNext': '累计 {target} 项：下一个目标',
      'milestone.pillTodo': '累计 {target} 项：尚未点亮',
      'activity.title': '最近 7 天',
      'activity.todayCount': '今天 {n} 项',
      'activity.aria': '最近 7 天共完成 {total} 项：{detail}',
      'activity.today': '今天',
      'activity.dayTitle': '{date}：完成 {n} 项',
      'toast.added': '已添加到待办墙',
      'toast.todoUpdated': '待办已更新',
      'toast.completed': '太棒了！「{title}」已挂上成就墙',
      'toast.undo': '撤销',
      'toast.undoDone': '已撤销，待办回来了',
      'toast.restored': '已移回待办墙：「{title}」',
      'toast.achAdded': '已挂上成就墙，为自己鼓掌！',
      'toast.achUpdated': '成就已更新',
      'toast.deleted': '已删除',
      'toast.achDeleted': '已从成就墙移除',
      'toast.imported': '已导入：{todos} 件待办、{ach} 项成就',
      'toast.importedSkipped': '已导入：新增 {todos} 件待办、{ach} 项成就，跳过 {skipped} 条已存在的条目',
      'toast.exported': '备份文件已开始下载',
      'toast.exportEmpty': '暂时没有数据可导出',
      'toast.errorPrefix': '操作没有成功：{msg}',
      'error.generic': '出了点问题，请再试一次',
      'error.title_required': '请先写一下要做什么 / 你做到了什么',
      'error.invalid_due_date': '截止日期格式不对，请重新选择',
      'error.invalid_date': '日期格式不对，请重新选择',
      'error.not_found': '这条内容已经不在了，可能刚被删除或完成',
      'error.not_from_todo': '只有从待办完成的成就才能移回待办',
      'error.invalid_order': '排序没有成功，请再试一次',
      'error.invalid_import': '导入内容不是有效的待办墙备份',
      'error.invalid_doc': '数据文件格式不正确',
      'error.write_failed': '保存到本机失败了，请检查磁盘空间或文件权限',
      'error.too_large': '内容太大了，无法处理',
      'error.invalid_json': '请求内容不是有效的 JSON',
      'error.forbidden': '请求来源不被允许',
      'error.unsupported_media_type': '请求格式不被支持',
      'error.invalid_request': '请求内容不完整',
      'error.method_not_allowed': '请求方式不被允许',
      'error.unknown_action': '没有这个操作',
      'error.internal': '插件内部出了点问题，请再试一次',
      'error.deskbox_disabled': 'DeskBox 同步已在插件配置中关闭（deskbox.enabled: false）',
      'error.deskbox_offline': '连不上 DeskBox，请确认 DeskBox 正在运行后再试',
      'error.deskbox_denied': 'DeskBox 没有获得访问待办的权限，请重试并在 DeskBox 弹窗里点「允许」',
      'error.deskbox_busy': 'DeskBox 正在同步中，请稍等几秒再试',
      'error.deskbox_multiple_lists': 'DeskBox 里有多个待办格子，请在配置里填写要同步的格子 ID',
      'error.deskbox_no_list': 'DeskBox 桌面上没有找到「待办」格子，请先放一个「待办」格子后再试',
      'error.deskbox_conflict': '同步时发现两边都改过同一项，请再同步一次；仍不行请在 DeskBox 里检查后再试',
      'error.deskbox_timeout': '等待 DeskBox 回应超时了，请重试并在 DeskBox 弹窗里点「允许」',
      'error.deskbox_unavailable': 'DeskBox 同步暂时不可用，请确认 DeskBox 已安装并正在运行，或稍后再试',
      'error.deskbox_error': 'DeskBox 同步出错了，请稍后再试；若一直失败可以重启 DeskBox',
      'import.title': '导入备份',
      'import.body': '选择之前导出的 JSON 备份，或者把内容粘贴到下面。',
      'import.file': '选择文件',
      'import.pasteLabel': '粘贴 JSON',
      'import.pastePlaceholder': '把备份文件的 JSON 内容粘贴到这里…',
      'import.mode': '导入方式',
      'import.modeMerge': '合并到现有数据',
      'import.modeMergeHint': '保留现在墙上的内容，只加入还没有的条目。',
      'import.modeReplace': '覆盖现有数据',
      'import.modeReplaceHint': '用备份完整替换现在两堵墙上的内容。',
      'import.replaceWarn': '注意：原来的待办和成就会被全部替换，建议先导出备份。',
      'import.submit': '开始导入',
      'import.cancel': '取消',
      'import.invalid': '这看起来不是有效的待办墙备份，请检查文件内容。',
      'import.noValid': '备份里没有找到带标题的待办或成就。',
      'import.empty': '还没有可导入的内容',
      'import.replaceAck': '我确认覆盖现有两堵墙上的全部内容',
      'notice.dismiss': '知道了',
      'footer.hint': '小提示：点待办左边的圆圈就能完成它，会自动挂到右边成就墙，还可以撤销。',
      'footer.dataPath': '数据只保存在这台电脑：{path}',
      'footer.autoSync': '每 6 秒自动同步一次，刷新或重启后数据仍在。',
      'badge.aria': '待办墙：{n} 件待办',
    }

    const EN = {
      panel: 'Todo wall',
      'page.title': 'Todo wall · Achievement wall',
      'page.subtitle.morning': 'Good morning — put what you want to do up here, and hang up what you have done.',
      'page.subtitle.afternoon': 'Good afternoon — put what you want to do up here, and hang up what you have done.',
      'page.subtitle.evening': 'Good evening — put what you want to do up here, and hang up what you have done.',
      'quote.0': 'You do not have to finish everything at once — start with the smallest thing.',
      'quote.1': 'You do not need to be great to start; you start to become great.',
      'quote.2': 'One small step forward from yesterday is enough.',
      'quote.3': 'Break big things down; finish the small ones.',
      'quote.4': 'Done is better than perfect.',
      'quote.5': 'Five minutes of action beats five hours of hovering.',
      'action.export': 'Export',
      'action.exportTitle': 'Download the whole wall as a JSON backup',
      'action.import': 'Import',
      'action.importTitle': 'Restore or merge from a JSON backup',
      'action.refresh': 'Refresh',
      'action.refreshTitle': 'Read the latest data now',
      'deskbox.sync': 'Sync DeskBox',
      'deskbox.syncing': 'Syncing…',
      'deskbox.syncTitle': 'Mirror todos one-way into the “To-dos” tile on your DeskBox desktop; ticking a todo off in DeskBox writes the completion back to the achievement wall',
      'deskbox.waiting': 'Syncing to DeskBox — if it asks “Allow access to todos?”, choose “Allow”',
      'deskbox.synced': 'DeskBox synced: {summary}',
      'deskbox.summary.created': 'added {n}',
      'deskbox.summary.updated': 'updated {n}',
      'deskbox.summary.completed': 'completed {n}',
      'deskbox.summary.restored': 'restored {n}',
      'deskbox.summary.removed': 'removed {n}',
      'deskbox.summary.nothing': 'both sides already match',
      'deskbox.summary.warnings': ', {n} warning(s)',
      'deskbox.summary.separator': ', ',
      'stats.pending': 'To do',
      'stats.pendingHintOverdue': '{n} overdue',
      'stats.pendingHintDueToday': '{n} due today',
      'stats.pendingHintNone': 'One small thing at a time',
      'stats.doneToday': 'Done today',
      'stats.doneTodayHint': '{n} this week',
      'stats.streak': 'Day streak',
      'stats.streakUnit': 'days',
      'stats.streakUnitOne': 'day',
      'stats.streakHint': 'Best: {n} days',
      'stats.achievements': 'Achievements',
      'stats.achievementsHintNext': '{n} more to the next badge',
      'stats.achievementsHintAll': 'Every milestone badge is lit',
      'toolbar.searchPlaceholder': 'Search todos and achievements…',
      'toolbar.clearSearch': 'Clear search',
      'toolbar.synced': 'Saved on this machine',
      'toolbar.syncing': 'Syncing…',
      'toolbar.syncError': 'Sync failed — retrying automatically',
      'state.loading': 'Bringing your wall in…',
      'state.loadingHint': 'Reading your local data file.',
      'state.loadError': 'Cannot reach your wall data',
      'state.loadErrorHint': 'Your data lives on this machine. A retry usually fixes it.',
      'state.retry': 'Retry',
      'state.crash': 'The wall hit a small snag',
      'state.crashHint': 'Your data is safe on this machine. Reload the wall below.',
      'state.reload': 'Reload',
      'wall.todo.title': 'Todo wall',
      'wall.todo.subtitle': 'Things you want to do',
      'wall.ach.title': 'Achievement wall',
      'wall.ach.subtitle': 'What you have done deserves remembering',
      'wall.todo.filterAria': 'Filter todos',
      'wall.ach.filterAria': 'Filter achievements',
      'todo.filter.all': 'All',
      'todo.filter.pinned': 'Pinned',
      'todo.filter.important': 'Important',
      'todo.filter.due': 'With a due date',
      'todo.sort.label': 'Sort',
      'todo.sort.manual': 'Manual order',
      'todo.sort.newest': 'Newest first',
      'todo.sort.due': 'By due date',
      'todo.sort.priority': 'By importance',
      'todo.noMatch': 'No todos match this view.',
      'todo.empty.title': 'Your todo wall is empty',
      'todo.empty.body': 'Put the things on your mind up here — even something as small as “drink a glass of water” counts.',
      'todo.empty.try': 'Not sure what to do? Try one of these:',
      'suggest.0': 'Tidy your desk for 5 minutes',
      'suggest.0.notes': 'Put things back where they belong; five minutes counts as a start.',
      'suggest.1': 'Read 10 pages',
      'suggest.1.notes': 'Pick a book you have wanted to read and start from page one.',
      'suggest.2': 'Write down tomorrow’s three most important things',
      'suggest.2.notes': 'Give tomorrow a clear starting point.',
      'suggest.3': 'Message a friend you have not talked to in a while',
      'suggest.3.notes': 'It does not have to be long — a simple “how have you been?” works.',
      'suggest.4': 'Stretch or do 20 squats',
      'suggest.4.notes': 'Wake your body up first.',
      'suggest.5': 'Delete 5 photos you do not need',
      'suggest.5.notes': 'Make your camera roll a little lighter.',
      'suggest.6': 'Spend 10 minutes on something you always wanted to learn',
      'suggest.6.notes': 'Open the tutorial and read just one section.',
      'suggest.7': 'Do one small thing you have been putting off',
      'suggest.7.notes': 'The one that takes three minutes — do it now.',
      'todo.pick': 'Pick one for me',
      'todo.pickAnother': 'Another one',
      'todo.focus.title': 'How about starting with this?',
      'todo.focus.dismiss': 'Got it',
      'pick.reason.overdue': 'It is overdue — clearing it first feels easiest',
      'pick.reason.dueToday': 'Due today — a good fit for right now',
      'pick.reason.dueSoon': 'Due in the next couple of days',
      'pick.reason.highPriority': 'You marked it as important',
      'pick.reason.pinned': 'You pinned it to the top',
      'pick.reason.any': 'Picked from your list',
      'todo.add.placeholder': 'What do you want to do? Type it and press Enter',
      'todo.add.titleAria': 'Todo title',
      'todo.add.notesPlaceholder': 'Details (optional): context, steps, what “done” looks like…',
      'todo.add.notesAria': 'Details',
      'todo.add.details': 'Add details',
      'todo.add.hideDetails': 'Hide details',
      'todo.add.options': 'Priority, due date & tags',
      'todo.add.hideOptions': 'Hide options',
      'todo.add.submit': 'Add',
      'todo.add.priorityLabel': 'Importance',
      'todo.add.dueLabel': 'Due date',
      'todo.add.tagsLabel': 'Tags',
      'todo.add.tagsPlaceholder': 'Comma separated, e.g. life, study',
      'todo.add.emptyError': 'Write down what you want to do first.',
      'priority.low': 'Low',
      'priority.normal': 'Normal',
      'priority.high': 'Important',
      'todo.complete': 'Mark done: {title}',
      'todo.editAria': 'Edit todo',
      'todo.pin': 'Pin to top',
      'todo.unpin': 'Unpin',
      'todo.moveUp': 'Move up',
      'todo.moveDown': 'Move down',
      'todo.delete': 'Delete todo',
      'todo.drag': 'Drag to reorder',
      'todo.notesExpand': 'Show details',
      'todo.notesCollapse': 'Show less',
      'todo.badge.overdue': 'Overdue by {n}d',
      'todo.badge.today': 'Due today',
      'todo.badge.tomorrow': 'Due tomorrow',
      'todo.badge.due': 'Due {date}',
      'todo.badge.pinned': 'Pinned',
      'todo.badge.important': 'Important',
      'todo.badge.low': 'Low priority',
      'todo.subtasks.progress': 'Subtasks {done}/{total}',
      'todo.subtasks.allDone': 'All subtasks done',
      'todo.subtasks.toggle': 'Toggle subtask: {text}',
      'edit.save': 'Save',
      'edit.cancel': 'Cancel',
      'edit.saving': 'Saving…',
      'edit.titleLabel': 'Title',
      'edit.notesLabel': 'Details',
      'edit.notesPlaceholder': 'Context, steps, what “done” looks like…',
      'edit.priorityLabel': 'Importance',
      'edit.dueLabel': 'Due date',
      'edit.dateLabel': 'Achievement date',
      'edit.tagsLabel': 'Tags',
      'edit.tagsPlaceholder': 'Comma separated, e.g. life, study',
      'edit.subtasksLabel': 'Subtasks',
      'edit.subtaskPlaceholder': 'Add a subtask and press Enter',
      'edit.subtaskAdd': 'Add subtask',
      'edit.subtaskRemove': 'Remove subtask: {text}',
      'edit.subtaskEmpty': 'Break big things into small steps — it makes starting easier.',
      'edit.titleEmptyError': 'The title cannot be empty.',
      'edit.dateError': 'Choose a valid date.',
      'confirm.deleteTodo.title': 'Delete this todo?',
      'confirm.deleteTodo.body': '“{title}” will be permanently deleted. This cannot be undone.',
      'confirm.deleteAch.title': 'Delete this achievement?',
      'confirm.deleteAch.body': '“{title}” will be removed from the achievement wall. This cannot be undone.',
      'confirm.delete': 'Delete',
      'confirm.cancel': 'Cancel',
      'ach.add.open': 'Record an achievement',
      'ach.add.titlePlaceholder': 'What did you do?',
      'ach.add.titleAria': 'Achievement title',
      'ach.add.notesPlaceholder': 'Anything to remember? (optional) How it felt, how you did it…',
      'ach.add.notesAria': 'Achievement notes',
      'ach.add.dateLabel': 'Date achieved',
      'ach.add.medalLabel': 'Medal',
      'ach.add.tagsLabel': 'Tags',
      'ach.add.tagsPlaceholder': 'Comma separated, e.g. health, study',
      'ach.add.submit': 'Hang it on the wall',
      'ach.add.cancel': 'Cancel',
      'ach.add.emptyError': 'Write down what you achieved first.',
      'medal.gold': 'Gold',
      'medal.silver': 'Silver',
      'medal.bronze': 'Bronze',
      'medal.none': 'No medal',
      'ach.source.todo': 'From a completed todo',
      'ach.source.manual': 'Added by hand',
      'ach.achievedOn': 'Achieved {date}',
      'ach.empty.title': 'Your achievement wall is waiting for its first badge',
      'ach.empty.body': 'Finish a todo and it will be hung here automatically — or record anything you have done by hand, even if it looks small to others.',
      'ach.filter.all': 'All',
      'ach.filter.todo': 'From todos',
      'ach.filter.manual': 'By hand',
      'ach.filter.month': 'This month',
      'ach.noMatch': 'No achievements match this view.',
      'ach.restore': 'Move back to todos',
      'ach.restoreTitle': 'Not done yet? Move it back to the todo wall',
      'ach.pin': 'Pin to top',
      'ach.unpin': 'Unpin',
      'ach.edit': 'Edit achievement',
      'ach.delete': 'Delete achievement',
      'ach.subtasksSummary': 'Subtasks at completion: {done}/{total}',
      'ach.pinnedBadge': 'Pinned',
      'milestone.progress': 'Next milestone: {target} achievements — {n} to go',
      'milestone.allDone': 'Every milestone badge is lit — amazing!',
      'milestone.label': 'Milestone',
      'milestone.reached': '{n}/{total} milestone badges lit',
      'milestone.pillReached': '{target} achievements: badge lit',
      'milestone.pillNext': '{target} achievements: next milestone',
      'milestone.pillTodo': '{target} achievements: not reached yet',
      'activity.title': 'Last 7 days',
      'activity.todayCount': 'Today: {n}',
      'activity.aria': 'Last 7 days: {total} completed ({detail})',
      'activity.today': 'Today',
      'activity.dayTitle': '{date}: {n} completed',
      'toast.added': 'Added to your todo wall',
      'toast.todoUpdated': 'Todo updated',
      'toast.completed': 'Well done! “{title}” is now on the achievement wall',
      'toast.undo': 'Undo',
      'toast.undoDone': 'Undone — the todo is back',
      'toast.restored': 'Moved back to the todo wall: “{title}”',
      'toast.achAdded': 'Hung on the achievement wall — give yourself a hand!',
      'toast.achUpdated': 'Achievement updated',
      'toast.deleted': 'Deleted',
      'toast.achDeleted': 'Removed from the achievement wall',
      'toast.imported': 'Imported {todos} todos and {ach} achievements',
      'toast.importedSkipped': 'Imported {todos} new todos and {ach} new achievements — skipped {skipped} existing items',
      'toast.exported': 'Your backup download has started',
      'toast.exportEmpty': 'Nothing to export yet',
      'toast.errorPrefix': 'That did not work: {msg}',
      'error.generic': 'Something went wrong — please try again',
      'error.title_required': 'Write down what you want to do or what you achieved first',
      'error.invalid_due_date': 'That due date is not valid — please pick it again',
      'error.invalid_date': 'That date is not valid — please pick it again',
      'error.not_found': 'That item is no longer there — it may have just been deleted or completed',
      'error.not_from_todo': 'Only achievements completed from a todo can be moved back',
      'error.invalid_order': 'Could not save the new order — please try again',
      'error.invalid_import': 'That does not look like a valid todo wall backup',
      'error.invalid_doc': 'The data file has an unexpected format',
      'error.write_failed': 'Saving to this machine failed — check disk space or file permissions',
      'error.too_large': 'That is too large to process',
      'error.invalid_json': 'The request was not valid JSON',
      'error.forbidden': 'That request origin is not allowed',
      'error.unsupported_media_type': 'That request format is not supported',
      'error.invalid_request': 'The request was incomplete',
      'error.method_not_allowed': 'That method is not allowed',
      'error.unknown_action': 'Unknown action',
      'error.internal': 'The plugin hit an internal error — please try again',
      'error.deskbox_disabled': 'DeskBox sync is disabled in the plugin configuration (deskbox.enabled: false)',
      'error.deskbox_offline': 'Could not reach DeskBox — make sure DeskBox is running, then try again',
      'error.deskbox_denied': 'DeskBox was not allowed to access your todos — try again and click “Allow” in the DeskBox prompt',
      'error.deskbox_busy': 'DeskBox is already syncing — wait a few seconds and try again',
      'error.deskbox_multiple_lists': 'DeskBox has more than one todo tile — set the tile ID to sync in the configuration',
      'error.deskbox_no_list': 'No “To-dos” tile was found on DeskBox — add one on the DeskBox desktop and try again',
      'error.deskbox_conflict': 'The same item changed on both sides — sync again; if it still fails, check it in DeskBox and retry',
      'error.deskbox_timeout': 'DeskBox took too long to respond — try again and click “Allow” in the DeskBox prompt',
      'error.deskbox_unavailable': 'DeskBox sync is unavailable right now — make sure DeskBox is installed and running, or try again later',
      'error.deskbox_error': 'DeskBox sync failed — try again later; if it keeps failing, restart DeskBox',
      'import.title': 'Import a backup',
      'import.body': 'Choose a JSON backup exported earlier, or paste its contents below.',
      'import.file': 'Choose file',
      'import.pasteLabel': 'Paste JSON',
      'import.pastePlaceholder': 'Paste the JSON contents of a backup file here…',
      'import.mode': 'Import mode',
      'import.modeMerge': 'Merge into existing data',
      'import.modeMergeHint': 'Keep what is on the wall now and only add items that are not there yet.',
      'import.modeReplace': 'Replace existing data',
      'import.modeReplaceHint': 'Completely replace both walls with the backup.',
      'import.replaceWarn': 'Careful: all current todos and achievements will be replaced. Export a backup first if unsure.',
      'import.submit': 'Start import',
      'import.cancel': 'Cancel',
      'import.invalid': 'This does not look like a valid todo wall backup. Please check the file contents.',
      'import.noValid': 'No todos or achievements with a title were found in this backup.',
      'import.empty': 'Nothing to import yet',
      'import.replaceAck': 'I understand this replaces everything on both walls',
      'notice.dismiss': 'Dismiss',
      'footer.hint': 'Tip: tick the circle on the left of a todo to finish it — it moves over to the achievement wall automatically, and you can undo it.',
      'footer.dataPath': 'Data stays on this machine: {path}',
      'footer.autoSync': 'Auto-syncs every 6 seconds. Your wall survives refresh and restart.',
      'badge.aria': 'Todo wall: {n} pending',
    }

    /* ------------------------------------------------------------------ *
     *  Tiny helpers
     * ------------------------------------------------------------------ */

    const pad2 = (n) => String(n).padStart(2, '0')
    const toDateStr = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
    const todayStr = () => toDateStr(new Date())
    const parseDate = (s) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : '')
      if (!m) return null
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
      if (Number.isNaN(d.getTime())) return null
      if (d.getFullYear() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return null
      return d
    }
    const dayDiff = (to, from) => {
      const a = parseDate(to)
      const b = parseDate(from)
      if (!a || !b) return 0
      return Math.round((a.getTime() - b.getTime()) / 86400000)
    }
    const addDaysStr = (s, n) => {
      const d = parseDate(s) || new Date()
      d.setDate(d.getDate() + n)
      return toDateStr(d)
    }
    const intlLocale = (lang) => {
      const l = String(lang || 'en').toLowerCase()
      if (l.startsWith('zh')) return 'zh-CN'
      return 'en-US'
    }
    const fmtLongDate = (dateStrValue, lang) => {
      const d = parseDate(dateStrValue)
      if (!d) return String(dateStrValue || '')
      try {
        const text = new Intl.DateTimeFormat(intlLocale(lang), { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }).format(d)
        // zh-CN glues the weekday to the date ("2027年1月1日星期五"); a space reads better.
        return String(lang).toLowerCase().startsWith('zh') ? text.replace(/(日)(星期[一二三四五六日天])/, '$1 $2') : text
      } catch { return String(dateStrValue) }
    }
    const fmtShortDate = (dateStrValue, lang) => {
      const d = parseDate(dateStrValue)
      if (!d) return String(dateStrValue || '')
      try {
        return new Intl.DateTimeFormat(intlLocale(lang), { month: 'short', day: 'numeric' }).format(d)
      } catch { return String(dateStrValue) }
    }
    const fmtWeekday = (dateStrValue, lang) => {
      const d = parseDate(dateStrValue)
      if (!d) return ''
      try {
        return new Intl.DateTimeFormat(intlLocale(lang), { weekday: 'short' }).format(d)
      } catch { return '' }
    }
    const fmtTime = (iso, lang) => {
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return ''
      try {
        return new Intl.DateTimeFormat(intlLocale(lang), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d)
      } catch { return '' }
    }
    /** Replace {name} placeholders; falls back to the key when a string is missing. */
    const format = (t, key, params) => {
      let text
      try { text = t(key) } catch { text = undefined }
      if (typeof text !== 'string') text = key
      if (params) {
        text = text.replace(/\{(\w+)\}/g, (match, name) => (params[name] !== undefined && params[name] !== null ? String(params[name]) : match))
      }
      return text
    }

    /** True while an East Asian IME is composing (Enter is selecting a candidate, not submitting). */
    const isImeComposing = (event) => {
      if (!event) return false
      const native = event.nativeEvent
      return Boolean((native && native.isComposing) || event.keyCode === 229 || (native && native.keyCode === 229))
    }
    /** Attach to single-line inputs: swallow the Enter that confirms an IME candidate. */
    const guardImeEnter = (event) => {
      if (event.key === 'Enter' && isImeComposing(event)) event.preventDefault()
    }
    /** Best-effort programmatic focus so keyboard/AT users keep a sensible position after an item leaves. */
    const focusElementById = (id) => {
      try {
        const node = document.getElementById(id)
        if (node && typeof node.focus === 'function') node.focus({ preventScroll: false })
      } catch { /* noop */ }
    }
    /**
     * Unsaved edit drafts keyed by `todo:<id>` / `ach:<id>`. Kept at module scope
     * so a card that is temporarily hidden by a filter, search or sort resumes
     * editing with its draft intact instead of silently dropping it.
     */
    const editDraftRegistry = new Map()
    const loadEditDraft = (key) => editDraftRegistry.get(key) || null
    const saveEditDraft = (key, draft) => { editDraftRegistry.set(key, draft) }
    const clearEditDraft = (key) => { editDraftRegistry.delete(key) }

    const splitTags = (raw) => {
      const seen = new Set()
      const out = []
      for (const part of String(raw || '').split(/[,，;；]/)) {
        const tag = part.trim().replace(/^#+/, '').slice(0, 24)
        if (tag === '') continue
        const key = tag.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        out.push(tag)
        if (out.length >= 8) break
      }
      return out
    }

    const seededRandom = (seed) => {
      const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
      return x - Math.floor(x)
    }

    /* ------------------------------------------------------------------ *
     *  Client-side store: one snapshot shared by the badge and the page
     * ------------------------------------------------------------------ */

    function apiUrl(path) {
      const base = document.baseURI || (typeof location !== 'undefined' ? location.href : 'http://127.0.0.1/')
      return new URL(`api/todo-wall/${path}`, base).href
    }

    async function requestJson(path, options) {
      const response = await fetch(apiUrl(path), {
        credentials: 'same-origin',
        cache: 'no-store',
        ...options,
      })
      let body = null
      try { body = await response.json() } catch { body = null }
      if (!response.ok || body === null || body.ok !== true) {
        const message = (body && body.error && body.error.message) || `HTTP ${response.status}`
        const error = new Error(message)
        error.code = (body && body.error && body.error.code) || `http_${response.status}`
        throw error
      }
      return body
    }

    function createWallStore() {
      let snapshot = { status: 'loading', data: null, error: null, refreshing: false, stale: false }
      const listeners = new Set()
      let queue = Promise.resolve()
      let started = false
      let timer = null

      const emit = () => {
        for (const listener of [...listeners]) {
          try { listener() } catch { /* a broken observer must not stop others */ }
        }
      }
      const setSnapshot = (next) => {
        snapshot = next
        emit()
      }

      const subscribe = (listener) => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      }
      const getSnapshot = () => snapshot

      /** Accept a server snapshot; emits only when something visible changed. */
      const accept = (data, patch) => {
        const current = snapshot.data
        if (current && typeof data.revision === 'number' && typeof current.revision === 'number' && data.revision < current.revision) {
          return false
        }
        // The revision only moves on writes, but some derived facts move with the
        // clock (overdue/today counts, streak, 7-day window at midnight). Compare the
        // stats too, so an open page rolls over to the new day on the next poll.
        let statsChanged = false
        try {
          statsChanged = current !== null && JSON.stringify(data.stats) !== JSON.stringify(current.stats)
        } catch { statsChanged = false }
        const changed = current === null || data.revision !== current.revision || statsChanged
        const wasStale = snapshot.stale === true
        const patchKeys = patch ? Object.keys(patch) : []
        if (!changed && patchKeys.length === 0 && !wasStale) return false
        const next = {
          ...snapshot,
          ...(changed ? { data, status: 'ready', error: null } : {}),
          stale: false,
          ...(patch || {}),
        }
        setSnapshot(next)
        return true
      }

      async function load(options = {}) {
        const silent = options.silent === true
        if (!silent) {
          setSnapshot({
            ...snapshot,
            status: snapshot.data ? 'ready' : 'loading',
            refreshing: true,
            error: snapshot.data ? null : snapshot.error,
          })
        }
        try {
          const body = await requestJson('state', { method: 'GET' })
          accept(body.data, silent ? null : { refreshing: false })
          return true
        } catch (error) {
          if (silent) {
            if (snapshot.data && snapshot.stale !== true) setSnapshot({ ...snapshot, stale: true })
            return false
          }
          if (snapshot.data) setSnapshot({ ...snapshot, refreshing: false, stale: true })
          else setSnapshot({ ...snapshot, status: 'error', error: error.message || 'request failed', refreshing: false })
          return false
        }
      }

      function mutate(action, payload = {}) {
        const run = queue.then(async () => {
          try {
            const body = await requestJson('action', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ action, ...payload }),
            })
            if (body.data) accept(body.data, null)
            return { ok: true, result: body.result === undefined ? null : body.result }
          } catch (error) {
            return { ok: false, error: error.message || 'request failed', code: error.code || 'error' }
          }
        })
        queue = run.then(() => undefined, () => undefined)
        return run
      }

      function start() {
        if (started) return () => {}
        started = true
        void load({ silent: false })
        const tick = () => {
          if (typeof document !== 'undefined' && document.hidden) return
          void load({ silent: true })
        }
        timer = setInterval(tick, POLL_MS)
        const onFocus = () => { void load({ silent: true }) }
        const onVisible = () => { if (typeof document !== 'undefined' && !document.hidden) void load({ silent: true }) }
        if (typeof window !== 'undefined') window.addEventListener('focus', onFocus)
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible)
        return () => {
          started = false
          if (timer !== null) clearInterval(timer)
          if (typeof window !== 'undefined') window.removeEventListener('focus', onFocus)
          if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible)
        }
      }

      return { subscribe, getSnapshot, load, mutate, start }
    }

    function useWallStore(store) {
      return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    }

    /* ------------------------------------------------------------------ *
     *  Icons (stroke follows currentColor, 24-grid)
     * ------------------------------------------------------------------ */

    function Svg({ size = 16, viewBox = '0 0 24 24', stroke = 1.7, children, ...rest }) {
      return h('svg', {
        width: size, height: size, viewBox, fill: 'none', stroke: 'currentColor',
        strokeWidth: stroke, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: 'false', ...rest,
      }, children)
    }

    const IconCheck = ({ size = 16 }) => h(Svg, { size }, h('path', { d: 'M5 12.6l4.4 4.4L19 7.6' }))
    const IconPlus = ({ size = 16 }) => h(Svg, { size }, h('path', { d: 'M12 5v14M5 12h14' }))
    const IconSearch = ({ size = 16 }) => h(Svg, { size }, h('circle', { cx: 11, cy: 11, r: 7 }), h('path', { d: 'M20.5 20.5L16 16' }))
    const IconClose = ({ size = 16 }) => h(Svg, { size }, h('path', { d: 'M6 6l12 12M18 6L6 18' }))
    const IconPin = ({ size = 16, filled = false }) => h(Svg, { size }, h('path', { d: 'M9 3.5h6l-.9 5 3.4 3.2H6.5l3.4-3.2L9 3.5z', fill: filled ? 'currentColor' : 'none' }), h('path', { d: 'M12 11.7V21' }))
    const IconTrash = ({ size = 16 }) => h(Svg, { size }, h('path', { d: 'M4 7h16M9 7V4.2h6V7M6.3 7l.9 13h9.6l.9-13M10 11v5.5M14 11v5.5' }))
    const IconEdit = ({ size = 16 }) => h(Svg, { size }, h('path', { d: 'M4 20h4l10.6-10.6a2.2 2.2 0 0 0-3.1-3.1L5 17v3z' }), h('path', { d: 'M13.5 6.6l3.1 3.1' }))
    const IconUp = ({ size = 16 }) => h(Svg, { size }, h('path', { d: 'M12 19V5M6 11l6-6 6 6' }))
    const IconDown = ({ size = 16 }) => h(Svg, { size }, h('path', { d: 'M12 5v14M6 13l6 6 6-6' }))
    const IconUndo = ({ size = 16 }) => h(Svg, { size }, h('path', { d: 'M9 14.5l-4.5-4.5L9 5.5' }), h('path', { d: 'M4.5 10H14a5.2 5.2 0 0 1 0 10.4h-3' }))
    const IconDownload = ({ size = 16 }) => h(Svg, { size }, h('path', { d: 'M12 4v11M7 10.5l5 5 5-5M5 20h14' }))
    const IconUpload = ({ size = 16 }) => h(Svg, { size }, h('path', { d: 'M12 15.5V4.5M7 9l5-5 5 5M5 20h14' }))
    const IconRefresh = ({ size = 16, ...rest }) => h(Svg, { size, ...rest }, h('path', { d: 'M20 11.5a8 8 0 1 0-2.3 6' }), h('path', { d: 'M20 5v6.5h-6.5' }))
    // Monitor with a checklist: the DeskBox desktop tile this wall mirrors to.
    const IconDeskbox = ({ size = 16, ...rest }) => h(Svg, { size, ...rest },
      h('rect', { x: 3, y: 4.5, width: 18, height: 12.2, rx: 2.2 }),
      h('path', { d: 'M12 16.7v3.5M9 20.2h6' }),
      h('path', { d: 'M7.4 8.5h7.2M7.4 12h4.2' }),
      h('path', { d: 'M14.3 11.5l1.5 1.5 2.2-2.5' }))
    const IconSparkles = ({ size = 16 }) => h(Svg, { size }, h('path', { d: 'M11 3.5l1.7 4.6 4.6 1.7-4.6 1.7L11 16.1l-1.7-4.6L4.7 9.8l4.6-1.7L11 3.5z' }), h('path', { d: 'M18.5 14.5l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8.8-2.1z' }))
    const IconGrip = ({ size = 16 }) => h(Svg, { size, stroke: 0 }, [[9, 6], [15, 6], [9, 12], [15, 12], [9, 18], [15, 18]].map(([cx, cy]) => h('circle', { key: `${cx}-${cy}`, cx, cy, r: 1.5, fill: 'currentColor' })))
    const IconCalendar = ({ size = 16 }) => h(Svg, { size }, h('rect', { x: 3.5, y: 5, width: 17, height: 15.5, rx: 3.2 }), h('path', { d: 'M8 3v4M16 3v4M3.5 10h17' }))
    const IconTag = ({ size = 16 }) => h(Svg, { size }, h('path', { d: 'M20.2 13.3l-7 7-9.4-9.4V4h6.9l9.5 9.3z' }), h('circle', { cx: 7.7, cy: 7.7, r: 1.1, fill: 'currentColor', stroke: 'none' }))
    const IconTrophy = ({ size = 16 }) => h(Svg, { size }, h('path', { d: 'M8 4h8v5.2a4 4 0 0 1-8 0V4z' }), h('path', { d: 'M8 5.8H5a3.2 3.2 0 0 0 3.2 3.2M16 5.8h3a3.2 3.2 0 0 1-3.2 3.2M12 13.2v4M8.4 21h7.2M9.5 17.4h5' }))
    const IconFlame = ({ size = 16 }) => h(Svg, { size }, h('path', { d: 'M12 21c3.6 0 6-2.4 6-5.6 0-2.5-1.5-4.3-3.2-5.7-.5 1.4-1.3 2.2-2.2 2.6.3-2.9-.9-5.7-3.4-7.6.2 2.5-.8 4.1-2.1 5.6C6 11.5 6 12.6 6 15.4 6 18.6 8.4 21 12 21z' }), h('path', { d: 'M10.3 17.6c0 1.2.9 2 1.9 2s1.8-.8 1.8-2c0-.9-.6-1.5-1.2-2.1-.3.7-.8 1-1.2 1.1-.5.3-.9.6-1.3 1z' }))
    const IconSun = ({ size = 16 }) => h(Svg, { size }, h('circle', { cx: 12, cy: 12, r: 4 }), h('path', { d: 'M12 2.8v2.3M12 18.9v2.3M2.8 12h2.3M18.9 12h2.3M5.5 5.5l1.6 1.6M16.9 16.9l1.6 1.6M18.5 5.5l-1.6 1.6M7.1 16.9l-1.6 1.6' }))
    const IconList = ({ size = 16 }) => h(Svg, { size }, h('path', { d: 'M9 6.5h11M9 12h11M9 17.5h11M4.2 6.5l1 1 1.8-2M4.2 12l1 1 1.8-2M4.2 17.5l1 1 1.8-2' }))
    const IconChevronDown = ({ size = 16 }) => h(Svg, { size }, h('path', { d: 'M6 9l6 6 6-6' }))
    const IconArrowRight = ({ size = 16 }) => h(Svg, { size }, h('path', { d: 'M4.5 12h14M13 6.5l5.5 5.5-5.5 5.5' }))
    const IconInfo = ({ size = 16 }) => h(Svg, { size }, h('circle', { cx: 12, cy: 12, r: 8.5 }), h('path', { d: 'M12 11v5.5M12 7.7v.2' }))

    /** A four-point sparkle used for decoration. */
    function Sparkle({ size = 14, className = '' }) {
      return h('svg', { className, width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, focusable: 'false' },
        h('path', { d: 'M12 2.5l2.2 7.3 7.3 2.2-7.3 2.2L12 21.5l-2.2-7.3L2.5 12l7.3-2.2L12 2.5z', fill: 'currentColor' }))
    }

    /** Medal artwork: fixed decorative colours, readable in both themes. */
    const MEDAL_COLORS = {
      gold: { main: '#E7A52B', light: '#F6CE7A', deep: '#B87910' },
      silver: { main: '#A9B4C4', light: '#D8DFE8', deep: '#7C8A9C' },
      bronze: { main: '#C98252', light: '#E7B48E', deep: '#98582F' },
      none: { main: 'var(--dsw-alias-state-business-primary)', light: 'color-mix(in srgb, var(--dsw-alias-state-business-primary) 35%, var(--dsw-alias-bg-base))', deep: 'var(--dsw-alias-state-business-primary)' },
    }

    function MedalBadge({ medal = 'gold', size = 38, muted = false }) {
      const colors = MEDAL_COLORS[medal] || MEDAL_COLORS.gold
      const rawId = useId()
      const id = `tw-medal-${medal}-${String(rawId).replace(/[^a-zA-Z0-9_-]/g, '')}`
      return h('svg', { className: 'tw-medal', width: size, height: size, viewBox: '0 0 40 40', 'aria-hidden': true, focusable: 'false' },
        h('defs', null,
          h('linearGradient', { id, x1: '0', y1: '0', x2: '0', y2: '1' },
            h('stop', { offset: '0', stopColor: colors.light }),
            h('stop', { offset: '1', stopColor: colors.main }))),
        h('path', { d: 'M13.2 22.5L10.5 37l7-3.4a2 2 0 0 1 1.8 0l7 3.4-2.8-14.5z', fill: colors.deep, opacity: muted ? 0.35 : 0.9 }),
        h('circle', { cx: 20, cy: 16.5, r: 12.2, fill: `url(#${id})`, opacity: muted ? 0.45 : 1 }),
        h('circle', { cx: 20, cy: 16.5, r: 9.4, fill: 'none', stroke: 'rgba(255,255,255,0.55)', strokeWidth: 1.1 }),
        h('path', { d: 'M20 10.2l1.7 3.6 3.9.5-2.9 2.7.8 3.9-3.5-1.9-3.5 1.9.8-3.9-2.9-2.7 3.9-.5L20 10.2z', fill: muted ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.95)' }))
    }

    /* ------------------------------------------------------------------ *
     *  Styles — component-local <style> element; theme tokens only
     * ------------------------------------------------------------------ */

    const CSS = `
.tw-page, .tw-modal-root, .tw-toasts, .tw-confetti {
  --tw-gold: #D99A2B;
  --tw-blue: var(--dsw-alias-state-business-primary);
  --tw-blue-soft: color-mix(in srgb, var(--tw-blue) 13%, transparent);
  --tw-gold-soft: color-mix(in srgb, var(--tw-gold) 15%, transparent);
  --tw-accent: var(--tw-blue);
  --tw-accent-soft: var(--tw-blue-soft);
  /* Text-safe accents: mixed toward the primary label colour in light theme so
     small coloured labels keep >= 4.5:1 contrast; dark theme already passes. */
  --tw-blue-text: color-mix(in srgb, var(--tw-blue) 72%, var(--dsw-alias-label-primary));
  --tw-gold-text: color-mix(in srgb, var(--tw-gold) 55%, var(--dsw-alias-label-primary));
  --tw-warn-text: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 42%, var(--dsw-alias-label-primary));
  --tw-error-text: color-mix(in srgb, var(--dsw-alias-state-error-primary) 78%, var(--dsw-alias-label-primary));
  --tw-success-text: color-mix(in srgb, var(--dsw-alias-state-success-primary) 46%, var(--dsw-alias-label-primary));
  --tw-accent-text: var(--tw-blue-text);
  --tw-check-ink: #ffffff;
}
body[data-ds-dark-theme] .tw-page,
body[data-ds-dark-theme] .tw-modal-root,
body[data-ds-dark-theme] .tw-toasts,
body[data-ds-dark-theme] .tw-confetti {
  --tw-blue-text: var(--tw-blue);
  --tw-gold-text: var(--tw-gold);
  --tw-warn-text: var(--dsw-alias-state-warn-primary);
  --tw-error-text: var(--dsw-alias-state-error-primary);
  --tw-success-text: var(--dsw-alias-state-success-primary);
}

.tw-page {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 14px;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}

.tw-page *, .tw-page *::before, .tw-page *::after,
.tw-modal-root *, .tw-modal-root *::before, .tw-modal-root *::after { box-sizing: border-box; }

.tw-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-gutter: stable;
  background:
    radial-gradient(880px 420px at 10% -10%, color-mix(in srgb, var(--tw-blue) 9%, transparent), transparent 62%),
    radial-gradient(880px 420px at 94% -12%, color-mix(in srgb, var(--tw-gold) 11%, transparent), transparent 60%);
}

.tw-content {
  max-width: 1240px;
  margin: 0 auto;
  padding: 28px clamp(18px, 3.2vw, 40px) 40px;
  container-type: inline-size;
}
html[data-platform='darwin'] .tw-content { padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px)); }

/* ---------- Hero ---------- */

.tw-hero { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
.tw-hero-text { min-width: 0; flex: 1 1 320px; }
.tw-eyebrow { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--dsw-alias-label-tertiary); letter-spacing: .02em; }
.tw-eyebrow svg { color: var(--tw-gold); }
.tw-title { margin: 6px 0 6px; font-size: 26px; line-height: 1.28; font-weight: 600; letter-spacing: -.01em; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tw-title-spark { color: var(--tw-gold); display: inline-flex; }
.tw-subtitle { margin: 0; font-size: 13.5px; color: var(--dsw-alias-label-secondary); line-height: 1.6; }
.tw-hero-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding-top: 2px; }

.tw-quote {
  display: flex; align-items: flex-start; gap: 7px; width: fit-content; max-width: 100%;
  margin: 12px 0 16px; padding: 8px 13px 8px 11px;
  border-radius: 12px; border: 1px solid color-mix(in srgb, var(--tw-gold) 20%, transparent);
  background: color-mix(in srgb, var(--tw-gold) 8%, transparent);
  color: var(--dsw-alias-label-secondary); font-size: 12.8px; line-height: 1.55;
}
.tw-quote-mark { color: var(--tw-gold); font-size: 17px; line-height: 1.05; font-weight: 700; flex: none; }

/* ---------- Stats ---------- */

.tw-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 16px; }
.tw-stat {
  display: flex; align-items: flex-start; gap: 11px; min-width: 0;
  padding: 13px 14px; border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-card-fill);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l2) 58%, transparent);
  box-shadow: var(--dsw-shadow-lv1);
}
.tw-stat-icon {
  flex: none; width: 34px; height: 34px; border-radius: 11px; display: grid; place-items: center;
  background: color-mix(in srgb, var(--tw-blue) 11%, transparent); color: var(--tw-blue-text);
}
.tw-stat-icon.is-sun { background: color-mix(in srgb, var(--tw-gold) 15%, transparent); color: var(--tw-gold-text); }
.tw-stat-icon.is-flame { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 15%, transparent); color: var(--tw-warn-text); }
.tw-stat-icon.is-trophy { background: var(--tw-gold-soft); color: var(--tw-gold-text); }
.tw-stat-body { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.tw-stat-label { font-size: 12px; color: var(--dsw-alias-label-secondary); line-height: 1.4; }
.tw-stat-value { font-size: 22px; font-weight: 600; line-height: 1.3; letter-spacing: -.01em; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-primary); }
.tw-stat-unit { font-size: 12px; font-weight: 400; color: var(--dsw-alias-label-tertiary); margin-left: 4px; letter-spacing: 0; }
.tw-stat-hint { font-size: 11.5px; color: var(--dsw-alias-label-tertiary); line-height: 1.45; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* ---------- Toolbar ---------- */

.tw-toolbar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
.tw-search {
  flex: 1 1 260px; display: flex; align-items: center; gap: 8px; height: 38px;
  padding: 0 8px 0 12px; border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-tertiary);
  transition: border-color .15s ease, box-shadow .15s ease;
}
.tw-search:focus-within { border-color: var(--tw-blue); box-shadow: 0 0 0 3px var(--tw-blue-soft); }
.tw-search input {
  flex: 1; min-width: 0; height: 100%; border: none; outline: none; background: transparent;
  color: var(--dsw-alias-label-primary); font-size: 13.5px; font-family: inherit;
}
.tw-search input::placeholder { color: var(--dsw-alias-label-tertiary); }
.tw-search-clear { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; border: none; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-tertiary); cursor: pointer; }
.tw-search-clear:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.tw-toolbar-meta { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--dsw-alias-label-tertiary); white-space: nowrap; }
.tw-sync-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-success-primary); flex: none; }
.tw-sync-dot.is-syncing { background: var(--dsw-alias-state-warn-primary); }
.tw-sync-dot.is-error { background: var(--dsw-alias-state-error-primary); }

.tw-notice {
  display: flex; align-items: flex-start; gap: 8px; margin-bottom: 14px; padding: 9px 12px;
  border-radius: 11px; font-size: 12.5px; line-height: 1.55;
  color: var(--tw-warn-text);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 26%, transparent);
}

/* ---------- Walls ---------- */

.tw-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; align-items: start; }

.tw-wall {
  position: relative; min-width: 0; padding: 18px 18px 20px;
  border-radius: var(--dsw-radius-xl);
  background: var(--dsw-alias-card-fill);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l2) 58%, transparent);
  box-shadow: var(--dsw-shadow-lv2);
}
.tw-wall-todo {
  --tw-accent: var(--tw-blue);
  --tw-accent-soft: var(--tw-blue-soft);
  --tw-accent-text: var(--tw-blue-text);
  --tw-check-ink: #ffffff;
  background: radial-gradient(120% 70% at 0% 0%, color-mix(in srgb, var(--tw-blue) 8%, var(--dsw-alias-card-fill)) 0%, var(--dsw-alias-card-fill) 58%);
}
.tw-wall-ach {
  --tw-accent: var(--tw-gold);
  --tw-accent-soft: color-mix(in srgb, var(--tw-gold) 15%, transparent);
  --tw-accent-text: var(--tw-gold-text);
  --tw-check-ink: #231a08;
  background: radial-gradient(120% 70% at 100% 0%, color-mix(in srgb, var(--tw-gold) 11%, var(--dsw-alias-card-fill)) 0%, var(--dsw-alias-card-fill) 58%);
}

.tw-wall-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
.tw-wall-heading { display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1 1 auto; }
.tw-wall-glyph { flex: none; width: 34px; height: 34px; border-radius: 11px; display: grid; place-items: center; background: var(--tw-accent-soft); color: var(--tw-accent-text); }
.tw-wall-title { margin: 0; display: flex; align-items: center; gap: 7px; font-size: 16.5px; font-weight: 600; line-height: 1.35; letter-spacing: -.005em; }
.tw-count { display: inline-flex; align-items: center; justify-content: center; min-width: 22px; height: 20px; padding: 0 6px; border-radius: 999px; background: var(--tw-accent-soft); color: var(--tw-accent-text); font-size: 11.5px; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: 0; }
.tw-wall-sub { margin: 2px 0 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }

.tw-controls { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; margin-bottom: 11px; }
.tw-chips { display: flex; align-items: center; flex-wrap: wrap; gap: 2px; }
.tw-chip {
  display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 9px;
  border: none; border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary);
  font-size: 12px; font-family: inherit; cursor: pointer; white-space: nowrap;
  transition: background .15s ease, color .15s ease;
}
.tw-chip:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.tw-chip[aria-pressed="true"] { background: var(--tw-accent-soft); color: var(--tw-accent-text); font-weight: 500; }

.tw-select-wrap { position: relative; display: inline-flex; align-items: center; color: var(--dsw-alias-label-tertiary); }
.tw-select {
  appearance: none; -webkit-appearance: none; height: 28px; padding: 0 24px 0 9px;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; background: transparent;
  color: var(--dsw-alias-label-secondary); font-size: 12px; font-family: inherit; cursor: pointer; outline: none;
}
.tw-select:hover { background: var(--dsw-alias-interactive-bg-hover); }
.tw-select:focus-visible { outline: 2px solid var(--tw-blue); outline-offset: 1px; }
.tw-select-wrap > svg { position: absolute; right: 7px; pointer-events: none; }

/* ---------- Buttons & links ---------- */

.tw-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
  height: 32px; padding: 0 12px; border: none; border-radius: 10px;
  background: transparent; color: var(--dsw-alias-label-primary);
  font-size: 12.8px; font-weight: 500; font-family: inherit; line-height: 1; cursor: pointer; white-space: nowrap;
  transition: background .15s ease, color .15s ease, border-color .15s ease, opacity .15s ease, transform .1s ease;
}
.tw-btn:disabled { opacity: .42; cursor: not-allowed; }
.tw-btn:active:not(:disabled) { transform: translateY(.5px); }
.tw-btn-primary { background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }
.tw-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
.tw-btn-ghost { color: var(--dsw-alias-label-secondary); }
.tw-btn-ghost:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.tw-btn-soft { background: var(--tw-accent-soft); color: var(--tw-accent-text); }
.tw-btn-soft:hover:not(:disabled) { background: color-mix(in srgb, var(--tw-accent) 21%, transparent); }
.tw-btn-outline { border: 1px solid var(--dsw-alias-border-l3); background: transparent; color: var(--dsw-alias-label-primary); }
.tw-btn-outline:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.tw-btn-danger { background: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-label-primary-foreground); }
.tw-btn-danger:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 86%, var(--dsw-alias-label-primary)); }
.tw-btn-sm { height: 28px; padding: 0 10px; font-size: 12px; border-radius: 8px; }
.tw-btn-xs { height: 24px; padding: 0 8px; font-size: 11.5px; border-radius: 7px; gap: 4px; }
.tw-btn-icon { width: 32px; padding: 0; color: var(--dsw-alias-label-secondary); }
.tw-btn-icon:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.tw-spin { animation: tw-spin .85s linear infinite; }

.tw-icon-btn {
  display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0;
  border: none; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-tertiary); cursor: pointer;
  transition: background .15s ease, color .15s ease, opacity .15s ease;
}
.tw-icon-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.tw-icon-btn:disabled { opacity: .3; cursor: default; }
.tw-icon-btn.tw-danger:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-danger); color: var(--dsw-alias-state-error-primary); }
.tw-icon-btn.is-on { color: var(--tw-accent); }

.tw-linkbtn {
  display: inline-flex; align-items: center; gap: 4px; padding: 2px 5px; margin: 0;
  border: none; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-tertiary);
  font-size: 12px; font-family: inherit; line-height: 1.5; cursor: pointer;
  transition: background .15s ease, color .15s ease;
}
.tw-linkbtn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.tw-linkbtn.is-accent { color: var(--tw-accent-text); }

.tw-btn:focus-visible, .tw-chip:focus-visible, .tw-icon-btn:focus-visible, .tw-linkbtn:focus-visible,
.tw-seg-btn:focus-visible, .tw-check:focus-visible, .tw-subcheck:focus-visible, .tw-search-clear:focus-visible,
.tw-suggest-btn:focus-visible, .tw-toast-action:focus-visible, .tw-drag-handle:focus-visible {
  outline: 2px solid var(--tw-blue); outline-offset: 2px;
}

/* ---------- Add forms ---------- */

.tw-add { margin-bottom: 4px; }
.tw-add-box {
  display: flex; align-items: center; gap: 8px; padding: 5px 6px 5px 12px;
  background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px;
  transition: border-color .15s ease, box-shadow .15s ease;
}
.tw-add-box:focus-within { border-color: var(--tw-accent); box-shadow: 0 0 0 3px var(--tw-accent-soft); }
.tw-add-plus { display: inline-flex; color: var(--tw-accent); flex: none; }
.tw-add-input {
  flex: 1; min-width: 0; height: 34px; border: none; outline: none; background: transparent;
  color: var(--dsw-alias-label-primary); font-size: 13.5px; font-family: inherit; font-weight: 450;
}
.tw-add-input::placeholder { color: var(--dsw-alias-label-tertiary); font-weight: 400; }
.tw-add-toggles { display: flex; flex-wrap: wrap; gap: 2px; margin: 6px 2px 0; }
.tw-add-extra { margin-top: 8px; display: flex; flex-direction: column; gap: 9px; }
.tw-add-extra .tw-input, .tw-add-extra .tw-textarea { background: var(--dsw-alias-bg-base); }

.tw-seg { display: inline-flex; align-items: center; gap: 2px; padding: 2px; border-radius: 9px; background: var(--dsw-alias-interactive-bg-hover); width: fit-content; max-width: 100%; flex-wrap: wrap; }
.tw-seg-btn {
  display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 9px;
  border: none; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary);
  font-size: 12px; font-family: inherit; cursor: pointer; white-space: nowrap;
  transition: background .15s ease, color .15s ease;
}
.tw-seg-btn:hover { color: var(--dsw-alias-label-primary); }
.tw-seg-btn[aria-pressed="true"] { background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-weight: 500; box-shadow: var(--dsw-shadow-lv1); }
.tw-medal-dot { width: 9px; height: 9px; border-radius: 50%; flex: none; background: var(--tw-dot, var(--tw-gold)); }
.tw-medal-dot.is-none { background: transparent; border: 1.5px dashed var(--dsw-alias-label-tertiary); }

.tw-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.tw-field-label { font-size: 11.5px; font-weight: 500; color: var(--dsw-alias-label-tertiary); letter-spacing: .01em; }
.tw-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(148px, 1fr)); gap: 10px 12px; align-items: start; }
.tw-input {
  width: 100%; height: 34px; padding: 0 10px; border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary); font-size: 13px; font-family: inherit; outline: none;
  transition: border-color .15s ease, box-shadow .15s ease;
}
.tw-input::placeholder { color: var(--dsw-alias-label-tertiary); }
.tw-input:focus { border-color: var(--tw-accent); box-shadow: 0 0 0 3px var(--tw-accent-soft); }
.tw-textarea { height: auto; min-height: 76px; padding: 8px 10px; line-height: 1.65; resize: vertical; display: block; }
.tw-form-error { margin: 6px 0 0; font-size: 12px; color: var(--tw-error-text); }

/* ---------- Cards ---------- */

.tw-cards { list-style: none; margin: 13px 0 0; padding: 0; display: flex; flex-direction: column; gap: 9px; }

.tw-card {
  position: relative; padding: 12px 12px 7px 13px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l2) 72%, transparent);
  border-radius: var(--dsw-radius-lg);
  transition: border-color .15s ease, box-shadow .15s ease, background .15s ease, opacity .15s ease;
  animation: tw-rise .22s ease-out both;
}
.tw-card:hover { border-color: var(--dsw-alias-border-l3); box-shadow: var(--dsw-shadow-lv1); }
.tw-card.tw-pinned { border-left: 3px solid var(--tw-accent); padding-left: 11px; }
.tw-card.tw-focused { border-color: var(--tw-accent); box-shadow: 0 0 0 3px var(--tw-accent-soft), var(--dsw-shadow-lv1); }
.tw-card.tw-dragging { opacity: .42; }
.tw-card.tw-drag-over { border-color: var(--tw-accent); box-shadow: 0 0 0 2px var(--tw-accent-soft), var(--dsw-shadow-lv1); }
.tw-ach-card { padding: 13px 12px 7px 13px; }

.tw-todo-row, .tw-ach-row { display: flex; align-items: flex-start; gap: 10px; min-width: 0; }
.tw-todo-content, .tw-ach-content { flex: 1; min-width: 0; }

.tw-check { flex: none; width: 25px; height: 25px; margin: 0; padding: 0; border: none; background: transparent; border-radius: 50%; display: grid; place-items: center; cursor: pointer; }
.tw-check-ring {
  width: 21px; height: 21px; border-radius: 50%;
  border: 1.8px solid color-mix(in srgb, var(--tw-accent) 38%, var(--dsw-alias-border-l3));
  background: color-mix(in srgb, var(--tw-accent) 4%, transparent);
  display: grid; place-items: center; color: transparent;
  transition: border-color .15s ease, color .15s ease, background .15s ease, transform .1s ease;
}
.tw-check-ring svg { width: 12px; height: 12px; }
.tw-check:hover .tw-check-ring { border-color: var(--tw-accent-text); color: var(--tw-accent-text); background: var(--tw-accent-soft); }
.tw-check:active .tw-check-ring { transform: scale(.88); }
.tw-check.is-busy .tw-check-ring { border-color: var(--tw-accent); animation: tw-pulse 0.8s ease-in-out infinite; }

.tw-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 6px 8px; flex-wrap: wrap; }
.tw-card-title { flex: 1 1 58%; min-width: 0; margin: 0; font-size: 14px; line-height: 1.5; font-weight: 500; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.tw-badges { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; flex: none; }

.tw-badge {
  display: inline-flex; align-items: center; gap: 3px; height: 20px; padding: 0 6px; border-radius: 6px;
  font-size: 11px; font-weight: 500; line-height: 1; white-space: nowrap;
}
.tw-badge-important { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 15%, transparent); color: var(--tw-warn-text); }
.tw-badge-low { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-tertiary); }
.tw-badge-pinned { background: var(--tw-accent-soft); color: var(--tw-accent-text); }
.tw-badge-due { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-secondary); }
.tw-badge-due.tone-today { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 15%, transparent); color: var(--tw-warn-text); }
.tw-badge-due.tone-overdue { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 11%, transparent); color: var(--tw-error-text); }
.tw-badge-due.tone-soon { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent); color: var(--tw-warn-text); }

.tw-source-chip { display: inline-flex; align-items: center; gap: 3px; height: 20px; padding: 0 7px; border-radius: 999px; font-size: 11px; font-weight: 500; line-height: 1; white-space: nowrap; flex: none; }
.tw-source-todo { background: color-mix(in srgb, var(--tw-blue) 12%, transparent); color: var(--tw-blue-text); }
.tw-source-manual { background: var(--tw-accent-soft); color: var(--tw-accent-text); }

.tw-notes { margin: 6px 0 0; font-size: 12.8px; line-height: 1.65; color: var(--dsw-alias-label-secondary); white-space: pre-wrap; overflow-wrap: anywhere; }
.tw-notes.tw-clamped { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.tw-notes-toggle { margin-top: 1px; }

.tw-tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 7px; }
.tw-tag { display: inline-flex; align-items: center; height: 19px; padding: 0 6px; border-radius: 5px; background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1; }

.tw-subtasks { margin-top: 8px; }
.tw-subtasks-head { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; font-size: 11.5px; color: var(--dsw-alias-label-tertiary); }
.tw-progress { flex: 1; max-width: 130px; height: 4px; border-radius: 999px; background: var(--dsw-alias-interactive-bg-hover); overflow: hidden; }
.tw-progress > i { display: block; height: 100%; border-radius: inherit; background: var(--tw-accent); transition: width .25s ease; }
.tw-subtasks-allDone { color: var(--tw-success-text); font-weight: 500; }
.tw-subtask-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.tw-subtask { display: flex; align-items: flex-start; gap: 6px; font-size: 12.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.tw-subcheck { flex: none; width: 17px; height: 17px; margin: 1px 0 0; padding: 0; border: none; background: transparent; display: grid; place-items: center; cursor: pointer; border-radius: 5px; }
.tw-subcheck-box { width: 15px; height: 15px; border-radius: 5px; border: 1.5px solid var(--dsw-alias-border-l3); display: grid; place-items: center; color: transparent; background: transparent; transition: background .12s ease, border-color .12s ease; }
.tw-subcheck:hover .tw-subcheck-box { border-color: var(--tw-accent-text); }
.tw-subcheck[aria-checked="true"] .tw-subcheck-box { background: var(--tw-accent); border-color: var(--tw-accent); color: var(--tw-check-ink, #fff); }
.tw-subtask-text { overflow-wrap: anywhere; min-width: 0; }
.tw-subtask-text.is-done { color: var(--dsw-alias-label-tertiary); text-decoration: line-through; text-decoration-color: color-mix(in srgb, var(--dsw-alias-label-tertiary) 65%, transparent); }
.tw-subtasks-summary { display: inline-flex; align-items: center; gap: 4px; margin-top: 6px; font-size: 11.5px; color: var(--dsw-alias-label-tertiary); }

.tw-card-foot { display: flex; align-items: center; gap: 8px; margin-top: 4px; min-height: 24px; }
.tw-card-actions { display: flex; align-items: center; gap: 1px; margin-left: auto; }
.tw-drag-handle { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 24px; border-radius: 6px; color: var(--dsw-alias-label-tertiary); cursor: grab; }
.tw-drag-handle:hover { background: var(--dsw-alias-interactive-bg-hover); }
.tw-drag-handle:active { cursor: grabbing; }
.tw-drag-handle.is-off { opacity: .25; cursor: default; pointer-events: none; }
@media (hover: hover) {
  .tw-card-actions { opacity: 0; transition: opacity .15s ease; }
  .tw-card:hover .tw-card-actions, .tw-card:focus-within .tw-card-actions { opacity: 1; }
}

/* ---------- Edit forms inside cards ---------- */

.tw-edit { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.tw-edit-actions { display: flex; justify-content: flex-end; gap: 6px; margin-top: 2px; }
.tw-subtask-edit { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 5px; }
.tw-subtask-edit-row { display: flex; align-items: center; gap: 5px; }
.tw-subtask-edit-row .tw-input { height: 32px; font-size: 12.5px; }
.tw-subtask-addrow { display: flex; gap: 6px; margin-top: 6px; }
.tw-subtask-addrow .tw-input { flex: 1; height: 32px; font-size: 12.5px; }
.tw-subtask-empty { margin: 0; font-size: 12px; color: var(--dsw-alias-label-tertiary); line-height: 1.55; }

/* ---------- Focus "pick one" banner ---------- */

.tw-focus {
  display: flex; align-items: center; gap: 9px; flex-wrap: wrap;
  margin-bottom: 10px; padding: 9px 11px;
  border-radius: 12px; border: 1px solid color-mix(in srgb, var(--tw-accent) 32%, transparent);
  background: var(--tw-accent-soft);
  animation: tw-pop .24s ease-out;
}
.tw-focus-icon { flex: none; display: inline-flex; color: var(--tw-accent-text); }
.tw-focus-body { flex: 1 1 170px; min-width: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 1px 8px; }
.tw-focus-label { font-size: 11.5px; font-weight: 600; color: var(--tw-accent-text); letter-spacing: .02em; white-space: nowrap; }
.tw-focus-title { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.tw-focus-reason { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.tw-focus-actions { display: flex; gap: 3px; margin-left: auto; }

/* ---------- Empty states ---------- */

.tw-empty { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 5px; padding: 22px 10px 8px; }
.tw-empty-art { color: var(--tw-accent-text); margin-bottom: 2px; opacity: .9; }
.tw-empty-title { margin: 0; font-size: 14px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.tw-empty-body { margin: 0; max-width: 330px; font-size: 12.5px; line-height: 1.65; color: var(--dsw-alias-label-secondary); }
.tw-suggest { width: 100%; max-width: 400px; margin-top: 12px; text-align: left; }
.tw-suggest-title { margin: 0 0 6px; font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.tw-suggest-list { display: flex; flex-direction: column; gap: 6px; }
.tw-suggest-btn {
  display: flex; align-items: flex-start; gap: 8px; width: 100%; padding: 8px 10px; text-align: left;
  border: 1px dashed var(--dsw-alias-border-l2); border-radius: 10px; background: transparent; color: inherit;
  font-family: inherit; cursor: pointer; transition: border-color .15s ease, background .15s ease;
}
.tw-suggest-btn:hover { border-style: solid; border-color: var(--tw-accent); background: var(--tw-accent-soft); }
.tw-suggest-plus { flex: none; margin-top: 1px; color: var(--tw-accent-text); }
.tw-suggest-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.tw-suggest-name { font-size: 12.5px; font-weight: 500; color: var(--dsw-alias-label-primary); line-height: 1.5; }
.tw-suggest-note { font-size: 11.5px; color: var(--dsw-alias-label-tertiary); line-height: 1.5; }

/* ---------- Achievement extras: milestone + activity ---------- */

.tw-ach-extras { display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; }
.tw-meter { padding: 9px 12px 10px; border-radius: 12px; background: color-mix(in srgb, var(--dsw-alias-bg-base) 62%, transparent); border: 1px solid var(--dsw-alias-border-l1); }
.tw-meter-head { display: flex; align-items: center; justify-content: space-between; gap: 6px 10px; flex-wrap: wrap; margin-bottom: 6px; }
.tw-meter-label { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 500; color: var(--dsw-alias-label-secondary); }
.tw-meter-label svg { color: var(--tw-accent-text); }
.tw-meter-note { font-size: 11.5px; color: var(--dsw-alias-label-tertiary); }
.tw-mile-track { height: 6px; border-radius: 999px; background: var(--dsw-alias-interactive-bg-hover); overflow: hidden; }
.tw-mile-track > i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, color-mix(in srgb, var(--tw-gold) 62%, var(--dsw-alias-bg-base)), var(--tw-gold)); transition: width .35s ease; }
.tw-mile-dots { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 8px; }
.tw-mile-pill { display: inline-flex; align-items: center; gap: 3px; height: 20px; padding: 0 7px; border-radius: 999px; font-size: 10.5px; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1; background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-tertiary); }
.tw-mile-pill.is-reached { background: var(--tw-accent-soft); color: var(--tw-accent-text); }
.tw-mile-pill.is-next { background: transparent; border: 1px dashed color-mix(in srgb, var(--tw-accent) 60%, transparent); color: var(--tw-accent-text); }

.tw-activity-bars { display: flex; align-items: stretch; gap: 7px; height: 58px; }
.tw-activity-col { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 3px; height: 100%; }
.tw-bar-track { flex: 1; width: 100%; display: flex; align-items: flex-end; justify-content: center; }
.tw-bar { width: 100%; max-width: 24px; border-radius: 5px 5px 3px 3px; background: color-mix(in srgb, var(--tw-gold) 26%, var(--dsw-alias-bg-base)); transition: height .3s ease; }
.tw-bar.has-count { background: linear-gradient(180deg, color-mix(in srgb, var(--tw-gold) 72%, var(--dsw-alias-bg-base)), var(--tw-gold)); }
.tw-bar.is-today { box-shadow: 0 0 0 2px var(--tw-accent-soft); }
.tw-bar-label { font-size: 10.5px; line-height: 1.2; color: var(--dsw-alias-label-tertiary); white-space: nowrap; }
.tw-bar-label.is-today { color: var(--tw-accent-text); font-weight: 600; }

/* ---------- Footer ---------- */

.tw-footer { margin-top: 22px; display: flex; flex-direction: column; align-items: center; gap: 3px; text-align: center; font-size: 11.5px; line-height: 1.6; color: var(--dsw-alias-label-tertiary); }
.tw-path { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; overflow-wrap: anywhere; }

/* ---------- Loading / error states ---------- */

.tw-state-wrap { position: absolute; inset: 0; display: grid; place-items: center; padding: 24px; }
.tw-state { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 8px; max-width: 340px; }
.tw-spinner { width: 26px; height: 26px; border-radius: 50%; border: 2.5px solid var(--dsw-alias-border-l2); border-top-color: var(--tw-blue); animation: tw-spin .8s linear infinite; }
.tw-state-icon { width: 44px; height: 44px; border-radius: 14px; display: grid; place-items: center; background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 14%, transparent); color: var(--tw-warn-text); }
.tw-state-title { margin: 0; font-size: 15px; font-weight: 600; }
.tw-state-hint { margin: 0; font-size: 12.5px; line-height: 1.65; color: var(--dsw-alias-label-secondary); }

/* ---------- Toasts ---------- */

.tw-toasts { position: fixed; top: max(22px, var(--dsh-frame-overlay-top, 22px)); left: 50%; transform: translateX(-50%); z-index: 1300; display: flex; flex-direction: column; align-items: center; gap: 8px; width: max-content; max-width: min(580px, calc(100vw - 32px)); pointer-events: none; }
.tw-toast {
  pointer-events: auto; display: flex; align-items: center; gap: 9px; max-width: 100%;
  padding: 9px 13px; border-radius: 13px; background: var(--dsw-alias-toast-bg); color: var(--dsw-alias-toast-label);
  box-shadow: var(--dsw-shadow-lv3); font-size: 13px; line-height: 1.5; animation: tw-toast-in .22s ease-out;
}
.tw-toast-icon { flex: none; display: inline-flex; color: var(--dsw-alias-state-success-primary); }
.tw-toast-error .tw-toast-icon { color: var(--dsw-alias-state-warn-primary); }
.tw-toast-info .tw-toast-icon { color: var(--dsw-alias-toast-label); opacity: .8; }
.tw-toast-text { min-width: 0; overflow-wrap: anywhere; }
.tw-toast-action { flex: none; margin-left: 2px; padding: 3px 8px; border: none; border-radius: 7px; background: transparent; color: var(--dsw-alias-toast-action); font-size: 12.5px; font-weight: 600; font-family: inherit; cursor: pointer; }
.tw-toast-action:hover { background: color-mix(in srgb, var(--dsw-alias-toast-action) 16%, transparent); }

/* ---------- Confetti ---------- */

.tw-confetti { position: fixed; inset: 0; z-index: 1250; pointer-events: none; overflow: hidden; }
.tw-confetti-piece {
  position: absolute; top: -16px; width: 8px; height: 12px; border-radius: 2px; opacity: 0;
  background: var(--tw-color, #E7A52B);
  animation: tw-confetti-fall 1.45s cubic-bezier(.18, .62, .32, 1) forwards;
  animation-delay: var(--tw-delay, 0s);
}
.tw-confetti-piece.is-round { border-radius: 50%; width: 7px; height: 7px; }
.tw-confetti-piece.is-ribbon { width: 4px; height: 14px; }

/* ---------- Modal (portaled to body) ---------- */

.tw-modal-root { position: fixed; inset: 0; z-index: 1200; display: flex; align-items: center; justify-content: center; padding: max(24px, var(--dsh-frame-overlay-top, 24px)) 20px; font-family: inherit; }
.tw-modal-mask { position: absolute; inset: var(--dsh-frame-chrome-top, 0px) 0 0; background: var(--dsw-alias-bg-mask-1); backdrop-filter: var(--dsw-mask-blur, blur(6px)); animation: tw-fade .18s ease-out; }
.tw-modal {
  position: relative; z-index: 1; display: flex; flex-direction: column; width: min(480px, 100%); max-height: 100%; overflow: auto;
  padding: 20px 22px 18px; border-radius: var(--dsw-radius-xl);
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
  border: 0.5px solid var(--dsw-elevation-stroke-color, var(--dsw-alias-border-l3));
  box-shadow: var(--dsw-elevation-prominent, var(--dsw-shadow-lv3));
  animation: tw-modal-in .2s ease-out;
}
.tw-modal:focus { outline: none; }
.tw-modal-title { margin: 0 0 6px; font-size: 16px; font-weight: 600; line-height: 1.4; }
.tw-modal-body { margin: 0 0 12px; font-size: 12.8px; line-height: 1.65; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.tw-modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }
.tw-file-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
.tw-file-name { font-size: 12px; color: var(--dsw-alias-label-tertiary); overflow-wrap: anywhere; }
.tw-visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
.tw-radio-group { display: flex; flex-direction: column; gap: 6px; border: none; margin: 12px 0 0; padding: 0; min-width: 0; }
.tw-radio-group legend { padding: 0; margin-bottom: 2px; }
.tw-radio { display: flex; align-items: flex-start; gap: 8px; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1); cursor: pointer; font-size: 12.5px; line-height: 1.5; transition: border-color .15s ease, background .15s ease; }
.tw-radio:hover { border-color: var(--dsw-alias-border-l3); background: var(--dsw-alias-interactive-bg-hover); }
.tw-radio:has(input:checked) { border-color: color-mix(in srgb, var(--tw-blue) 55%, transparent); background: color-mix(in srgb, var(--tw-blue) 7%, transparent); }
.tw-radio input { margin: 3px 0 0; accent-color: var(--tw-blue); flex: none; }
.tw-radio-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.tw-radio-title { font-weight: 500; color: var(--dsw-alias-label-primary); }
.tw-radio-hint { font-size: 11.5px; color: var(--dsw-alias-label-tertiary); }
.tw-warn-text { margin: 7px 0 0; font-size: 12px; line-height: 1.55; color: var(--tw-error-text); }

/* ---------- Extra form / achievement bits ---------- */
.tw-form-card { display: flex; flex-direction: column; gap: 10px; margin-bottom: 12px; padding: 12px; border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-base); border: 1px solid var(--dsw-alias-border-l2); box-shadow: var(--dsw-shadow-lv1); animation: tw-pop .2s ease-out; }
.tw-form-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.tw-form-title { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.tw-form-title svg { color: var(--tw-accent-text); }
.tw-form-actions { display: flex; justify-content: flex-end; gap: 6px; margin-top: 2px; }
.tw-meter-next { margin: 6px 0 0; font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.tw-ach-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin-top: 3px; font-size: 11.5px; color: var(--dsw-alias-label-tertiary); }
.tw-ach-date { display: inline-flex; align-items: center; gap: 4px; }
.tw-file-input { font-size: 12px; color: var(--dsw-alias-label-tertiary); max-width: 100%; font-family: inherit; }
.tw-file-input::file-selector-button { margin-right: 8px; height: 28px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l3); background: transparent; color: var(--dsw-alias-label-primary); font-family: inherit; font-size: 12px; cursor: pointer; }
.tw-file-input::file-selector-button:hover { background: var(--dsw-alias-interactive-bg-hover); }
.tw-empty-small { padding: 20px 8px 8px; }
.tw-ack { display: flex; align-items: flex-start; gap: 8px; margin-top: 8px; font-size: 12.5px; line-height: 1.55; color: var(--dsw-alias-label-primary); cursor: pointer; }
.tw-ack input { flex: none; margin: 3px 0 0; accent-color: var(--dsw-alias-state-error-primary); }
.tw-suggest-btn:disabled { opacity: .55; cursor: progress; }
.tw-wall-title:focus { outline: none; }

/* ---------- Animations ---------- */

@keyframes tw-spin { to { transform: rotate(360deg); } }
@keyframes tw-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .45; } }
@keyframes tw-rise { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; } }
@keyframes tw-pop { from { opacity: 0; transform: translateY(-4px) scale(.985); } to { opacity: 1; transform: none; } }
@keyframes tw-toast-in { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: none; } }
@keyframes tw-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes tw-modal-in { from { opacity: 0; transform: translateY(8px) scale(.985); } to { opacity: 1; transform: none; } }
@keyframes tw-confetti-fall {
  0% { opacity: 1; transform: translate3d(0, 0, 0) rotate(0deg); }
  100% { opacity: 0; transform: translate3d(var(--tw-dx, 0px), var(--tw-dy, 86vh), 0) rotate(var(--tw-rot, 560deg)); }
}

/* ---------- Responsive (container = .tw-content) ---------- */

@container (max-width: 900px) {
  .tw-grid { grid-template-columns: minmax(0, 1fr); gap: 16px; }
}
@container (max-width: 720px) {
  .tw-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .tw-title { font-size: 22px; }
}
@container (max-width: 430px) {
  .tw-card-actions { flex-wrap: wrap; }
  .tw-hero-actions { width: 100%; }
}

/* ---------- Reduced motion & coarse pointers ---------- */

@media (prefers-reduced-motion: reduce) {
  .tw-page *, .tw-page *::before, .tw-page *::after,
  .tw-modal-root *, .tw-toasts *, .tw-confetti * { animation-duration: .001ms !important; animation-iteration-count: 1 !important; transition-duration: .001ms !important; }
  .tw-confetti { display: none; }
}
@media (pointer: coarse) {
  .tw-add-input, .tw-input, .tw-search input { font-size: 16px; }
  .tw-icon-btn { width: 32px; height: 32px; }
  .tw-btn { height: 36px; }
  .tw-btn-sm { height: 32px; }
  .tw-chip { height: 32px; }
  .tw-check { width: 30px; height: 30px; }
  .tw-subcheck { width: 24px; height: 24px; }
  .tw-subcheck-box { width: 18px; height: 18px; }
  .tw-search-clear { width: 32px; height: 32px; }
}
`

    /* ------------------------------------------------------------------ *
     *  Shared helpers for components
     * ------------------------------------------------------------------ */

    const cx = (...parts) => parts.filter(Boolean).join(' ')
    const WallCtx = createContext(null)
    const useWallCtx = () => useContext(WallCtx)
    const prefersReducedMotion = () => {
      try { return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
    }

    /* ------------------------------------------------------------------ *
     *  Empty-state artwork
     * ------------------------------------------------------------------ */

    function EmptyTodoArt() {
      return h('svg', { className: 'tw-empty-art', width: 136, height: 88, viewBox: '0 0 136 88', 'aria-hidden': true, focusable: 'false' },
        h('rect', { x: 22, y: 12, width: 62, height: 68, rx: 12, fill: 'color-mix(in srgb, var(--tw-blue) 10%, transparent)', stroke: 'currentColor', strokeOpacity: .28, strokeWidth: 1.5, transform: 'rotate(-7 53 46)' }),
        h('rect', { x: 44, y: 11, width: 62, height: 68, rx: 12, fill: 'var(--dsw-alias-bg-base)', stroke: 'currentColor', strokeOpacity: .45, strokeWidth: 1.6 }),
        h('circle', { cx: 58, cy: 30, r: 6, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6 }),
        h('path', { d: 'M55.4 30.2l1.9 1.9 3.3-3.6', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('rect', { x: 70, y: 26, width: 24, height: 5, rx: 2.5, fill: 'currentColor', opacity: .26 }),
        h('circle', { cx: 58, cy: 47, r: 6, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, opacity: .55 }),
        h('rect', { x: 70, y: 43, width: 20, height: 5, rx: 2.5, fill: 'currentColor', opacity: .2 }),
        h('circle', { cx: 58, cy: 64, r: 6, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, opacity: .32 }),
        h('rect', { x: 70, y: 60, width: 15, height: 5, rx: 2.5, fill: 'currentColor', opacity: .14 }),
        h('path', { d: 'M112 16l1.7 4.6 4.6 1.7-4.6 1.7-1.7 4.6-1.7-4.6-4.6-1.7 4.6-1.7 1.7-4.6z', fill: 'var(--tw-gold)', opacity: .9 }),
        h('circle', { cx: 114, cy: 38, r: 2, fill: 'var(--tw-gold)', opacity: .55 }),
      )
    }

    function EmptyAchArt() {
      return h('svg', { className: 'tw-empty-art', width: 136, height: 88, viewBox: '0 0 136 88', 'aria-hidden': true, focusable: 'false' },
        h('circle', { cx: 68, cy: 40, r: 26, fill: 'color-mix(in srgb, var(--tw-gold) 10%, transparent)', stroke: 'currentColor', strokeOpacity: .3, strokeWidth: 1.6, strokeDasharray: '3 5' }),
        h('path', { d: 'M58 56.5L52 82l12-6.2a2 2 0 0 1 1.8 0L78 82l-6-25.5z', fill: 'currentColor', opacity: .28 }),
        h('circle', { cx: 68, cy: 40, r: 22, fill: 'var(--dsw-alias-bg-base)', stroke: 'currentColor', strokeWidth: 1.8 }),
        h('path', { d: 'M68 27.5l3.8 7.9 8.7 1.2-6.3 6 1.5 8.6L68 46.9l-7.7 4.3 1.5-8.6-6.3-6 8.7-1.2L68 27.5z', fill: 'var(--tw-gold)', opacity: .9 }),
        h('path', { d: 'M24 22l1.3 3.5 3.5 1.3-3.5 1.3L24 31.6l-1.3-3.5-3.5-1.3 3.5-1.3L24 22z', fill: 'var(--tw-gold)', opacity: .55 }),
        h('path', { d: 'M111 52l1.2 3.2 3.2 1.2-3.2 1.2-1.2 3.2-1.2-3.2-3.2-1.2 3.2-1.2 1.2-3.2z', fill: 'var(--tw-gold)', opacity: .7 }),
        h('circle', { cx: 108, cy: 26, r: 2.2, fill: 'currentColor', opacity: .2 }),
      )
    }

    /* ------------------------------------------------------------------ *
     *  Toasts & confetti
     * ------------------------------------------------------------------ */

    function Toasts({ toasts, onDismiss }) {
      // The live region stays mounted even while empty, so assistive tech is
      // already observing it when the first toast arrives.
      return h('div', { className: 'tw-toasts', role: 'region', 'aria-live': 'polite' },
        toasts.map((toast) => h('div', { key: toast.id, className: `tw-toast tw-toast-${toast.tone || 'success'}` },
          h('span', { className: 'tw-toast-icon', 'aria-hidden': true }, toast.tone === 'success' ? h(IconCheck, { size: 15 }) : h(IconInfo, { size: 15 })),
          h('span', { className: 'tw-toast-text' }, toast.text),
          toast.action
            ? h('button', { type: 'button', className: 'tw-toast-action', onClick: () => { onDismiss(toast.id); toast.action.onClick() } }, toast.action.label)
            : null,
        )))
    }

    const CONFETTI_COLORS = ['#E7A52B', '#F2C14E', '#4D93F8', '#7AC5FF', '#3FB950', '#F06A6A', '#C79BFF']

    function Confetti({ bursts }) {
      if (bursts.length === 0) return null
      return h('div', { className: 'tw-confetti', 'aria-hidden': true },
        bursts.map((burst) => h('div', { key: burst, className: 'tw-confetti-rain' },
          Array.from({ length: 30 }, (_, i) => {
            const shape = i % 3
            return h('span', {
              key: i,
              className: cx('tw-confetti-piece', shape === 0 ? 'is-round' : shape === 1 ? 'is-ribbon' : ''),
              style: {
                left: `${10 + seededRandom(i * 3.1 + burst * 17.3) * 80}%`,
                '--tw-dx': `${Math.round((seededRandom(i * 7.7 + burst * 3.1) - 0.5) * 260)}px`,
                '--tw-dy': `${Math.round(58 + seededRandom(i * 5.3 + burst) * 38)}vh`,
                '--tw-rot': `${Math.round((seededRandom(i * 2.3 + burst * 9) - 0.5) * 1080)}deg`,
                '--tw-delay': `${(seededRandom(i * 11.1 + burst * 5) * 0.16).toFixed(3)}s`,
                '--tw-color': CONFETTI_COLORS[i % CONFETTI_COLORS.length],
              },
            })
          }),
        )),
      )
    }

    /* ------------------------------------------------------------------ *
     *  Modal primitives
     * ------------------------------------------------------------------ */

    function useModalFocus(dialogRef, onClose) {
      const closeRef = useRef(onClose)
      closeRef.current = onClose
      useEffect(() => {
        const previous = typeof document !== 'undefined' ? document.activeElement : null
        const timer = setTimeout(() => {
          const node = dialogRef.current
          if (!node) return
          const target = node.querySelector('[data-autofocus]') || node
          try { target.focus() } catch { /* noop */ }
        }, 30)
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            closeRef.current()
            return
          }
          if (event.key !== 'Tab') return
          const node = dialogRef.current
          if (!node) return
          const items = Array.from(node.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
          if (items.length === 0) {
            event.preventDefault()
            node.focus()
            return
          }
          const first = items[0]
          const last = items[items.length - 1]
          if (event.shiftKey && (document.activeElement === first || document.activeElement === node)) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
          clearTimeout(timer)
          document.removeEventListener('keydown', onKeyDown, true)
          if (previous && typeof previous.focus === 'function') {
            try { previous.focus() } catch { /* noop */ }
          }
        }
      }, [dialogRef])
    }

    function ModalShell({ titleId, onClose, dialogRef, children }) {
      return ReactDOM.createPortal(
        h('div', { className: 'tw-modal-root' },
          h('div', { className: 'tw-modal-mask', 'aria-hidden': true, onClick: onClose }),
          h('div', {
            className: 'tw-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId,
            tabIndex: -1, ref: dialogRef,
            onMouseDown: (event) => { if (event.target === event.currentTarget) event.preventDefault() },
          }, children),
        ),
        document.body,
      )
    }

    function ConfirmDialog({ title, body, confirmLabel, cancelLabel, tone, onConfirm, onClose }) {
      const dialogRef = useRef(null)
      const [busy, setBusy] = useState(false)
      const titleId = useId()
      useModalFocus(dialogRef, () => { if (!busy) onClose() })
      const confirm = async () => {
        if (busy) return
        setBusy(true)
        try { await onConfirm() } finally { setBusy(false); onClose() }
      }
      return h(ModalShell, { titleId, onClose: () => { if (!busy) onClose() }, dialogRef },
        h('h2', { className: 'tw-modal-title', id: titleId }, title),
        h('p', { className: 'tw-modal-body' }, body),
        h('div', { className: 'tw-modal-actions' },
          h('button', { type: 'button', className: 'tw-btn tw-btn-ghost tw-btn-outline', 'data-autofocus': true, disabled: busy, onClick: onClose }, cancelLabel),
          h('button', { type: 'button', className: cx('tw-btn', tone === 'danger' ? 'tw-btn-danger' : 'tw-btn-primary'), disabled: busy, onClick: confirm }, confirmLabel),
        ))
    }

    function ImportDialog({ tr, actions, onClose }) {
      const dialogRef = useRef(null)
      const titleId = useId()
      const [text, setText] = useState('')
      const [fileName, setFileName] = useState('')
      const [mode, setMode] = useState('merge')
      const [replaceAck, setReplaceAck] = useState(false)
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      useModalFocus(dialogRef, () => { if (!busy) onClose() })

      const onFile = async (event) => {
        const file = event.target.files && event.target.files[0]
        event.target.value = ''
        if (!file) return
        setFileName(file.name)
        setError('')
        try {
          const content = await file.text()
          setText(content)
        } catch {
          setError(tr('import.invalid'))
        }
      }

      const submit = async () => {
        if (busy) return
        const raw = text.trim()
        if (raw === '') { setError(tr('import.empty')); return }
        let parsed
        try { parsed = JSON.parse(raw) } catch { setError(tr('import.invalid')); return }
        const source = parsed !== null && typeof parsed === 'object'
          ? (parsed.data !== null && typeof parsed.data === 'object' && !Array.isArray(parsed.data) ? parsed.data : parsed)
          : null
        const hasTitled = (list) => Array.isArray(list) && list.some((item) => item !== null && typeof item === 'object' && typeof item.title === 'string' && item.title.trim() !== '')
        if (source === null || (!hasTitled(source.todos) && !hasTitled(source.achievements))) {
          setError(tr('import.noValid'))
          return
        }
        setBusy(true)
        setError('')
        const res = await actions.importData(parsed, mode)
        setBusy(false)
        if (res.ok) onClose()
        else setError(actions.errorText(res))
      }

      return h(ModalShell, { titleId, onClose: () => { if (!busy) onClose() }, dialogRef },
        h('h2', { className: 'tw-modal-title', id: titleId }, tr('import.title')),
        h('p', { className: 'tw-modal-body' }, tr('import.body')),
        h('div', { className: 'tw-file-row' },
          h('input', {
            type: 'file', className: 'tw-file-input', accept: '.json,application/json',
            'aria-label': tr('import.file'), onChange: onFile,
          }),
          fileName ? h('span', { className: 'tw-file-name' }, fileName) : null,
        ),
        h('label', { className: 'tw-field' },
          h('span', { className: 'tw-field-label' }, tr('import.pasteLabel')),
          h('textarea', {
            className: 'tw-input tw-textarea', rows: 4, value: text, spellCheck: false,
            placeholder: tr('import.pastePlaceholder'), 'aria-label': tr('import.pasteLabel'),
            onChange: (event) => { setText(event.target.value); if (error) setError('') },
          }),
        ),
        h('fieldset', { className: 'tw-radio-group' },
          h('legend', { className: 'tw-field-label' }, tr('import.mode')),
          h('label', { className: 'tw-radio' },
            h('input', { type: 'radio', name: 'tw-import-mode', value: 'merge', checked: mode === 'merge', onChange: () => { setMode('merge'); setReplaceAck(false) } }),
            h('span', { className: 'tw-radio-text' },
              h('span', { className: 'tw-radio-title' }, tr('import.modeMerge')),
              h('span', { className: 'tw-radio-hint' }, tr('import.modeMergeHint')),
            ),
          ),
          h('label', { className: 'tw-radio' },
            h('input', { type: 'radio', name: 'tw-import-mode', value: 'replace', checked: mode === 'replace', onChange: () => setMode('replace') }),
            h('span', { className: 'tw-radio-text' },
              h('span', { className: 'tw-radio-title' }, tr('import.modeReplace')),
              h('span', { className: 'tw-radio-hint' }, tr('import.modeReplaceHint')),
            ),
          ),
        ),
        mode === 'replace' ? h('p', { className: 'tw-warn-text', role: 'alert' }, tr('import.replaceWarn')) : null,
        mode === 'replace'
          ? h('label', { className: 'tw-ack' },
            h('input', { type: 'checkbox', checked: replaceAck, onChange: (event) => setReplaceAck(event.target.checked) }),
            h('span', null, tr('import.replaceAck')))
          : null,
        error ? h('p', { className: 'tw-form-error', role: 'alert' }, error) : null,
        h('div', { className: 'tw-modal-actions' },
          h('button', { type: 'button', className: 'tw-btn tw-btn-ghost tw-btn-outline', disabled: busy, onClick: onClose }, tr('import.cancel')),
          h('button', { type: 'button', className: cx('tw-btn', mode === 'replace' ? 'tw-btn-danger' : 'tw-btn-primary'), disabled: busy || text.trim() === '' || (mode === 'replace' && !replaceAck), onClick: submit }, busy ? tr('edit.saving') : tr('import.submit')),
        ))
    }

    /* ------------------------------------------------------------------ *
     *  Small form controls
     * ------------------------------------------------------------------ */

    function PrioritySeg({ value, onChange, label }) {
      const { tr } = useWallCtx()
      return h('div', { className: 'tw-seg', role: 'group', 'aria-label': label },
        [['low', 'priority.low'], ['normal', 'priority.normal'], ['high', 'priority.high']].map(([val, key]) =>
          h('button', { key: val, type: 'button', className: 'tw-seg-btn', 'aria-pressed': value === val, onClick: () => onChange(val) }, tr(key))))
    }

    function MedalSeg({ value, onChange, label }) {
      const { tr } = useWallCtx()
      return h('div', { className: 'tw-seg', role: 'group', 'aria-label': label },
        [['gold', 'medal.gold'], ['silver', 'medal.silver'], ['bronze', 'medal.bronze'], ['none', 'medal.none']].map(([val, key]) =>
          h('button', { key: val, type: 'button', className: 'tw-seg-btn', 'aria-pressed': value === val, onClick: () => onChange(val) },
            h('span', { className: cx('tw-medal-dot', val === 'none' && 'is-none'), 'aria-hidden': true, style: { '--tw-dot': MEDAL_COLORS[val].main } }), tr(key))))
    }

    function NoteText({ text }) {
      const { tr } = useWallCtx()
      const [open, setOpen] = useState(false)
      const notesId = useId()
      const value = String(text || '')
      if (value === '') return null
      const long = value.length > 72 || value.split('\n').length > 2
      const clamped = long && !open
      return h('div', null,
        h('p', { id: notesId, className: cx('tw-notes', clamped && 'tw-clamped') }, value),
        long
          ? h('div', { className: 'tw-notes-toggle' },
            h('button', { type: 'button', className: 'tw-linkbtn', 'aria-expanded': open, 'aria-controls': notesId, onClick: () => setOpen((v) => !v) }, open ? tr('todo.notesCollapse') : tr('todo.notesExpand')))
          : null,
      )
    }

    function SubtaskEditor({ subtasks, onChange }) {
      const { tr } = useWallCtx()
      const [newText, setNewText] = useState('')
      const add = () => {
        const text = newText.trim()
        if (text === '') return
        onChange([...subtasks, { id: `s-${Math.random().toString(36).slice(2, 10)}`, text, done: false }])
        setNewText('')
      }
      return h('div', { className: 'tw-field' },
        h('span', { className: 'tw-field-label' }, tr('edit.subtasksLabel')),
        subtasks.length === 0 ? h('p', { className: 'tw-subtask-empty' }, tr('edit.subtaskEmpty')) : null,
        subtasks.length > 0
          ? h('ul', { className: 'tw-subtask-edit' }, subtasks.map((sub, index) => h('li', { key: sub.id, className: 'tw-subtask-edit-row' },
            h('button', {
              type: 'button', role: 'checkbox', className: 'tw-subcheck', 'aria-checked': sub.done ? 'true' : 'false',
              'aria-label': tr('todo.subtasks.toggle', { text: sub.text || '…' }),
              onClick: () => onChange(subtasks.map((x, i) => (i === index ? { ...x, done: !x.done } : x))),
            }, h('span', { className: 'tw-subcheck-box', 'aria-hidden': true }, h(IconCheck, { size: 10 }))),
            h('input', {
              className: 'tw-input', type: 'text', value: sub.text, maxLength: 200,
              'aria-label': tr('edit.subtasksLabel'), placeholder: tr('edit.subtaskPlaceholder'),
              onChange: (event) => onChange(subtasks.map((x, i) => (i === index ? { ...x, text: event.target.value } : x))),
            }),
            h('button', {
              type: 'button', className: 'tw-icon-btn tw-danger',
              title: tr('edit.subtaskRemove', { text: sub.text || '…' }), 'aria-label': tr('edit.subtaskRemove', { text: sub.text || '…' }),
              onClick: () => onChange(subtasks.filter((_, i) => i !== index)),
            }, h(IconClose, { size: 13 })),
          )))
          : null,
        h('div', { className: 'tw-subtask-addrow' },
          h('input', {
            className: 'tw-input', type: 'text', value: newText, maxLength: 200,
            placeholder: tr('edit.subtaskPlaceholder'), 'aria-label': tr('edit.subtaskPlaceholder'),
            onChange: (event) => setNewText(event.target.value),
            onKeyDown: (event) => {
              if (event.key !== 'Enter') return
              if (isImeComposing(event)) return
              event.preventDefault()
              add()
            },
          }),
          h('button', { type: 'button', className: 'tw-btn tw-btn-outline tw-btn-sm', onClick: add, disabled: newText.trim() === '' }, h(IconPlus, { size: 13 }), tr('edit.subtaskAdd')),
        ),
      )
    }

    /* ------------------------------------------------------------------ *
     *  Add forms
     * ------------------------------------------------------------------ */

    function TodoAddForm() {
      const { tr, actions } = useWallCtx()
      const [title, setTitle] = useState('')
      const [notes, setNotes] = useState('')
      const [detailsOpen, setDetailsOpen] = useState(false)
      const [optionsOpen, setOptionsOpen] = useState(false)
      const [priority, setPriority] = useState('normal')
      const [dueAt, setDueAt] = useState('')
      const [tags, setTags] = useState('')
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const inputRef = useRef(null)

      const submit = async (event) => {
        if (event) event.preventDefault()
        if (busy) return
        const clean = title.trim()
        if (clean === '') {
          setError(tr('todo.add.emptyError'))
          if (inputRef.current) inputRef.current.focus()
          return
        }
        setBusy(true)
        setError('')
        const submitted = { title: clean, notes, priority, dueAt, tagsText: tags }
        const res = await actions.addTodo({ title: clean, notes, priority, dueAt, tags: splitTags(tags), subtasks: [] })
        setBusy(false)
        if (res.ok) {
          // Only clear the fields that still hold what was just submitted, so text
          // typed for the next item while the request was in flight is never lost.
          setTitle((cur) => (cur === submitted.title ? '' : cur))
          setNotes((cur) => (cur === submitted.notes ? '' : cur))
          setPriority((cur) => (cur === submitted.priority ? 'normal' : cur))
          setDueAt((cur) => (cur === submitted.dueAt ? '' : cur))
          setTags((cur) => (cur === submitted.tagsText ? '' : cur))
          if (inputRef.current) inputRef.current.focus()
        } else {
          setError(actions.errorText(res))
        }
      }

      return h('form', { className: 'tw-add', onSubmit: submit, noValidate: true },
        h('div', { className: 'tw-add-box' },
          h('span', { className: 'tw-add-plus', 'aria-hidden': true }, h(IconPlus, { size: 16 })),
          h('input', {
            id: 'tw-todo-add-input', ref: inputRef, className: 'tw-add-input', type: 'text', value: title, maxLength: TITLE_MAX,
            placeholder: tr('todo.add.placeholder'), 'aria-label': tr('todo.add.titleAria'),
            autoComplete: 'off', onKeyDown: guardImeEnter,
            onChange: (event) => { setTitle(event.target.value); if (error) setError('') },
          }),
          h('button', { type: 'submit', className: 'tw-btn tw-btn-primary tw-btn-sm', disabled: busy || title.trim() === '' }, busy ? tr('edit.saving') : tr('todo.add.submit')),
        ),
        h('div', { className: 'tw-add-toggles' },
          h('button', { type: 'button', className: 'tw-linkbtn', 'aria-expanded': detailsOpen, onClick: () => setDetailsOpen((v) => !v) },
            h(IconEdit, { size: 13 }), detailsOpen ? tr('todo.add.hideDetails') : tr('todo.add.details')),
          h('button', { type: 'button', className: 'tw-linkbtn', 'aria-expanded': optionsOpen, onClick: () => setOptionsOpen((v) => !v) },
            h(IconTag, { size: 13 }), optionsOpen ? tr('todo.add.hideOptions') : tr('todo.add.options')),
        ),
        detailsOpen
          ? h('div', { className: 'tw-add-extra' },
            h('textarea', {
              className: 'tw-input tw-textarea', value: notes, maxLength: NOTES_MAX, rows: 3,
            placeholder: tr('todo.add.notesPlaceholder'), 'aria-label': tr('todo.add.notesAria'),
              onChange: (event) => setNotes(event.target.value),
              onKeyDown: (event) => {
                if (!((event.ctrlKey || event.metaKey) && event.key === 'Enter')) return
                if (isImeComposing(event)) return
                submit(event)
              },
            }))
          : null,
        optionsOpen
          ? h('div', { className: 'tw-add-extra' },
            h('div', { className: 'tw-fields' },
              h('div', { className: 'tw-field' },
                h('span', { className: 'tw-field-label' }, tr('todo.add.priorityLabel')),
                h(PrioritySeg, { value: priority, onChange: setPriority, label: tr('todo.add.priorityLabel') })),
              h('label', { className: 'tw-field' },
                h('span', { className: 'tw-field-label' }, tr('todo.add.dueLabel')),
                h('input', { className: 'tw-input', type: 'date', value: dueAt, 'aria-label': tr('todo.add.dueLabel'), onChange: (event) => setDueAt(event.target.value) })),
              h('label', { className: 'tw-field' },
                h('span', { className: 'tw-field-label' }, tr('todo.add.tagsLabel')),
                h('input', { className: 'tw-input', type: 'text', value: tags, placeholder: tr('todo.add.tagsPlaceholder'), 'aria-label': tr('todo.add.tagsLabel'), autoComplete: 'off', onKeyDown: guardImeEnter, onChange: (event) => setTags(event.target.value) })),
            ))
          : null,
        error ? h('p', { className: 'tw-form-error', role: 'alert' }, error) : null,
      )
    }

    function AchAddForm({ open, onOpenChange }) {
      const { tr, actions } = useWallCtx()
      const [title, setTitle] = useState('')
      const [notes, setNotes] = useState('')
      const [date, setDate] = useState(todayStr())
      const [medal, setMedal] = useState('gold')
      const [tags, setTags] = useState('')
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const titleRef = useRef(null)

      // Opening the form (from the achievement-wall header) resets the date and focuses the title.
      useEffect(() => {
        if (!open) return undefined
        setDate(todayStr())
        setError('')
        const timer = setTimeout(() => { if (titleRef.current) titleRef.current.focus() }, 40)
        return () => clearTimeout(timer)
      }, [open])

      const closeForm = () => {
        if (busy) return
        onOpenChange(false)
        setError('')
        setTitle('')
        setNotes('')
        setTags('')
        setMedal('gold')
        setDate(todayStr())
      }
      const submit = async (event) => {
        if (event) event.preventDefault()
        if (busy) return
        const clean = title.trim()
        if (clean === '') { setError(tr('ach.add.emptyError')); if (titleRef.current) titleRef.current.focus(); return }
        if (!parseDate(date)) { setError(tr('edit.dateError')); return }
        setBusy(true)
        setError('')
        const submitted = { title: clean, notes, date, medal, tagsText: tags }
        const res = await actions.addAchievement({ title: clean, notes, date, medal, tags: splitTags(tags) })
        setBusy(false)
        if (res.ok) {
          const unchangedTitle = title === submitted.title
          setTitle((cur) => (cur === submitted.title ? '' : cur))
          setNotes((cur) => (cur === submitted.notes ? '' : cur))
          setTags((cur) => (cur === submitted.tagsText ? '' : cur))
          setMedal((cur) => (cur === submitted.medal ? 'gold' : cur))
          setDate((cur) => (cur === submitted.date ? todayStr() : cur))
          if (unchangedTitle) {
            onOpenChange(false)
            setTimeout(() => focusElementById('tw-ach-wall-title'), 40)
          } else if (titleRef.current) {
            titleRef.current.focus()
          }
        } else {
          setError(actions.errorText(res))
        }
      }

      if (!open) return null

      return h('form', { id: 'tw-ach-add-form', className: 'tw-form-card', onSubmit: submit, noValidate: true },
        h('div', { className: 'tw-form-head' },
          h('span', { className: 'tw-form-title' }, h(IconTrophy, { size: 15 }), tr('ach.add.open')),
        ),
        h('label', { className: 'tw-field' },
          h('span', { className: 'tw-field-label' }, tr('edit.titleLabel')),
          h('input', {
            ref: titleRef, className: 'tw-input', type: 'text', value: title, maxLength: TITLE_MAX,
            placeholder: tr('ach.add.titlePlaceholder'), 'aria-label': tr('ach.add.titleAria'), autoComplete: 'off',
            onKeyDown: guardImeEnter,
            onChange: (event) => { setTitle(event.target.value); if (error) setError('') },
          }),
        ),
        h('label', { className: 'tw-field' },
          h('span', { className: 'tw-field-label' }, tr('edit.notesLabel')),
          h('textarea', {
            className: 'tw-input tw-textarea', value: notes, maxLength: NOTES_MAX, rows: 3,
            placeholder: tr('ach.add.notesPlaceholder'), 'aria-label': tr('ach.add.notesAria'),
            onChange: (event) => setNotes(event.target.value),
          }),
        ),
        h('div', { className: 'tw-fields' },
          h('label', { className: 'tw-field' },
            h('span', { className: 'tw-field-label' }, tr('ach.add.dateLabel')),
            h('input', { className: 'tw-input', type: 'date', value: date, 'aria-label': tr('ach.add.dateLabel'), onChange: (event) => setDate(event.target.value) })),
          h('label', { className: 'tw-field' },
            h('span', { className: 'tw-field-label' }, tr('ach.add.tagsLabel')),
            h('input', { className: 'tw-input', type: 'text', value: tags, placeholder: tr('ach.add.tagsPlaceholder'), 'aria-label': tr('ach.add.tagsLabel'), autoComplete: 'off', onKeyDown: guardImeEnter, onChange: (event) => setTags(event.target.value) })),
        ),
        h('div', { className: 'tw-field' },
          h('span', { className: 'tw-field-label' }, tr('ach.add.medalLabel')),
          h(MedalSeg, { value: medal, onChange: setMedal, label: tr('ach.add.medalLabel') }),
        ),
        error ? h('p', { className: 'tw-form-error', role: 'alert' }, error) : null,
        h('div', { className: 'tw-form-actions' },
          h('button', { type: 'button', className: 'tw-btn tw-btn-ghost tw-btn-sm', onClick: closeForm, disabled: busy }, tr('ach.add.cancel')),
          h('button', { type: 'submit', className: 'tw-btn tw-btn-primary tw-btn-sm', disabled: busy || title.trim() === '' }, busy ? tr('edit.saving') : tr('ach.add.submit')),
        ),
      )
    }

    /* ------------------------------------------------------------------ *
     *  Edit forms (inside a card, replacing its normal body)
     * ------------------------------------------------------------------ */

    function TodoEditForm({ todo, onDone }) {
      const { tr, actions } = useWallCtx()
      const draftKey = `todo:${todo.id}`
      const initial = loadEditDraft(draftKey)
      const [title, setTitle] = useState(initial && typeof initial.title === 'string' ? initial.title : todo.title)
      const [notes, setNotes] = useState(initial && typeof initial.notes === 'string' ? initial.notes : (todo.notes || ''))
      const [priority, setPriority] = useState(initial && initial.priority ? initial.priority : (todo.priority || 'normal'))
      const [dueAt, setDueAt] = useState(initial && typeof initial.dueAt === 'string' ? initial.dueAt : (todo.dueAt || ''))
      const [tagsText, setTagsText] = useState(initial && typeof initial.tagsText === 'string' ? initial.tagsText : (todo.tags || []).join(', '))
      const [subtasks, setSubtasks] = useState(() => (initial && Array.isArray(initial.subtasks)
        ? initial.subtasks.map((s) => ({ ...s }))
        : (todo.subtasks || []).map((s) => ({ id: s.id, text: s.text, done: !!s.done }))))
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const titleRef = useRef(null)
      useEffect(() => {
        if (titleRef.current) {
          titleRef.current.focus()
          try { titleRef.current.setSelectionRange(titleRef.current.value.length, titleRef.current.value.length) } catch { /* noop */ }
        }
      }, [])
      useEffect(() => {
        saveEditDraft(draftKey, { title, notes, priority, dueAt, tagsText, subtasks })
      }, [draftKey, title, notes, priority, dueAt, tagsText, subtasks])

      const save = async (event) => {
        if (event) event.preventDefault()
        if (busy) return
        const clean = title.trim()
        if (clean === '') { setError(tr('edit.titleEmptyError')); if (titleRef.current) titleRef.current.focus(); return }
        setBusy(true)
        setError('')
        const res = await actions.updateTodo(todo.id, {
          title: clean, notes, priority, dueAt: dueAt || '', tags: splitTags(tagsText),
          subtasks: subtasks.map((s) => ({ id: s.id, text: s.text.trim(), done: !!s.done })).filter((s) => s.text !== ''),
        })
        setBusy(false)
        if (res.ok) {
          clearEditDraft(draftKey)
          onDone()
          setTimeout(() => focusElementById(`tw-todo-edit-btn-${todo.id}`), 60)
        } else {
          setError(actions.errorText(res))
        }
      }

      return h('form', { className: 'tw-edit', onSubmit: save, noValidate: true },
        h('label', { className: 'tw-field' },
          h('span', { className: 'tw-field-label' }, tr('edit.titleLabel')),
          h('input', {
            ref: titleRef, className: 'tw-input', type: 'text', value: title, maxLength: TITLE_MAX,
            'aria-label': tr('edit.titleLabel'), autoComplete: 'off', onKeyDown: guardImeEnter,
            onChange: (event) => { setTitle(event.target.value); if (error) setError('') },
          }),
        ),
        h('label', { className: 'tw-field' },
          h('span', { className: 'tw-field-label' }, tr('edit.notesLabel')),
          h('textarea', {
            className: 'tw-input tw-textarea', value: notes, maxLength: NOTES_MAX, rows: 4,
            placeholder: tr('edit.notesPlaceholder'), 'aria-label': tr('edit.notesLabel'),
            onChange: (event) => setNotes(event.target.value),
          }),
        ),
        h('div', { className: 'tw-fields' },
          h('div', { className: 'tw-field' },
            h('span', { className: 'tw-field-label' }, tr('edit.priorityLabel')),
            h(PrioritySeg, { value: priority, onChange: setPriority, label: tr('edit.priorityLabel') })),
          h('label', { className: 'tw-field' },
            h('span', { className: 'tw-field-label' }, tr('edit.dueLabel')),
            h('input', { className: 'tw-input', type: 'date', value: dueAt, 'aria-label': tr('edit.dueLabel'), onChange: (event) => setDueAt(event.target.value) })),
          h('label', { className: 'tw-field' },
            h('span', { className: 'tw-field-label' }, tr('edit.tagsLabel')),
            h('input', { className: 'tw-input', type: 'text', value: tagsText, placeholder: tr('edit.tagsPlaceholder'), 'aria-label': tr('edit.tagsLabel'), autoComplete: 'off', onKeyDown: guardImeEnter, onChange: (event) => setTagsText(event.target.value) })),
        ),
        h(SubtaskEditor, { subtasks, onChange: setSubtasks }),
        error ? h('p', { className: 'tw-form-error', role: 'alert' }, error) : null,
        h('div', { className: 'tw-edit-actions' },
          h('button', { type: 'button', className: 'tw-btn tw-btn-ghost tw-btn-outline tw-btn-sm', onClick: () => { clearEditDraft(draftKey); onDone(); setTimeout(() => focusElementById(`tw-todo-edit-btn-${todo.id}`), 60) }, disabled: busy }, tr('edit.cancel')),
          h('button', { type: 'submit', className: 'tw-btn tw-btn-primary tw-btn-sm', disabled: busy || title.trim() === '' }, busy ? tr('edit.saving') : tr('edit.save')),
        ),
      )
    }

    function AchEditForm({ achievement, onDone }) {
      const { tr, actions } = useWallCtx()
      const draftKey = `ach:${achievement.id}`
      const initial = loadEditDraft(draftKey)
      const [title, setTitle] = useState(initial && typeof initial.title === 'string' ? initial.title : achievement.title)
      const [notes, setNotes] = useState(initial && typeof initial.notes === 'string' ? initial.notes : (achievement.notes || ''))
      const [date, setDate] = useState(initial && typeof initial.date === 'string' ? initial.date : (achievement.date || todayStr()))
      const [medal, setMedal] = useState(initial && initial.medal ? initial.medal : (achievement.medal || 'gold'))
      const [tagsText, setTagsText] = useState(initial && typeof initial.tagsText === 'string' ? initial.tagsText : (achievement.tags || []).join(', '))
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const titleRef = useRef(null)
      useEffect(() => {
        if (titleRef.current) {
          titleRef.current.focus()
          try { titleRef.current.setSelectionRange(titleRef.current.value.length, titleRef.current.value.length) } catch { /* noop */ }
        }
      }, [])
      useEffect(() => {
        saveEditDraft(draftKey, { title, notes, date, medal, tagsText })
      }, [draftKey, title, notes, date, medal, tagsText])

      const save = async (event) => {
        if (event) event.preventDefault()
        if (busy) return
        const clean = title.trim()
        if (clean === '') { setError(tr('edit.titleEmptyError')); if (titleRef.current) titleRef.current.focus(); return }
        if (!parseDate(date)) { setError(tr('edit.dateError')); return }
        setBusy(true)
        setError('')
        const res = await actions.updateAchievement(achievement.id, { title: clean, notes, date, medal, tags: splitTags(tagsText) })
        setBusy(false)
        if (res.ok) {
          clearEditDraft(draftKey)
          onDone()
          setTimeout(() => focusElementById(`tw-ach-edit-btn-${achievement.id}`), 60)
        } else {
          setError(actions.errorText(res))
        }
      }

      return h('form', { className: 'tw-edit', onSubmit: save, noValidate: true },
        h('label', { className: 'tw-field' },
          h('span', { className: 'tw-field-label' }, tr('edit.titleLabel')),
          h('input', {
            ref: titleRef, className: 'tw-input', type: 'text', value: title, maxLength: TITLE_MAX,
            'aria-label': tr('edit.titleLabel'), autoComplete: 'off', onKeyDown: guardImeEnter,
            onChange: (event) => { setTitle(event.target.value); if (error) setError('') },
          }),
        ),
        h('label', { className: 'tw-field' },
          h('span', { className: 'tw-field-label' }, tr('edit.notesLabel')),
          h('textarea', {
            className: 'tw-input tw-textarea', value: notes, maxLength: NOTES_MAX, rows: 4,
            placeholder: tr('ach.add.notesPlaceholder'), 'aria-label': tr('edit.notesLabel'),
            onChange: (event) => setNotes(event.target.value),
          }),
        ),
        h('div', { className: 'tw-fields' },
          h('label', { className: 'tw-field' },
            h('span', { className: 'tw-field-label' }, tr('edit.dateLabel')),
            h('input', { className: 'tw-input', type: 'date', value: date, 'aria-label': tr('edit.dateLabel'), onChange: (event) => setDate(event.target.value) })),
          h('label', { className: 'tw-field' },
            h('span', { className: 'tw-field-label' }, tr('edit.tagsLabel')),
            h('input', { className: 'tw-input', type: 'text', value: tagsText, placeholder: tr('edit.tagsPlaceholder'), 'aria-label': tr('edit.tagsLabel'), autoComplete: 'off', onKeyDown: guardImeEnter, onChange: (event) => setTagsText(event.target.value) })),
        ),
        h('div', { className: 'tw-field' },
          h('span', { className: 'tw-field-label' }, tr('ach.add.medalLabel')),
          h(MedalSeg, { value: medal, onChange: setMedal, label: tr('ach.add.medalLabel') }),
        ),
        error ? h('p', { className: 'tw-form-error', role: 'alert' }, error) : null,
        h('div', { className: 'tw-edit-actions' },
          h('button', { type: 'button', className: 'tw-btn tw-btn-ghost tw-btn-outline tw-btn-sm', onClick: () => { clearEditDraft(draftKey); onDone(); setTimeout(() => focusElementById(`tw-ach-edit-btn-${achievement.id}`), 60) }, disabled: busy }, tr('edit.cancel')),
          h('button', { type: 'submit', className: 'tw-btn tw-btn-primary tw-btn-sm', disabled: busy || title.trim() === '' }, busy ? tr('edit.saving') : tr('edit.save')),
        ),
      )
    }

    /* ------------------------------------------------------------------ *
     *  Todo card
     * ------------------------------------------------------------------ */

    function TodoCard({ todo, canReorder, canMoveUp, canMoveDown, onMoveUp, onMoveDown, onDragStart, onDragOver, onDragLeave, onDrop, onDragEnd, dragging, dragOver, focused }) {
      const { tr, lang, today, actions } = useWallCtx()
      const [editing, setEditing] = useState(() => Boolean(loadEditDraft(`todo:${todo.id}`)))
      const [busy, setBusy] = useState(false)
      const cardId = `tw-todo-${todo.id}`

      const complete = async () => {
        if (busy || editing) return
        setBusy(true)
        try { await actions.completeTodo(todo) } finally { setBusy(false) }
      }
      const toggleSubtask = async (subId) => {
        await actions.toggleSubtask(todo.id, subId)
      }

      if (editing) {
        return h('li', {
          id: cardId, 'data-id': todo.id,
          className: cx('tw-card', 'tw-todo-card', todo.pinned && 'tw-pinned', focused && 'tw-focused'),
        }, h(TodoEditForm, { todo, onDone: () => setEditing(false) }))
      }

      const subtasks = todo.subtasks || []
      const doneCount = subtasks.filter((sub) => sub.done).length
      const totalCount = subtasks.length
      const percent = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0

      const badges = []
      if (todo.priority === 'high') badges.push(h('span', { key: 'priority', className: 'tw-badge tw-badge-important' }, tr('todo.badge.important')))
      else if (todo.priority === 'low') badges.push(h('span', { key: 'priority', className: 'tw-badge tw-badge-low' }, tr('todo.badge.low')))
      if (todo.dueAt) {
        const diff = dayDiff(todo.dueAt, today)
        let tone = 'normal'
        let text
        if (diff < 0) { tone = 'overdue'; text = tr('todo.badge.overdue', { n: -diff }) }
        else if (diff === 0) { tone = 'today'; text = tr('todo.badge.today') }
        else if (diff === 1) { tone = 'soon'; text = tr('todo.badge.tomorrow') }
        else { text = tr('todo.badge.due', { date: fmtShortDate(todo.dueAt, lang) }) }
        badges.push(h('span', { key: 'due', className: cx('tw-badge', 'tw-badge-due', tone !== 'normal' && `tone-${tone}`) }, h(IconCalendar, { size: 11 }), text))
      }
      if (todo.pinned) badges.push(h('span', { key: 'pinned', className: 'tw-badge tw-badge-pinned' }, h(IconPin, { size: 11, filled: true }), tr('todo.badge.pinned')))

      return h('li', {
        id: cardId, 'data-id': todo.id,
        className: cx('tw-card', 'tw-todo-card', todo.pinned && 'tw-pinned', focused && 'tw-focused', dragging && 'tw-dragging', dragOver && 'tw-drag-over'),
        onDragOver: (event) => onDragOver(event, todo),
        onDragLeave: (event) => onDragLeave(event, todo),
        onDrop: (event) => onDrop(event, todo),
      },
        h('div', { className: 'tw-todo-row' },
          h('button', {
            type: 'button', role: 'checkbox', 'aria-checked': 'false',
            className: cx('tw-check', busy && 'is-busy'),
            title: tr('todo.complete', { title: todo.title }), 'aria-label': tr('todo.complete', { title: todo.title }),
            onClick: complete,
          }, h('span', { className: 'tw-check-ring', 'aria-hidden': true }, h(IconCheck, { size: 12 }))),
          h('div', { className: 'tw-todo-content' },
            h('div', { className: 'tw-card-head' },
              h('h3', { className: 'tw-card-title' }, todo.title),
              badges.length > 0 ? h('div', { className: 'tw-badges' }, badges) : null,
            ),
            h(NoteText, { text: todo.notes }),
            totalCount > 0
              ? h('div', { className: 'tw-subtasks' },
                h('div', { className: 'tw-subtasks-head' },
                  h('span', null, tr('todo.subtasks.progress', { done: doneCount, total: totalCount })),
                  h('div', { className: 'tw-progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': totalCount, 'aria-valuenow': doneCount, 'aria-label': tr('todo.subtasks.progress', { done: doneCount, total: totalCount }) }, h('i', { style: { width: `${percent}%` } })),
                  doneCount === totalCount ? h('span', { className: 'tw-subtasks-allDone' }, tr('todo.subtasks.allDone')) : null,
                ),
                h('ul', { className: 'tw-subtask-list' }, subtasks.map((sub) => h('li', { key: sub.id, className: 'tw-subtask' },
                  h('button', {
                    type: 'button', role: 'checkbox', className: 'tw-subcheck', 'aria-checked': sub.done ? 'true' : 'false',
                    'aria-label': tr('todo.subtasks.toggle', { text: sub.text }),
                    onClick: () => { void toggleSubtask(sub.id) },
                  }, h('span', { className: 'tw-subcheck-box', 'aria-hidden': true }, h(IconCheck, { size: 10 }))),
                  h('span', { className: cx('tw-subtask-text', sub.done && 'is-done') }, sub.text),
                ))),
              )
              : null,
            todo.tags && todo.tags.length > 0 ? h('div', { className: 'tw-tags' }, todo.tags.map((tag) => h('span', { key: tag, className: 'tw-tag' }, `#${tag}`))) : null,
            h('div', { className: 'tw-card-foot' },
              h('div', { className: 'tw-card-actions' },
                canReorder
                  ? h('button', {
                    type: 'button', className: 'tw-drag-handle', draggable: true, tabIndex: -1,
                    title: tr('todo.drag'), 'aria-label': tr('todo.drag'),
                    onDragStart: (event) => onDragStart(event, todo), onDragEnd,
                  }, h(IconGrip, { size: 14 }))
                  : null,
                h('button', {
                  type: 'button', className: cx('tw-icon-btn', todo.pinned && 'is-on'),
                  title: todo.pinned ? tr('todo.unpin') : tr('todo.pin'), 'aria-label': todo.pinned ? tr('todo.unpin') : tr('todo.pin'),
                  onClick: () => { void actions.pinTodo(todo) },
                }, h(IconPin, { size: 15, filled: todo.pinned })),
                h('button', {
                  type: 'button', id: `tw-todo-edit-btn-${todo.id}`, className: 'tw-icon-btn', title: tr('todo.editAria'), 'aria-label': tr('todo.editAria'),
                  onClick: () => setEditing(true),
                }, h(IconEdit, { size: 15 })),
                canReorder
                  ? h('button', { type: 'button', className: 'tw-icon-btn', title: tr('todo.moveUp'), 'aria-label': tr('todo.moveUp'), disabled: !canMoveUp, onClick: onMoveUp }, h(IconUp, { size: 15 }))
                  : null,
                canReorder
                  ? h('button', { type: 'button', className: 'tw-icon-btn', title: tr('todo.moveDown'), 'aria-label': tr('todo.moveDown'), disabled: !canMoveDown, onClick: onMoveDown }, h(IconDown, { size: 15 }))
                  : null,
                h('button', {
                  type: 'button', className: 'tw-icon-btn tw-danger', title: tr('todo.delete'), 'aria-label': tr('todo.delete'),
                  onClick: () => { actions.deleteTodo(todo) },
                }, h(IconTrash, { size: 15 })),
              ),
            ),
          ),
        ),
      )
    }

    /* ------------------------------------------------------------------ *
     *  Todo wall
     * ------------------------------------------------------------------ */

    function TodoWall({ todos, stats, search, onClearSearch, filter, setFilter, sort, setSort }) {
      const { tr, actions } = useWallCtx()
      const [picked, setPicked] = useState(null)
      const [dragId, setDragId] = useState(null)
      const [dragOverId, setDragOverId] = useState(null)
      const [addingSuggestion, setAddingSuggestion] = useState(null)
      const canReorder = sort === 'manual' && filter === 'all' && search.trim() === ''

      const visible = useMemo(() => {
        const query = search.trim().toLowerCase()
        const filtered = todos.filter((todo) => {
          if (filter === 'pinned' && !todo.pinned) return false
          if (filter === 'important' && todo.priority !== 'high') return false
          if (filter === 'due' && !todo.dueAt) return false
          if (query !== '') {
            const haystack = [todo.title, todo.notes, ...(todo.tags || [])].join('\n').toLowerCase()
            if (!haystack.includes(query)) return false
          }
          return true
        })
        if (sort === 'manual') return filtered
        const rank = { high: 0, normal: 1, low: 2 }
        const sorted = [...filtered]
        sorted.sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
          if (sort === 'newest') return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0
          if (sort === 'due') {
            const ad = a.dueAt || '9999-12-31'
            const bd = b.dueAt || '9999-12-31'
            if (ad !== bd) return ad < bd ? -1 : 1
            return a.order - b.order
          }
          if (sort === 'priority') {
            const diff = (rank[a.priority] ?? 1) - (rank[b.priority] ?? 1)
            return diff !== 0 ? diff : a.order - b.order
          }
          return 0
        })
        return sorted
      }, [todos, filter, sort, search])

      // `find` can return undefined when the picked todo was just completed/deleted; normalise to null
      // BEFORE rendering, otherwise `pickedTodo !== null` is true and reading `.id` throws.
      const pickedTodo = picked ? (todos.find((todo) => todo.id === picked.id) || null) : null

      useEffect(() => {
        if (picked && !todos.some((todo) => todo.id === picked.id)) setPicked(null)
      }, [todos, picked])

      // Drop drafts of items that really are gone (filtered-out items are still in `todos`).
      useEffect(() => {
        for (const key of [...editDraftRegistry.keys()]) {
          if (key.startsWith('todo:') && !todos.some((todo) => `todo:${todo.id}` === key)) editDraftRegistry.delete(key)
        }
      }, [todos])

      useEffect(() => {
        if (!picked) return
        const node = document.getElementById(`tw-todo-${picked.id}`)
        if (node && typeof node.scrollIntoView === 'function') {
          try { node.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }) } catch { /* noop */ }
        }
      }, [picked])

      const pickOne = async () => {
        const res = await actions.pick()
        if (!res.ok) return
        if (res.result && res.result.todo) {
          if (search.trim() !== '' && onClearSearch) onClearSearch()
          setFilter('all')
          setSort('manual')
          setPicked({ id: res.result.todo.id, reason: res.result.reason || 'any' })
        } else {
          setPicked(null)
        }
      }

      const canMove = (todo, dir) => {
        if (!canReorder) return false
        const index = todos.findIndex((item) => item.id === todo.id)
        let target = index + dir
        while (target >= 0 && target < todos.length && todos[target].pinned !== todo.pinned) target += dir
        return target >= 0 && target < todos.length
      }
      const moveBy = (todo, dir) => {
        if (!canReorder) return
        const next = todos.slice()
        const index = next.findIndex((item) => item.id === todo.id)
        let target = index + dir
        while (target >= 0 && target < next.length && next[target].pinned !== todo.pinned) target += dir
        if (target < 0 || target >= next.length) return
        const moved = next[index]
        next[index] = next[target]
        next[target] = moved
        void actions.reorderTodos(next.map((item) => item.id))
      }

      const onDragStart = (event, todo) => {
        if (!canReorder) { event.preventDefault(); return }
        setDragId(todo.id)
        try {
          event.dataTransfer.effectAllowed = 'move'
          event.dataTransfer.setData('text/plain', todo.id)
          const node = document.getElementById(`tw-todo-${todo.id}`)
          if (node && typeof event.dataTransfer.setDragImage === 'function') event.dataTransfer.setDragImage(node, 32, 24)
        } catch { /* noop */ }
      }
      const onDragOver = (event, todo) => {
        if (!dragId || dragId === todo.id || !canReorder) return
        const source = todos.find((item) => item.id === dragId)
        // Pinned and unpinned items live in separate groups; cross-group drags would snap back.
        if (!source || source.pinned !== todo.pinned) return
        event.preventDefault()
        try { event.dataTransfer.dropEffect = 'move' } catch { /* noop */ }
        if (dragOverId !== todo.id) setDragOverId(todo.id)
      }
      const onDragLeave = (event, todo) => {
        const current = event.currentTarget
        if (current && event.relatedTarget && current.contains(event.relatedTarget)) return
        setDragOverId((value) => (value === todo.id ? null : value))
      }
      const onDrop = (event, todo) => {
        event.preventDefault()
        const from = dragId
        setDragId(null)
        setDragOverId(null)
        if (!from || from === todo.id || !canReorder) return
        const source = todos.find((item) => item.id === from)
        if (!source || source.pinned !== todo.pinned) return
        const ids = visible.map((item) => item.id)
        const fromIndex = ids.indexOf(from)
        const targetIndex = ids.indexOf(todo.id)
        if (fromIndex < 0 || targetIndex < 0) return
        ids.splice(fromIndex, 1)
        // Dropping onto a card moves the dragged card to that card's position:
        // upward it lands just before the target, downward just after it.
        ids.splice(targetIndex, 0, from)
        void actions.reorderTodos(ids)
      }
      const onDragEnd = () => { setDragId(null); setDragOverId(null) }

      const filterOptions = [
        ['all', 'todo.filter.all'], ['pinned', 'todo.filter.pinned'], ['important', 'todo.filter.important'], ['due', 'todo.filter.due'],
      ]
      const sortOptions = [
        ['manual', 'todo.sort.manual'], ['newest', 'todo.sort.newest'], ['due', 'todo.sort.due'], ['priority', 'todo.sort.priority'],
      ]

      const suggestions = Array.from({ length: 8 }, (_, index) => ({
        title: tr(`suggest.${index}`),
        notes: tr(`suggest.${index}.notes`),
      })).filter((item) => !todos.some((todo) => todo.title === item.title))
      const addSuggestion = async (item) => {
        if (addingSuggestion !== null) return
        setAddingSuggestion(item.title)
        try {
          const res = await actions.addTodo({ title: item.title, notes: item.notes, priority: 'normal', tags: [], subtasks: [] })
          if (res && res.ok) setTimeout(() => focusElementById('tw-todo-add-input'), 50)
        } finally {
          setAddingSuggestion(null)
        }
      }
      const todoCountLabel = visible.length === todos.length ? String(visible.length) : `${visible.length}/${todos.length}`

      return h('section', { className: 'tw-wall tw-wall-todo', 'aria-labelledby': 'tw-todo-wall-title' },
        h('header', { className: 'tw-wall-head' },
          h('div', { className: 'tw-wall-heading' },
            h('span', { className: 'tw-wall-glyph', 'aria-hidden': true }, h(IconList, { size: 18 })),
            h('div', { className: 'tw-wall-heading-text' },
              h('h2', { className: 'tw-wall-title', id: 'tw-todo-wall-title', tabIndex: -1 }, tr('wall.todo.title'), h('span', { className: 'tw-count', title: `${visible.length} / ${todos.length}` }, todoCountLabel)),
              h('p', { className: 'tw-wall-sub' }, tr('wall.todo.subtitle')),
            ),
          ),
          h('button', {
            type: 'button', className: 'tw-btn tw-btn-soft tw-btn-sm',
            disabled: todos.length === 0, onClick: () => { void pickOne() },
          }, h(IconSparkles, { size: 14 }), tr('todo.pick')),
        ),
        h('div', { className: 'tw-controls' },
          h('div', { className: 'tw-chips', role: 'group', 'aria-label': tr('wall.todo.filterAria') },
            filterOptions.map(([value, key]) => h('button', {
              key: value, type: 'button', className: 'tw-chip', 'aria-pressed': filter === value,
              onClick: () => setFilter(value),
            }, tr(key)))),
          h('div', { className: 'tw-select-wrap' },
            h('select', { className: 'tw-select', 'aria-label': tr('todo.sort.label'), value: sort, onChange: (event) => setSort(event.target.value) },
              sortOptions.map(([value, key]) => h('option', { key: value, value }, tr(key)))),
            h(IconChevronDown, { size: 13 }),
          ),
        ),
        pickedTodo
          ? h('div', { className: 'tw-focus', role: 'status' },
            h('span', { className: 'tw-focus-icon', 'aria-hidden': true }, h(IconSparkles, { size: 16 })),
            h('div', { className: 'tw-focus-body' },
              h('span', { className: 'tw-focus-label' }, tr('todo.focus.title')),
              h('strong', { className: 'tw-focus-title' }, pickedTodo.title),
              h('span', { className: 'tw-focus-reason' }, tr(`pick.reason.${picked.reason || 'any'}`)),
            ),
            h('div', { className: 'tw-focus-actions' },
              h('button', { type: 'button', className: 'tw-btn tw-btn-soft tw-btn-xs', onClick: () => { void pickOne() } }, h(IconSparkles, { size: 12 }), tr('todo.pickAnother')),
              h('button', { type: 'button', className: 'tw-btn tw-btn-ghost tw-btn-xs', onClick: () => setPicked(null) }, tr('todo.focus.dismiss')),
            ))
          : null,
        h(TodoAddForm, null),
        todos.length === 0
          ? h('div', { className: 'tw-empty' },
            h(EmptyTodoArt, null),
            h('h3', { className: 'tw-empty-title' }, tr('todo.empty.title')),
            h('p', { className: 'tw-empty-body' }, tr('todo.empty.body')),
            suggestions.length > 0
              ? h('div', { className: 'tw-suggest' },
                h('p', { className: 'tw-suggest-title' }, tr('todo.empty.try')),
                h('div', { className: 'tw-suggest-list' }, suggestions.map((item) => h('button', {
                  key: item.title, type: 'button', className: 'tw-suggest-btn', disabled: addingSuggestion !== null,
                  onClick: () => { void addSuggestion(item) },
                },
                  h('span', { className: 'tw-suggest-plus', 'aria-hidden': true }, h(IconPlus, { size: 14 })),
                  h('span', { className: 'tw-suggest-text' },
                    h('span', { className: 'tw-suggest-name' }, item.title),
                    h('span', { className: 'tw-suggest-note' }, item.notes),
                  ),
                ))),
              )
              : null,
          )
          : visible.length === 0
            ? h('div', { className: 'tw-empty tw-empty-small', role: 'status' }, h('p', { className: 'tw-empty-body' }, tr('todo.noMatch')))
            : h('ul', { className: 'tw-cards' }, visible.map((todo) => h(TodoCard, {
              key: todo.id, todo,
              canReorder,
              canMoveUp: canMove(todo, -1),
              canMoveDown: canMove(todo, 1),
              onMoveUp: () => moveBy(todo, -1),
              onMoveDown: () => moveBy(todo, 1),
              onDragStart, onDragOver, onDragLeave, onDrop, onDragEnd,
              dragging: dragId === todo.id,
              dragOver: dragOverId === todo.id,
              focused: pickedTodo !== null && pickedTodo.id === todo.id,
            }))),
      )
    }

    /* ------------------------------------------------------------------ *
     *  Achievement card
     * ------------------------------------------------------------------ */

    function AchievementCard({ achievement }) {
      const { tr, lang, actions } = useWallCtx()
      const [editing, setEditing] = useState(() => Boolean(loadEditDraft(`ach:${achievement.id}`)))
      const [restoring, setRestoring] = useState(false)

      const restore = async () => {
        if (restoring) return
        setRestoring(true)
        try { await actions.restoreAchievement(achievement) } finally { setRestoring(false) }
      }

      if (editing) {
        return h('li', {
          id: `tw-ach-${achievement.id}`, 'data-id': achievement.id,
          className: cx('tw-card', 'tw-ach-card', achievement.pinned && 'tw-pinned'),
        }, h(AchEditForm, { achievement, onDone: () => setEditing(false) }))
      }

      const subtasks = achievement.subtasks || []
      const doneCount = subtasks.filter((sub) => sub.done).length
      const totalCount = subtasks.length
      const fromTodo = achievement.source === 'todo'

      return h('li', {
        id: `tw-ach-${achievement.id}`, 'data-id': achievement.id,
        className: cx('tw-card', 'tw-ach-card', achievement.pinned && 'tw-pinned'),
      },
        h('div', { className: 'tw-ach-row' },
          h(MedalBadge, { medal: achievement.medal || 'gold', size: 40 }),
          h('div', { className: 'tw-ach-content' },
            h('div', { className: 'tw-card-head' },
              h('h3', { className: 'tw-card-title' }, achievement.title),
              h('span', { className: cx('tw-source-chip', fromTodo ? 'tw-source-todo' : 'tw-source-manual') },
                fromTodo ? h(IconArrowRight, { size: 11 }) : h(IconEdit, { size: 11 }),
                fromTodo ? tr('ach.source.todo') : tr('ach.source.manual')),
            ),
            h('div', { className: 'tw-ach-meta' },
              h('span', { className: 'tw-visually-hidden' }, tr(`medal.${achievement.medal || 'gold'}`)),
              h('span', { className: 'tw-ach-date' }, h(IconCalendar, { size: 12 }), tr('ach.achievedOn', { date: fmtLongDate(achievement.date, lang) })),
              achievement.pinned ? h('span', { className: 'tw-badge tw-badge-pinned' }, h(IconPin, { size: 11, filled: true }), tr('ach.pinnedBadge')) : null,
            ),
            h(NoteText, { text: achievement.notes }),
            totalCount > 0
              ? h('span', { className: 'tw-subtasks-summary' }, h(IconCheck, { size: 12 }), tr('ach.subtasksSummary', { done: doneCount, total: totalCount }))
              : null,
            achievement.tags && achievement.tags.length > 0
              ? h('div', { className: 'tw-tags' }, achievement.tags.map((tag) => h('span', { key: tag, className: 'tw-tag' }, `#${tag}`)))
              : null,
            h('div', { className: 'tw-card-foot' },
              h('div', { className: 'tw-card-actions' },
                fromTodo
                  ? h('button', {
                    type: 'button', className: 'tw-btn tw-btn-ghost tw-btn-xs',
                    title: tr('ach.restoreTitle'), disabled: restoring, onClick: () => { void restore() },
                  }, h(IconUndo, { size: 13 }), tr('ach.restore'))
                  : null,
                h('button', {
                  type: 'button', className: cx('tw-icon-btn', achievement.pinned && 'is-on'),
                  title: achievement.pinned ? tr('ach.unpin') : tr('ach.pin'), 'aria-label': achievement.pinned ? tr('ach.unpin') : tr('ach.pin'),
                  onClick: () => { void actions.pinAchievement(achievement) },
                }, h(IconPin, { size: 15, filled: achievement.pinned })),
                h('button', {
                  type: 'button', id: `tw-ach-edit-btn-${achievement.id}`, className: 'tw-icon-btn', title: tr('ach.edit'), 'aria-label': tr('ach.edit'),
                  onClick: () => setEditing(true),
                }, h(IconEdit, { size: 15 })),
                h('button', {
                  type: 'button', className: 'tw-icon-btn tw-danger', title: tr('ach.delete'), 'aria-label': tr('ach.delete'),
                  onClick: () => { actions.deleteAchievement(achievement) },
                }, h(IconTrash, { size: 15 })),
              ),
            ),
          ),
        ),
      )
    }

    /* ------------------------------------------------------------------ *
     *  Achievement wall
     * ------------------------------------------------------------------ */

    function AchievementWall({ achievements, stats, search, today, filter, setFilter }) {
      const { tr, lang } = useWallCtx()
      const monthPrefix = today.slice(0, 7)
      const [addingAchievement, setAddingAchievement] = useState(achievements.length === 0)

      useEffect(() => {
        for (const key of [...editDraftRegistry.keys()]) {
          if (key.startsWith('ach:') && !achievements.some((item) => `ach:${item.id}` === key)) editDraftRegistry.delete(key)
        }
      }, [achievements])

      const visible = useMemo(() => {
        const query = search.trim().toLowerCase()
        return achievements.filter((item) => {
          if (filter === 'todo' && item.source !== 'todo') return false
          if (filter === 'manual' && item.source === 'todo') return false
          if (filter === 'month' && !String(item.date || '').startsWith(monthPrefix)) return false
          if (query !== '') {
            const haystack = [item.title, item.notes, ...(item.tags || [])].join('\n').toLowerCase()
            if (!haystack.includes(query)) return false
          }
          return true
        })
      }, [achievements, filter, search, monthPrefix])

      const filterOptions = [
        ['all', 'ach.filter.all'], ['todo', 'ach.filter.todo'], ['manual', 'ach.filter.manual'], ['month', 'ach.filter.month'],
      ]

      const milestones = stats.milestones || []
      const totalAchievements = stats.totalAchievements || 0
      const reachedCount = milestones.filter((item) => item.reached).length
      const nextMilestone = stats.nextMilestone || null
      let milestonePercent = 100
      if (nextMilestone) {
        const index = milestones.findIndex((item) => item.target === nextMilestone.target)
        const previousTarget = index > 0 ? milestones[index - 1].target : 0
        const span = nextMilestone.target - previousTarget
        milestonePercent = span > 0 ? Math.max(0, Math.min(100, Math.round(((totalAchievements - previousTarget) / span) * 100))) : 0
      }

      const activity = stats.weekActivity || []
      const maxCount = Math.max(1, ...activity.map((item) => item.count))
      const activityTotal = activity.reduce((sum, item) => sum + item.count, 0)
      const activitySeparator = String(lang).toLowerCase().startsWith('zh') ? '、' : ', '
      const activityDetail = activity
        .map((item) => `${item.date === today ? tr('activity.today') : fmtWeekday(item.date, lang)} ${item.count}`)
        .join(activitySeparator)
      const milestonePillLabel = (item) => {
        if (item.reached) return tr('milestone.pillReached', { target: item.target })
        if (nextMilestone && item.target === nextMilestone.target) return tr('milestone.pillNext', { target: item.target })
        return tr('milestone.pillTodo', { target: item.target })
      }
      const achCountLabel = visible.length === achievements.length ? String(visible.length) : `${visible.length}/${achievements.length}`

      return h('section', { className: 'tw-wall tw-wall-ach', 'aria-labelledby': 'tw-ach-wall-title' },
        h('header', { className: 'tw-wall-head' },
          h('div', { className: 'tw-wall-heading' },
            h('span', { className: 'tw-wall-glyph', 'aria-hidden': true }, h(IconTrophy, { size: 18 })),
            h('div', { className: 'tw-wall-heading-text' },
              h('h2', { className: 'tw-wall-title', id: 'tw-ach-wall-title', tabIndex: -1 }, tr('wall.ach.title'), h('span', { className: 'tw-count', title: `${visible.length} / ${achievements.length}` }, achCountLabel)),
              h('p', { className: 'tw-wall-sub' }, tr('wall.ach.subtitle')),
            ),
          ),
          addingAchievement
            ? null
            : h('button', {
              type: 'button', className: 'tw-btn tw-btn-soft tw-btn-sm', 'aria-controls': 'tw-ach-add-form',
              onClick: () => setAddingAchievement(true),
            }, h(IconPlus, { size: 14 }), tr('ach.add.open')),
        ),
        h('div', { className: 'tw-controls' },
          h('div', { className: 'tw-chips', role: 'group', 'aria-label': tr('wall.ach.filterAria') },
            filterOptions.map(([value, key]) => h('button', {
              key: value, type: 'button', className: 'tw-chip', 'aria-pressed': filter === value,
              onClick: () => setFilter(value),
            }, tr(key)))),
        ),
        h('div', { className: 'tw-ach-extras' },
          h('div', { className: 'tw-meter' },
            h('div', { className: 'tw-meter-head' },
              h('span', { className: 'tw-meter-label' }, h(IconTrophy, { size: 13 }), tr('milestone.label')),
              h('span', { className: 'tw-meter-note' }, tr('milestone.reached', { n: reachedCount, total: milestones.length })),
            ),
            h('div', { className: 'tw-mile-track', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': milestonePercent, 'aria-label': tr('milestone.label') }, h('i', { style: { width: `${milestonePercent}%` } })),
            h('p', { className: 'tw-meter-next' }, nextMilestone ? tr('milestone.progress', { target: nextMilestone.target, n: nextMilestone.remaining }) : tr('milestone.allDone')),
            h('div', { className: 'tw-mile-dots' }, milestones.map((item) => h('span', {
              key: item.target,
              className: cx('tw-mile-pill', item.reached && 'is-reached', nextMilestone && item.target === nextMilestone.target && 'is-next'),
              role: 'img', 'aria-label': milestonePillLabel(item),
            }, item.reached ? h(IconCheck, { size: 9 }) : null, item.target))),
          ),
          h('div', { className: 'tw-meter' },
            h('div', { className: 'tw-meter-head' },
              h('span', { className: 'tw-meter-label' }, h(IconFlame, { size: 13 }), tr('activity.title')),
              h('span', { className: 'tw-meter-note' }, tr('activity.todayCount', { n: stats.doneToday || 0 })),
            ),
            h('div', { className: 'tw-activity-bars', role: 'img', 'aria-label': tr('activity.aria', { total: activityTotal, detail: activityDetail }) },
              activity.map((item) => {
                const isToday = item.date === today
                const heightPct = item.count === 0 ? 4 : Math.max(18, Math.round((item.count / maxCount) * 100))
                return h('div', {
                  key: item.date, className: 'tw-activity-col',
                  title: tr('activity.dayTitle', { date: fmtLongDate(item.date, lang), n: item.count }),
                },
                  h('div', { className: 'tw-bar-track' },
                    h('div', { className: cx('tw-bar', item.count > 0 && 'has-count', isToday && 'is-today'), style: { height: `${heightPct}%` } })),
                  h('span', { className: cx('tw-bar-label', isToday && 'is-today') }, isToday ? tr('activity.today') : fmtWeekday(item.date, lang)),
                )
              }),
            ),
          ),
        ),
        h(AchAddForm, { open: addingAchievement, onOpenChange: setAddingAchievement }),
        achievements.length === 0
          ? h('div', { className: 'tw-empty' },
            h(EmptyAchArt, null),
            h('h3', { className: 'tw-empty-title' }, tr('ach.empty.title')),
            h('p', { className: 'tw-empty-body' }, tr('ach.empty.body')))
          : visible.length === 0
            ? h('div', { className: 'tw-empty tw-empty-small', role: 'status' }, h('p', { className: 'tw-empty-body' }, tr('ach.noMatch')))
            : h('ul', { className: 'tw-cards' }, visible.map((item) => h(AchievementCard, { key: item.id, achievement: item }))),
      )
    }

    /* ------------------------------------------------------------------ *
     *  Page shell & pieces
     * ------------------------------------------------------------------ */

    function PageRoot({ children }) {
      return h('div', { className: 'tw-page' }, h('style', null, CSS), children)
    }

    function LoadingView({ tr }) {
      return h('div', { className: 'tw-state-wrap' },
        h('div', { className: 'tw-state', role: 'status' },
          h('span', { className: 'tw-spinner', 'aria-hidden': true }),
          h('p', { className: 'tw-state-title' }, tr('state.loading')),
          h('p', { className: 'tw-state-hint' }, tr('state.loadingHint')),
        ))
    }

    function StatTile({ icon, tone, label, value, unit, hint }) {
      return h('div', { className: 'tw-stat' },
        h('span', { className: `tw-stat-icon ${tone || ''}`.trim(), 'aria-hidden': true }, icon),
        h('div', { className: 'tw-stat-body' },
          h('span', { className: 'tw-stat-label' }, label),
          h('span', { className: 'tw-stat-value' }, value, unit ? h('span', { className: 'tw-stat-unit' }, unit) : null),
          h('span', { className: 'tw-stat-hint', title: hint }, hint),
        ),
      )
    }

    const dayOfYear = (dateStrValue) => {
      const date = parseDate(dateStrValue) || new Date()
      const start = new Date(date.getFullYear(), 0, 0)
      return Math.floor((date.getTime() - start.getTime()) / 86400000)
    }

    /**
     * Last line of defence: an unexpected render error shows a calm recovery card
     * with a reload button instead of blanking the main panel.
     */
    class WallErrorBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { failed: false }
      }
      static getDerivedStateFromError() { return { failed: true } }
      componentDidCatch(error) {
        try { console.error('[todo-wall] render failed:', error) } catch { /* noop */ }
      }
      render() {
        if (!this.state.failed) return this.props.children
        const tr = this.props.tr
        return h('div', { className: 'tw-page' },
          h('style', null, CSS),
          h('div', { className: 'tw-state-wrap' },
            h('div', { className: 'tw-state', role: 'alert' },
              h('span', { className: 'tw-state-icon', 'aria-hidden': true }, h(IconInfo, { size: 20 })),
              h('p', { className: 'tw-state-title' }, tr('state.crash')),
              h('p', { className: 'tw-state-hint' }, tr('state.crashHint')),
              h('button', {
                type: 'button', className: 'tw-btn tw-btn-primary tw-btn-sm',
                onClick: () => this.setState({ failed: false }),
              }, h(IconRefresh, { size: 14 }), tr('state.reload')),
            )))
      }
    }

    /* ------------------------------------------------------------------ *
     *  Wall page
     * ------------------------------------------------------------------ */

    function WallPage({ t, store, getLang }) {
      const snap = useWallStore(store)
      const lang = getLang()
      const tr = (key, params) => format(t, key, params)

      const [search, setSearch] = useState('')
      const [todoFilter, setTodoFilter] = useState('all')
      const [todoSort, setTodoSort] = useState('manual')
      const [achFilter, setAchFilter] = useState('all')
      const [noticeDismissed, setNoticeDismissed] = useState(false)
      const [, setClockTick] = useState(0)
      const inflightOps = useRef(new Set())
      const [toasts, setToasts] = useState([])
      const toastTimers = useRef(new Map())
      const toastSeq = useRef(0)
      const dismissToast = useCallback((id) => {
        const timer = toastTimers.current.get(id)
        if (timer) {
          clearTimeout(timer)
          toastTimers.current.delete(id)
        }
        setToasts((list) => list.filter((item) => item.id !== id))
      }, [])
      useEffect(() => () => {
        for (const timer of toastTimers.current.values()) clearTimeout(timer)
        toastTimers.current.clear()
      }, [])
      const notify = useCallback((text, tone = 'success', action = null) => {
        const id = `toast-${++toastSeq.current}`
        setToasts((list) => [...list.slice(-3), { id, text, tone, action }])
        const timer = setTimeout(() => dismissToast(id), action ? 6500 : 3400)
        toastTimers.current.set(id, timer)
        return id
      }, [dismissToast])

      const [bursts, setBursts] = useState([])
      const burstSeq = useRef(0)
      const burstTimers = useRef(new Set())
      const celebrate = useCallback(() => {
        if (prefersReducedMotion()) return
        const id = ++burstSeq.current
        setBursts((list) => [...list.slice(-1), id])
        const timer = setTimeout(() => {
          burstTimers.current.delete(timer)
          setBursts((list) => list.filter((item) => item !== id))
        }, 1700)
        burstTimers.current.add(timer)
      }, [])
      useEffect(() => () => {
        for (const timer of burstTimers.current) clearTimeout(timer)
        burstTimers.current.clear()
      }, [])
      // Keep greetings, the daily quote and the period subtitle fresh without waiting for data changes.
      useEffect(() => {
        const timer = setInterval(() => {
          if (typeof document !== 'undefined' && document.hidden) return
          setClockTick((value) => (value + 1) % 100000)
        }, 60000)
        return () => clearInterval(timer)
      }, [])

      const [confirm, setConfirm] = useState(null)
      const [importOpen, setImportOpen] = useState(false)

      // DeskBox sync is optional: the action only appears after the server confirms
      // it is enabled. Hidden on SSR / first paint and whenever the probe fails.
      const [deskboxEnabled, setDeskboxEnabled] = useState(false)
      const [syncing, setSyncing] = useState(false)
      const syncingRef = useRef(false)
      const aliveRef = useRef(true)
      useEffect(() => {
        aliveRef.current = true
        return () => { aliveRef.current = false }
      }, [])
      useEffect(() => {
        let cancelled = false
        const probe = async () => {
          try {
            const body = await requestJson('deskbox', { method: 'GET' })
            if (cancelled) return
            const info = body && body.result
            setDeskboxEnabled(Boolean(info && info.enabled === true))
          } catch {
            if (!cancelled) setDeskboxEnabled(false)
          }
        }
        void probe()
        return () => { cancelled = true }
      }, [])

      const errorText = (res) => {
        const code = res && res.code
        if (code) {
          const key = `error.${code}`
          let mapped = ''
          try { mapped = t(key) } catch { mapped = '' }
          if (typeof mapped === 'string' && mapped !== '' && mapped !== key) return mapped
        }
        return (res && res.error) || tr('error.generic')
      }
      const notifyError = (res) => {
        notify(tr('toast.errorPrefix', { msg: errorText(res) }), 'error')
      }
      const focusWall = (id) => {
        setTimeout(() => focusElementById(id), 40)
      }
      const revealTodo = () => {
        if (todoFilter !== 'all') setTodoFilter('all')
        if (todoSort !== 'manual') setTodoSort('manual')
        if (search.trim() !== '') setSearch('')
      }
      const revealAchievement = () => {
        if (achFilter !== 'all') setAchFilter('all')
        if (search.trim() !== '') setSearch('')
      }

      const actions = {
        notify,
        celebrate,
        errorText,
        async addTodo(payload) {
          const res = await store.mutate('addTodo', payload)
          if (res.ok) notify(tr('toast.added'), 'success')
          else notifyError(res)
          return res
        },
        async updateTodo(id, patch, options) {
          const res = await store.mutate('updateTodo', { id, patch })
          if (!res.ok) notifyError(res)
          else if (!options || options.toast !== false) notify(tr('toast.todoUpdated'), 'success')
          return res
        },
        async toggleSubtask(todoId, subId) {
          const res = await store.mutate('toggleSubtask', { todoId, subId })
          if (!res.ok) notifyError(res)
          return res
        },
        async pinTodo(todo) {
          const key = `pin:todo:${todo.id}`
          if (inflightOps.current.has(key)) return { ok: false, code: 'busy' }
          inflightOps.current.add(key)
          try {
            const res = await store.mutate('updateTodo', { id: todo.id, patch: { pinned: !todo.pinned } })
            if (!res.ok) notifyError(res)
            return res
          } finally { inflightOps.current.delete(key) }
        },
        async reorderTodos(ids) {
          if (inflightOps.current.has('reorder')) return { ok: false, code: 'busy' }
          inflightOps.current.add('reorder')
          try {
            const res = await store.mutate('reorderTodos', { ids })
            if (!res.ok) notifyError(res)
            return res
          } finally { inflightOps.current.delete('reorder') }
        },
        async pick() {
          const res = await store.mutate('pick')
          if (!res.ok) notifyError(res)
          return res
        },
        async completeTodo(todo) {
          const key = `complete:${todo.id}`
          if (inflightOps.current.has(key)) return { ok: false, code: 'busy' }
          inflightOps.current.add(key)
          try {
            const res = await store.mutate('completeTodo', { id: todo.id })
            if (!res.ok) { notifyError(res); return res }
            const achievement = res.result && res.result.achievement
            celebrate()
            notify(tr('toast.completed', { title: todo.title }), 'success', achievement ? {
              label: tr('toast.undo'),
              onClick: async () => {
                const back = await store.mutate('restoreAchievement', { id: achievement.id })
                if (back.ok) {
                  notify(tr('toast.undoDone'), 'info')
                  revealTodo()
                  focusWall('tw-todo-wall-title')
                } else notifyError(back)
              },
            } : null)
            // Make sure the new achievement is visible even if its wall was filtered or searched.
            revealAchievement()
            focusWall('tw-todo-wall-title')
            return res
          } finally { inflightOps.current.delete(key) }
        },
        async restoreAchievement(achievement) {
          const key = `restore:${achievement.id}`
          if (inflightOps.current.has(key)) return { ok: false, code: 'busy' }
          inflightOps.current.add(key)
          try {
            const res = await store.mutate('restoreAchievement', { id: achievement.id })
            if (res.ok) {
              notify(tr('toast.restored', { title: achievement.title }), 'info')
              revealTodo()
              focusWall('tw-ach-wall-title')
            } else notifyError(res)
            return res
          } finally { inflightOps.current.delete(key) }
        },
        async deleteTodo(todo) {
          setConfirm({
            title: tr('confirm.deleteTodo.title'),
            body: tr('confirm.deleteTodo.body', { title: todo.title }),
            confirmLabel: tr('confirm.delete'), cancelLabel: tr('confirm.cancel'), tone: 'danger',
            onConfirm: async () => {
              const res = await store.mutate('deleteTodo', { id: todo.id })
              if (res.ok) { notify(tr('toast.deleted'), 'info'); focusWall('tw-todo-wall-title') }
              else notifyError(res)
            },
          })
        },
        async addAchievement(payload) {
          const res = await store.mutate('addAchievement', payload)
          if (res.ok) { celebrate(); notify(tr('toast.achAdded'), 'success') }
          else notifyError(res)
          return res
        },
        async updateAchievement(id, patch) {
          const res = await store.mutate('updateAchievement', { id, patch })
          if (res.ok) notify(tr('toast.achUpdated'), 'success')
          else notifyError(res)
          return res
        },
        async pinAchievement(achievement) {
          const key = `pin:ach:${achievement.id}`
          if (inflightOps.current.has(key)) return { ok: false, code: 'busy' }
          inflightOps.current.add(key)
          try {
            const res = await store.mutate('updateAchievement', { id: achievement.id, patch: { pinned: !achievement.pinned } })
            if (!res.ok) notifyError(res)
            return res
          } finally { inflightOps.current.delete(key) }
        },
        async deleteAchievement(achievement) {
          setConfirm({
            title: tr('confirm.deleteAch.title'),
            body: tr('confirm.deleteAch.body', { title: achievement.title }),
            confirmLabel: tr('confirm.delete'), cancelLabel: tr('confirm.cancel'), tone: 'danger',
            onConfirm: async () => {
              const res = await store.mutate('deleteAchievement', { id: achievement.id })
              if (res.ok) { notify(tr('toast.achDeleted'), 'info'); focusWall('tw-ach-wall-title') }
              else notifyError(res)
            },
          })
        },
        async importData(data, mode) {
          const res = await store.mutate('importData', { data, mode })
          if (res.ok) {
            const imported = (res.result && res.result.imported) || {}
            const skipped = (res.result && res.result.skipped) || 0
            const added = (imported.todos ?? 0) + (imported.achievements ?? 0)
            if (skipped > 0) {
              notify(tr('toast.importedSkipped', { todos: imported.todos ?? 0, ach: imported.achievements ?? 0, skipped }), added > 0 ? 'success' : 'info')
            } else {
              notify(tr('toast.imported', { todos: imported.todos ?? 0, ach: imported.achievements ?? 0 }), 'success')
            }
            revealTodo()
            revealAchievement()
          }
          return res
        },
        async exportData() {
          try { await store.load({ silent: true }) } catch { /* use the latest snapshot we have */ }
          const data = store.getSnapshot().data
          if (!data || ((data.todos || []).length === 0 && (data.achievements || []).length === 0)) {
            notify(tr('toast.exportEmpty'), 'info')
            return
          }
          try {
            const payload = {
              format: 'dsh-todo-wall',
              version: 1,
              exportedAt: new Date().toISOString(),
              todos: data.todos || [],
              achievements: data.achievements || [],
            }
            const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: 'application/json' })
            const url = URL.createObjectURL(blob)
            const anchor = document.createElement('a')
            anchor.href = url
            anchor.download = `todo-wall-backup-${todayStr().replace(/-/g, '')}.json`
            document.body.appendChild(anchor)
            anchor.click()
            anchor.remove()
            setTimeout(() => URL.revokeObjectURL(url), 5000)
            notify(tr('toast.exported'), 'success')
          } catch (error) {
            notify(tr('toast.errorPrefix', { msg: (error && error.message) || String(error) }), 'error')
          }
        },
        async syncDeskbox() {
          if (syncingRef.current) return
          syncingRef.current = true
          setSyncing(true)
          try {
            notify(tr('deskbox.waiting'), 'info')
            const body = await requestJson('deskbox/sync', { method: 'POST' })
            const result = (body && body.result) || {}
            await store.load({ silent: true })
            const created = Number(result.created) || 0
            const updated = Number(result.updated) || 0
            const completed = Number(result.completed) || 0
            const restored = Number(result.restored) || 0
            const removed = Number(result.removed) || 0
            if (completed > 0 || restored > 0) revealAchievement()
            if (completed > 0) celebrate()
            const parts = []
            if (created > 0) parts.push(tr('deskbox.summary.created', { n: created }))
            if (updated > 0) parts.push(tr('deskbox.summary.updated', { n: updated }))
            if (completed > 0) parts.push(tr('deskbox.summary.completed', { n: completed }))
            if (restored > 0) parts.push(tr('deskbox.summary.restored', { n: restored }))
            if (removed > 0) parts.push(tr('deskbox.summary.removed', { n: removed }))
            let summary = parts.length > 0 ? parts.join(tr('deskbox.summary.separator')) : tr('deskbox.summary.nothing')
            const warnings = Array.isArray(result.warnings) ? result.warnings.length : 0
            if (warnings > 0) summary += tr('deskbox.summary.warnings', { n: warnings })
            if (!aliveRef.current) return
            notify(tr('deskbox.synced', { summary }), 'success')
          } catch (e) {
            if (!aliveRef.current) return
            const msg = errorText({ code: e && e.code, error: e && e.message })
            notify(tr('toast.errorPrefix', { msg }), 'error')
          } finally {
            syncingRef.current = false
            if (aliveRef.current) setSyncing(false)
          }
        },
      }

      if (snap.status === 'loading' || !snap.data) {
        if (snap.status === 'error') {
          return h(PageRoot, null,
            h('div', { className: 'tw-state-wrap' },
              h('div', { className: 'tw-state', role: 'alert' },
                h('span', { className: 'tw-state-icon', 'aria-hidden': true }, h(IconInfo, { size: 20 })),
                h('p', { className: 'tw-state-title' }, tr('state.loadError')),
                h('p', { className: 'tw-state-hint' }, tr('state.loadErrorHint')),
                snap.error ? h('p', { className: 'tw-state-hint' }, String(snap.error)) : null,
                h('button', {
                  type: 'button', className: 'tw-btn tw-btn-primary tw-btn-sm',
                  onClick: () => { void store.load({}) },
                }, h(IconRefresh, { size: 14 }), tr('state.retry')),
              )))
        }
        return h(PageRoot, null, h(LoadingView, { tr }))
      }

      const data = snap.data
      const todos = data.todos || []
      const achievements = data.achievements || []
      const stats = data.stats || {}
      const today = stats.today || todayStr()
      const hour = new Date().getHours()
      const period = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
      const quoteKey = `quote.${dayOfYear(today) % 6}`
      const ctxValue = { t, tr, lang, today, actions }

      const pendingHint = (stats.overdue || 0) > 0
        ? tr('stats.pendingHintOverdue', { n: stats.overdue })
        : (stats.dueToday || 0) > 0
          ? tr('stats.pendingHintDueToday', { n: stats.dueToday })
          : tr('stats.pendingHintNone')
      const achievementsHint = stats.nextMilestone
        ? tr('stats.achievementsHintNext', { n: stats.nextMilestone.remaining })
        : tr('stats.achievementsHintAll')

      return h(WallErrorBoundary, { tr },
        h(WallCtx.Provider, { value: ctxValue },
          h(PageRoot, null,
          h('div', { className: 'tw-scroll' },
            h('div', { className: 'tw-content' },
              h('header', { className: 'tw-hero' },
                h('div', { className: 'tw-hero-text' },
                  h('div', { className: 'tw-eyebrow' }, h(Sparkle, { size: 12 }), h('span', null, fmtLongDate(today, lang))),
                  h('h1', { className: 'tw-title' }, tr('page.title'), h('span', { className: 'tw-title-spark', 'aria-hidden': true }, h(Sparkle, { size: 18 }))),
                  h('p', { className: 'tw-subtitle' }, tr(`page.subtitle.${period}`)),
                ),
                h('div', { className: 'tw-hero-actions' },
                  h('button', { type: 'button', className: 'tw-btn tw-btn-ghost', title: tr('action.importTitle'), onClick: () => setImportOpen(true) }, h(IconUpload, { size: 15 }), tr('action.import')),
                  h('button', { type: 'button', className: 'tw-btn tw-btn-ghost', title: tr('action.exportTitle'), onClick: () => { void actions.exportData() } }, h(IconDownload, { size: 15 }), tr('action.export')),
                  deskboxEnabled
                    ? h('button', {
                      type: 'button', className: 'tw-btn tw-btn-ghost', title: tr('deskbox.syncTitle'),
                      disabled: syncing, 'aria-busy': syncing ? 'true' : undefined,
                      onClick: () => { void actions.syncDeskbox() },
                    }, h(IconDeskbox, { size: 15, className: syncing ? 'tw-spin' : undefined }), syncing ? tr('deskbox.syncing') : tr('deskbox.sync'))
                    : null,
                  h('button', {
                    type: 'button', className: 'tw-btn tw-btn-icon', title: tr('action.refreshTitle'), 'aria-label': tr('action.refresh'),
                    disabled: snap.refreshing, onClick: () => { void store.load({}) },
                  }, h(IconRefresh, { size: 16, className: snap.refreshing ? 'tw-spin' : undefined })),
                ),
              ),
              h('div', { className: 'tw-quote' },
                h('span', { className: 'tw-quote-mark', 'aria-hidden': true }, '“'),
                h('span', null, tr(quoteKey)),
                h('span', { className: 'tw-quote-mark', 'aria-hidden': true }, '”'),
              ),
              h('section', { className: 'tw-stats', 'aria-label': tr('page.title') },
                h(StatTile, { icon: h(IconList, { size: 17 }), label: tr('stats.pending'), value: stats.pending || 0, hint: pendingHint }),
                h(StatTile, { icon: h(IconSun, { size: 17 }), tone: 'is-sun', label: tr('stats.doneToday'), value: stats.doneToday || 0, hint: tr('stats.doneTodayHint', { n: stats.doneThisWeek || 0 }) }),
                h(StatTile, { icon: h(IconFlame, { size: 17 }), tone: 'is-flame', label: tr('stats.streak'), value: stats.streak || 0, unit: tr((stats.streak || 0) === 1 ? 'stats.streakUnitOne' : 'stats.streakUnit'), hint: tr('stats.streakHint', { n: stats.longestStreak || 0 }) }),
                h(StatTile, { icon: h(IconTrophy, { size: 17 }), tone: 'is-trophy', label: tr('stats.achievements'), value: stats.totalAchievements || 0, hint: achievementsHint }),
              ),
              h('div', { className: 'tw-toolbar' },
                h('div', { className: 'tw-search' },
                  h(IconSearch, { size: 16 }),
                  h('input', {
                    type: 'text', value: search, placeholder: tr('toolbar.searchPlaceholder'), 'aria-label': tr('toolbar.searchPlaceholder'),
                    autoComplete: 'off', onChange: (event) => setSearch(event.target.value),
                  }),
                  search !== ''
                    ? h('button', {
                      type: 'button', className: 'tw-search-clear', title: tr('toolbar.clearSearch'), 'aria-label': tr('toolbar.clearSearch'),
                      onClick: () => setSearch(''),
                    }, h(IconClose, { size: 13 }))
                    : null,
                ),
                h('div', { className: 'tw-toolbar-meta' },
                  h('span', { className: cx('tw-sync-dot', snap.stale ? 'is-error' : snap.refreshing && 'is-syncing'), 'aria-hidden': true }),
                  h('span', { role: 'status' }, snap.stale ? tr('toolbar.syncError') : snap.refreshing ? tr('toolbar.syncing') : tr('toolbar.synced')),
                ),
              ),
              data.notice && !noticeDismissed
                ? h('div', { className: 'tw-notice', role: 'status' },
                  h(IconInfo, { size: 15 }),
                  h('span', { style: { flex: 1 } }, data.notice),
                  h('button', { type: 'button', className: 'tw-linkbtn', onClick: () => setNoticeDismissed(true) }, tr('notice.dismiss')))
                : null,
              h('div', { className: 'tw-grid' },
                h(TodoWall, { todos, stats, search, onClearSearch: () => setSearch(''), filter: todoFilter, setFilter: setTodoFilter, sort: todoSort, setSort: setTodoSort }),
                h(AchievementWall, { achievements, stats, search, today, filter: achFilter, setFilter: setAchFilter }),
              ),
              h('footer', { className: 'tw-footer' },
                h('span', null, tr('footer.hint')),
                data.dataFile ? h('span', { className: 'tw-path', title: data.dataFile }, tr('footer.dataPath', { path: data.dataFile })) : null,
                h('span', null, tr('footer.autoSync')),
              ),
            ),
          ),
          h(Toasts, { toasts, onDismiss: dismissToast }),
          h(Confetti, { bursts }),
          confirm ? h(ConfirmDialog, { ...confirm, onClose: () => setConfirm(null) }) : null,
          importOpen ? h(ImportDialog, { tr, actions, onClose: () => setImportOpen(false) }) : null,
          ),
        ),
      )
    }

    /* ------------------------------------------------------------------ *
     *  Sidebar entry: icon + pending-count badge
     * ------------------------------------------------------------------ */

    function SidebarIcon({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 36 36', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: 'false', style: { display: 'block' },
      },
        h('path', { d: 'M9.6 5.8h8.8a4 4 0 0 1 4 4v16.4a4 4 0 0 1-4 4H9.6a4 4 0 0 1-4-4V9.8a4 4 0 0 1 4-4z' }),
        h('path', { d: 'M9.8 15.4l2.5 2.5 5-5.2' }),
        h('path', { d: 'M9.8 23.2h8.8M9.8 27.4h6' }),
        h('path', { d: 'M28.2 4.8l1.35 3.65 3.65 1.35-3.65 1.35-1.35 3.65-1.35-3.65-3.65-1.35 3.65-1.35 1.35-3.65z', fill: 'currentColor', stroke: 'none' }),
        h('circle', { cx: 30.2, cy: 17.6, r: 1.15, fill: 'currentColor', stroke: 'none', opacity: 0.85 }),
      )
    }

    function SidebarBadge({ wide, active, store, t }) {
      const snap = useWallStore(store)
      const count = snap.data ? snap.data.todos.length : 0
      if (count === 0) return null
      const label = format(t, 'badge.aria', { n: count })
      const display = count > 99 ? '99+' : String(count)
      return h('span', {
        'aria-label': label,
        title: label,
        style: {
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          minWidth: wide ? 22 : 17, height: wide ? 19 : 17, padding: wide ? '0 6px' : '0 3px',
          borderRadius: 999, fontSize: 11, fontWeight: 600, lineHeight: 1,
          fontVariantNumeric: 'tabular-nums',
          color: 'var(--dsw-alias-label-primary)',
          background: active
            ? 'color-mix(in srgb, var(--dsw-alias-state-business-primary) 24%, transparent)'
            : 'color-mix(in srgb, var(--dsw-alias-state-business-primary) 14%, transparent)',
          boxShadow: wide ? 'none' : '0 0 0 1.5px var(--dsw-alias-bg-base)',
        },
      }, display)
    }

    /* ------------------------------------------------------------------ *
     *  Client plugin entry
     * ------------------------------------------------------------------ */

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'todo-wall: dictionaries')
        const t = ctx.locale.bind(NS)
        const store = createWallStore()
        ctx.effect(() => store.start(), 'todo-wall: store sync')
        const getLang = () => {
          try {
            const current = ctx.locale.getLocale()
            return current && current.active ? current.active : 'zh'
          } catch { return 'zh' }
        }

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ store, getLang }),
        }, WallPage))

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: -1,
          locale: NS,
          label: () => t('panel'),
        }, SidebarIcon))

        ctx.slots.inject('sidebar.panellist.trailing', () => ctx.slots.register({
          name: 'sidebar.panellist.trailing',
          id: PANEL_ID,
          order: -1,
          locale: NS,
          inject: () => ({ store }),
        }, SidebarBadge))
      },
    }
  },
})
