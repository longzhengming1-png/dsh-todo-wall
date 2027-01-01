# dsh-todo-wall 工程报告

> **项目**：dsh-todo-wall（待办墙 · 成就墙）——DeepSeek Harness（DSH）本地插件
> **版本**：1.0.0 ｜ **报告日期**：2027-01-01 ｜ **许可**：MIT
> **仓库**：<https://github.com/longzhengming1-png/dsh-todo-wall>
> **运行基线**：DeepSeek Harness 0.4.0-rc.2 ｜ Node.js ≥ 22 ｜ 零第三方依赖、零构建步骤

---

## 目录

1. [摘要](#1-摘要)
2. [背景与目标](#2-背景与目标)
3. [需求对照](#3-需求对照)
4. [系统总览](#4-系统总览)
5. [功能规格](#5-功能规格)
6. [数据设计](#6-数据设计)
7. [统计口径与推荐算法](#7-统计口径与推荐算法)
8. [接口设计](#8-接口设计)
9. [客户端设计](#9-客户端设计)
10. [宿主端设计](#10-宿主端设计)
11. [安全与隐私](#11-安全与隐私)
12. [可靠性与性能](#12-可靠性与性能)
13. [兼容性与国际化](#13-兼容性与国际化)
14. [测试与验证](#14-测试与验证)
15. [已知限制与后续路线](#15-已知限制与后续路线)
16. [文件清单](#16-文件清单)
17. [附录](#17-附录)

---

## 1. 摘要

**dsh-todo-wall** 是给 DeepSeek Harness（DSH）做的本地个人插件。它在 DSH 左侧边栏最上方放一个常驻的「待办墙」入口，点开后是同一面墙上的两个区域：

- **待办墙**：记录想做的事，每条可以带自己的详细说明，并支持优先级、截止日期、标签、子任务、置顶、拖动/上下移动排序、筛选、搜索、四种排序和「帮我挑一件」。
- **成就墙**：记录已经做到的事。在待办上点一下左侧圆圈即可完成，该待办会自动挂到成就墙（记录完成日期、说明、标签、子任务快照，并按重要程度配金/银/铜牌）；也可以手动记录任何成就。误点可以撤销或「移回待办」。

它要解决的核心问题是「打开 DSH 后不知道干什么」：打开就能看到待办和进度，空墙时给出可一键添加的灵感小事，还能直接问 DSH 助手「我现在该干嘛」——助手通过 `todo_wall` 工具读取这面墙并推荐一件先做。

除核心需求外，项目还交付了：里程碑徽章、连续达成天数、最近 7 天完成柱状图、每日一句、彩带庆祝、导入/导出、每日自动备份与损坏恢复、跨午夜自动滚动、跨标签页/助手同步、中英双语、完整键盘与读屏支持、中文输入法守卫、错误边界、错误码本地化，以及面向 Agent 的 11 个动作。

**规模**：运行时代码约 5,030 行（浏览器端 3,273 行 + 宿主端 1,637 行 + 入口 120 行），测试与校验脚本约 446 行；运行时**不依赖任何第三方包**，`client.js` 只使用 DSH 浏览器基线的 `react` / `react-dom`。

---

## 2. 背景与目标

### 2.1 背景

用户经常在打开 DeepSeek Harness 后陷入「无所事事、不知道该干什么」的状态。与此同时：

- 想做的事散落在脑子里或聊天里，没有一处稳定、低摩擦的落点；
- 做过的事缺少正反馈，很容易被忽略；
- 通用的待办工具与 DSH 是割裂的，需要切换应用；而 DSH 自带的会话内计划（`todo_write`）只属于单次会话，不是跨会话的「个人墙」。

### 2.2 设计目标

| 编号 | 目标 | 落地方式 |
| --- | --- | --- |
| G1 | 打开 DSH 就能看到，一步直达 | 左侧边栏全局面板入口（`order: -1`，排在最上）+ 待办计数徽标；主面板一键打开 |
| G2 | 记录零摩擦，但能承载长内容 | 标题回车即添加；详细说明可展开；单条说明上限 20,000 字符 |
| G3 | 完成有正反馈，误点可挽回 | 彩带 + 带「撤销」的提示 + 自动进入成就墙 + 卡片上「移回待办」 |
| G4 | 数据完全归用户，离线可用 | 本机单个可读 JSON 文件；无网络请求、无账号、无遥测 |
| G5 | 人机共用一个真相 | 浏览器与 Agent 工具走同一套 `WallStore` 动作；系统提示动态摘要 |
| G6 | 不脆、不丢数据 | 串行写队列、草稿克隆后原子写、每日备份、损坏另存、错误边界、连点锁 |
| G7 | 像 DSH 的一部分 | 主题 token、宿主侧边栏/主面板槽位、本地化服务、键盘与读屏规范 |

### 2.3 非目标（本期不做）

- 多用户、云同步、多设备实时同步；
- 系统级提醒推送 / 定时提醒；
- 附件上传、富文本/Markdown 渲染（说明按纯文本保留换行显示）；
- 让 Agent 在未获用户同意时自行完成/删除条目（工具说明约束，非强制拦截）；
- 发布到 npm（本仓库以本地插件目录 / tarball 方式安装）。

---

## 3. 需求对照

| 编号 | 用户原始诉求 | 交付 | 对应章节 |
| --- | --- | --- | --- |
| R1 | 一个像「任务待办」的东西，能在墙上添加待办事项 | 待办墙：添加、编辑、删除、置顶、排序、筛选、搜索 | 5.3 |
| R2 | 每一个事项都可以有自己添加的详细说明 | 每条待办可写多行详细说明（上限 20,000 字符）；添加时展开填写、卡片上可展开阅读、编辑时可改；另有子任务清单承载「分步说明」 | 5.3 |
| R3 | 同一面墙的另一区域是「成就墙」，可自己添加成就 | 右栏成就墙：手动记录（标题、说明、日期、徽章、标签），可编辑、置顶、删除 | 5.4 |
| R4 | 待办通过点击「已完成」让它进入成就墙 | 卡片左侧圆圈即完成按钮；点击后待办原子地移入成就墙并保留完整快照；6.5 秒内可撤销，之后可「移回待办」 | 5.3 / 5.4 / 6.4 |
| R5 | 入口放在左边侧边栏比较显眼的位置 | `sidebar.panellist` 全局面板入口，`order: -1` 排在所有面板之上，图标 +「待办墙」名称 + 待办数量徽标；不依赖是否打开会话 | 5.1 |
| R6 | 可以在需求基础上猜测需求、增加额外内容、越丰富越好 | 在核心之上增加了：子任务、优先级、截止日期、标签、置顶、排序/拖动、「帮我挑一件」、空墙灵感、里程碑、连续天数、7 天图、每日一句、彩带、导入导出、备份恢复、Agent 工具、系统提示摘要、中英双语、无障碍等（见 §5） | 5 |

---

## 4. 系统总览

### 4.1 运行环境与形态

- **宿主**：DSH 0.4.0-rc.2，桌面端/Web 端共用同一 Web GUI（本机回环 HTTP）。
- **插件形态**：一个 DSH bundle（`dsh.bundle.patch` 指向 `cordis.patch.yml`，插入一行 Host 插件 `todo-wall`），同时声明 `dsh.client` 浏览器半边（`platform: web`，`immediately: true`）。
- **组成**：
  - **Host 半边**（`index.js` + `lib/`）：Node ESM；装配数据存储、HTTP 路由、Agent 工具、系统提示段。
  - **Client 半边**（`client.js`）：经典脚本，通过 `window.__ModuleLoader__.load({ id, factory })` 注册；只 `require('react')` 与 `require('react-dom')`。
  - **数据**：`$DSH_HOME/todo-wall/data.json`（默认 `~/.dsh/todo-wall/data.json`），可被配置覆盖。
- **零依赖**：不导入 `@deepseek-ai/*`，无 `node_modules`、无安装脚本、无打包步骤；`files` 直接列出全部运行时文件。

### 4.2 架构图

```mermaid
flowchart LR
    subgraph Browser["DSH Web GUI（浏览器 / Electron 渲染进程）"]
        SB["侧边栏<br/>sidebar.panellist + trailing"]
        PG["主面板 WallPage<br/>main['todo-wall']"]
        ST["客户端共享 store<br/>createWallStore()"]
        SB --> ST
        PG --> ST
    end

    subgraph Host["DSH Host（Node）"]
        RT["HTTP 路由<br/>/api/todo-wall/*"]
        STORE["WallStore<br/>串行队列 · 原子写 · 每日备份"]
        MODEL["model.js<br/>归一化 · 统计 · pick"]
        TOOL["todo_wall Agent 工具"]
        GUIDE["系统提示段<br/>todo-wall:awareness"]
        DATA[("~/.dsh/todo-wall/data.json")]
        RT --> STORE
        TOOL --> STORE
        STORE --> MODEL
        STORE --> DATA
        GUIDE -. "每次组装读取快照" .-> STORE
    end

    ST -- "GET state 每 6 秒 / 窗口聚焦" --> RT
    ST -- "POST action" --> RT
    AGENT["DSH 助手 / 子代理"] --> TOOL
    PROMPT["Prompt 组装"] --> GUIDE
```

### 4.3 关键数据流

1. **浏览器读取**：`createWallStore()` 在插件加载时立即 `GET state`；之后每 6 秒静默轮询，窗口重新获得焦点或页面从后台恢复时也会立刻同步。
2. **浏览器写入**：所有 UI 动作 → 客户端 store 的串行 `mutate(action, payload)` → `POST /action` → 路由 → `WallStore.mutate()` → `applyAction(draft)` → 写入临时文件、`fsync`、重命名 → 返回 `{ result, snapshot }`；客户端用服务端快照整体替换本地快照。
3. **Agent 读取/写入**：`todo_wall` 工具 `execute()` 直接调用同一个 `WallStore`（与 HTTP 走同一个串行队列），因此人和助手不会互相覆盖；页面在下一轮询（≤6 秒）看到助手改动，助手在下一轮提示组装看到页面改动。
4. **系统提示**：`todo-wall:awareness` 段的 `text` 是函数，每次 prompt 组装时读取 `store.getSnapshot()`，生成「当前待办/成就/连续天数 + 最靠前 5 件待办」摘要；不缓存、不落盘。
5. **跨午夜**：`getSnapshot()` 每次按当前时间重算 `stats`；客户端在 `accept()` 里除 `revision` 外还比较 `stats` 序列化结果，因此即使没有写入、`revision` 未变，跨日后也会采用新快照并重新渲染。

---

## 5. 功能规格

> 以下为 1.0.0 已实现并验证（或明确标注未实测）的全部功能。

### 5.1 侧边栏入口与徽标

- **入口**：注册到 `sidebar.panellist`（root 作用域 list），`id: 'todo-wall'`，`order: -1`。在当前 profile 的已装面板中排第一，位于「插件」之上；点击后由宿主 `ctx.layout.selectPanel('todo-wall')` 在 `main` 键控槽位渲染页面。
- **图标**：内联 SVG（36 网格，`currentColor` 描边），主体是带勾选与两行文字的便签，右上角一颗四角星与一个小圆点；随侧栏选中/悬停着色。插件管理页使用彩色 `icon.svg`（蓝底白勾便签 + 带深色描边的金色星星）。
- **标签**：`label: () => t('panel')`，中文「待办墙」，英文「Todo wall」；随语言切换。
- **待办计数徽标**：注册到 `sidebar.panellist.trailing`（同一 `id`）。显示当前待办数；`> 99` 显示 `99+`；为 0 时不渲染。样式为圆角胶囊：`label-primary` 文字 + 品牌蓝 14%/24% 混合底，`aria-label="待办墙：N 件待办"`（英文 `Todo wall: N pending`），`title` 同文案。折叠成图标栏时缩小（17px 高）并带一圈底色描边叠在图标右上角。
- **不注册 `sidebar.panellist.actions`**：没有其它插件注册该槽位时，宿主不会渲染「更多」菜单或取消固定入口，入口始终显示；若将来有插件注册，宿主按其固定/取消固定规则处理。
- **不依赖会话**：入口与主面板均为 root 作用域，不要求打开某个 Session；切换会话不会关闭页面。

### 5.2 顶部概览

- **日期**：本地化长日期（如「2027年1月1日 周五」/「Fri, Jan 1, 2027」）。
- **问候**：按本地小时切换「早上好 / 下午好 / 晚上好」+ 固定副标题；每分钟静默重渲染一次，不会停在打开页面时的时段。
- **每日一句**：6 条鼓励文案，按日期序数取模轮换，当天固定。
- **统计块（4 个）**：
  1. **待办中**：待办总数；提示优先显示「N 件已逾期」→「N 件今天到期」→「慢慢来，一件件做」。
  2. **今日完成**：`stats.doneToday`；提示「本周 N 项」。
  3. **连续达成**：`stats.streak` + 单位（英文单复数区分 `day`/`days`）；提示「最长 N 天」。
  4. **成就总数**：`stats.totalAchievements`；提示「再完成 N 项点亮下一枚徽章」或「所有里程碑都已点亮」。
- **操作**：导入、导出备份、刷新（图标按钮，刷新时旋转）；同步状态点 + 文案（同步中 / 已自动保存到本机 / 同步失败，稍后会自动重试）。
- **搜索框**：同时过滤两堵墙（标题、说明、标签，忽略大小写）；有内容时显示清除按钮。
- **提示条**：服务端 `notice`（数据文件损坏恢复等）在顶部显示，带「知道了」收起按钮。

### 5.3 待办墙

| 功能 | 行为细节 |
| --- | --- |
| 添加 | 顶部输入框：标题（必填，≤200 字符，回车提交）；「添加详细说明」展开多行说明（≤20,000 字符）；「优先级、截止日期、标签」展开优先级三档（不急/普通/重要）、`<input type="date">` 截止日、逗号分隔标签（≤8 个，每个 ≤24 字，自动去重、去 `#`）。提交中按钮禁用并显示「保存中…」；成功后只清空仍等于提交值的字段，并保持输入框聚焦；空标题给出内联错误。 |
| 完成 | 卡片左侧 20px 圆圈（`role="checkbox"`，`aria-checked="false"`，标签「标记完成：{标题}」）；点击后进入 busy 脉冲态，成功则卡片消失、彩带触发、提示「太棒了！「标题」已挂上成就墙」+「撤销」。`completeTodo` 在服务端原子完成「从待办移除 + 写入成就」；重要→金牌、普通→银牌、不急→铜牌。 |
| 卡片 | 标题、徽章（重要/不急、今天到期/明天到期/已逾期 N 天/日期到期、置顶）、说明（>72 字符或多行时折叠 3 行，可展开/收起，`aria-expanded` + `aria-controls`）、子任务进度条（`role="progressbar"`）+ 可直接勾选的清单（`role="checkbox"`）、标签。 |
| 编辑 | 铅笔按钮进入卡片内联表单：标题、详细说明、优先级、截止日期、标签、子任务编辑器（勾选/改文字/删除/回车添加，空态提示「把大事拆成几步，会更容易开始」）。保存/取消；错误内联显示。 |
| 子任务 | 卡片视图中的勾选调用服务端原子动作 `toggleSubtask`（不会因为并发勾选不同子任务而互相覆盖）；编辑模式下的改动随「保存」一次性提交；完成待办时子任务快照进入成就。 |
| 整理 | 置顶（置顶项始终排在非置顶之前）；上移/下移（同一置顶分组内）；拖动底部操作栏最左侧把手（仅「手动排序 + 全部 + 无搜索」启用，且只在同一置顶分组内生效）。松手后拖动的卡片落到目标卡片的位置（向上拖到目标之前、向下拖到目标之后）；目标卡片显示描边+柔光圈高亮；拖动中的卡片半透明。 |
| 筛选 | 全部 / 置顶 / 重要 / 有截止（`aria-pressed`）。 |
| 排序 | 手动排序（默认，按服务端 `order`）/ 最新添加（`createdAt` 倒序）/ 按截止日期（无截止排最后）/ 按重要程度（高→普通→低）；除手动外均保持置顶优先。 |
| 计数 | 墙标题旁胶囊显示当前可见数量；筛选/搜索生效时显示「可见/总数」（如 `2/5`），`title` 给出完整分数。 |
| 帮我挑一件 | 请求服务端 `pick`（只读）；若当前有筛选/搜索/非手动排序会先重置为「全部 + 手动排序」并清空搜索，然后高亮目标卡片、滚动到可见，并在列表上方显示推荐条：推荐语、标题、理由、按钮「换一件」「知道了」。待办为空时按钮禁用。 |
| 空墙灵感 | 待办为 0 时显示插画、标题、说明与最多 8 条一键可加的小事（如「整理桌面 5 分钟」「读 10 页书」「写下明天最重要的三件事」…）；已存在的同名标题自动滤掉；请求进行中全部禁用防连点；添加成功后焦点回到标题输入框。 |
| 删除 | 打开确认对话框（默认聚焦「取消」，Tab 陷阱，Esc 关闭，焦点归还）；确认后删除并提示「已删除」，焦点移到待办墙标题。 |
| 空匹配 | 有筛选/搜索但无结果时显示「没有符合条件的待办」。 |
| 草稿保护 | 编辑草稿保存在插件本次会话的内存注册表（`todo:<id>`）；卡片因筛选/搜索/「帮我挑一件」/置顶移动而卸载后回来，仍处于编辑态且输入完整；保存/取消后清除；条目真正被删除后自动清理。刷新页面或重载插件会丢弃未保存草稿（不落盘）。 |

### 5.4 成就墙

| 功能 | 行为细节 |
| --- | --- |
| 自动进入 | 待办完成时生成成就：`title`、`notes`、`date`（完成当天本地日期）、`medal`（按优先级映射）、`tags`、`priority`、`dueAt`、`subtasks`（快照）、`todoId`、`todoCreatedAt`、`source: 'todo'`、`createdAt/updatedAt`。 |
| 手动添加 | 成就墙头部的「记录一项成就」按钮展开表单（与待办墙的「帮我挑一件」对称；空墙时表单默认展开，按钮在表单打开期间隐藏；表单位于里程碑/7 天图下方）：标题（必填）、说明、完成日期（默认今天，`<input type="date">`）、徽章（金/银/铜/不挂徽章，带色点）、标签。成功后彩带 + 提示「已挂上成就墙，为自己鼓掌！」并聚焦成就墙标题；提交期间若用户已在输入下一条，只清空未改动的字段并保持表单打开。 |
| 卡片 | 40px 奖牌图形（金/银/铜渐变 + 五角星 + 绶带；「不挂徽章」用品牌蓝）、标题、来源胶囊（「由待办完成」带箭头 / 「手动记录」带铅笔）、成就日期（本地化长日期）、置顶徽章（「已置顶」）、说明（可展开）、完成时的子任务统计（如「完成时的子任务 1/3」）、标签。奖牌类型同时以视觉隐藏文本提供给读屏。 |
| 编辑 | 内联表单：标题、说明、日期、徽章、标签；草稿保护与待办编辑一致（`ach:<id>`）。 |
| 删除 | 二次确认；提示「已从成就墙移除」；焦点移到成就墙标题。 |
| 置顶 | 置顶优先；置顶徽章与按钮状态同步。 |
| 移回待办 | 仅 `source: 'todo'` 的成就显示「移回待办」（`aria` 标题说明「还没做完？把它移回待办墙」）；点击后服务端原子地把成就移回待办（恢复原 `todoId`、`todoCreatedAt`、优先级、截止日期、标签、子任务），并重置待办墙筛选/排序/搜索确保可见。按钮在请求期间禁用，动作层另有并发锁防双击重复。 |
| 里程碑 | 目标序列 `1, 3, 5, 10, 20, 50, 100, 200, 500`；进度条从上一档到下一档的区间进度；文字「下一里程碑：累计 X 项成就，还差 N 项」/「所有里程碑徽章都已点亮！」；9 个胶囊：已点亮（实心强调底 + 对勾）、下一个（虚线描边）、未到达（浅色）；每个胶囊有 `role="img"` 与读屏标签「累计 X 项：已点亮 / 下一个目标 / 尚未点亮」；头部显示「已点亮 N/9 枚里程碑」。 |
| 最近 7 天 | 7 根柱（含今天）；高度按当天完成数相对最大值归一（非零至少 18%，零为 4px 细条）；今天高亮；柱下标签为星期缩写，今天显示「今天」；整图 `role="img"`，`aria-label` 为「最近 7 天共完成 N 项：周三 2、周四 0、…」（英文 `Last 7 days: N completed (…)`）；每柱另有完整日期+数量的 `title`。 |
| 筛选 | 全部 / 来自待办 / 手动记录 / 本月（按 `date` 前缀 `YYYY-MM`）。 |
| 空墙 | 奖牌插画 +「成就墙在等第一枚徽章」+ 说明「完成一件待办，它就会自动挂上来；也可以手动记下任何你做到的事…」。 |
| 排序 | 置顶优先 → 成就日期倒序 → 创建时间倒序。 |

### 5.5 全局反馈与交互

- **彩带**：完成待办或添加成就时触发约 30 片彩带（圆点/彩带/方块三种形状，随机起点、位移、旋转、延迟，1.45s 动画，1.7s 后清理）；`prefers-reduced-motion: reduce` 时直接不播放；组件卸载时清理计时器。
- **Toast**：位于视口顶部居中，`top: max(22px, var(--dsh-frame-overlay-top, 22px))`（避开 macOS 标题栏/交通灯区域）；最多同时保留 4 条；普通 3.4 秒、带动作 6.5 秒自动消失；成功/信息/错误三种图标语气；错误使用警示色；带「撤销」的完成提示可点击撤销。Toast 容器常驻 DOM（空时也在），作为 `aria-live="polite"` 区域，确保读屏从第一条开始就能播报。
- **焦点管理**：完成→待办墙标题；移回/撤销→对应墙标题；添加成就→成就墙标题；保存/取消编辑→该卡片编辑按钮；添加待办/灵感→标题输入框；删除确认/导入关闭→归还触发按钮（若已卸载则由动作层把焦点送到墙标题）。墙标题 `tabIndex=-1` 且无可见轮廓。
- **对话框**：`role="dialog"`、`aria-modal="true"`、`aria-labelledby`；打开后聚焦 `data-autofocus` 元素（删除确认默认「取消」）；Tab/Shift+Tab 焦点陷阱；Esc 关闭（请求进行中不关闭）；遮罩点击关闭；关闭后焦点归还。Portal 渲染到 `document.body`，位于 `z-index: 1200`。
- **错误边界**：`WallErrorBoundary` 捕获页面渲染异常，显示「待办墙出了点小状况 / 你的数据还在本机 / 重新加载」恢复卡片，避免整页空白。

### 5.6 数据、备份与同步

- **数据文件**：`$DSH_HOME/todo-wall/data.json`（`DSH_HOME` 未设时为 `~/.dsh`）；可用配置 `dataFile` 指向任意绝对路径；首次写入时创建。
- **原子写**：写入同目录临时文件 → `fsync` → 关闭 → `rename` 覆盖；失败时清理临时文件并抛出 `write_failed`，内存状态保持不变。
- **串行化**：每个 `WallStore` 实例有一条 Promise 队列；HTTP 动作与 Agent 工具动作共用它；每个动作在 `structuredClone(state)` 的私有副本上执行，写入成功后才替换 `this.state`。
- **每日备份**：每个实例每天第一次写入前，把现有 `data.json` 复制到 `backups/data-YYYY-MM-DD.json`，仅保留最近 14 份（按文件名排序删除最旧）。备份失败只记日志、不阻塞保存。首次创建文件那天没有旧文件可备份。
- **损坏恢复**：读取时 JSON 解析失败 → 把原文件另存为 `data.corrupt-<ISO 时间>.json` → 从空墙开始 → 快照 `notice` 提示，页面顶部可关闭；原文件即使复制失败也不会被覆盖。
- **归一化**：加载与导入都经 `normalizeDoc`：无效条目丢弃、重复 id 重新生成、缺失 id 补齐、非法日期/标签/子任务清理、旧版本字段缺失可容忍。
- **导入**：接受本插件导出的 JSON（`{format, version, exportedAt, todos, achievements}`）、带 `data` 包装的对象或裸 `{todos, achievements}`。
  - 客户端先校验 JSON 可解析且至少有一条带字符串标题的待办或成就（否则提示「备份里没有找到带标题的待办或成就」）；
  - 「合并」：保留现有条目，只加入 id 不冲突的条目；没有 id 的条目分配新 id；按 id 跳过已存在条目并统计 `skipped`；
  - 「覆盖」：红色警示 + 必须勾选「我确认覆盖现有两堵墙上的全部内容」才能提交（按钮变红）；服务端以导入内容整体替换并重新编号待办顺序；
  - 完成后提示新增与跳过数量（全部跳过时用提示语气），并重置两墙筛选/搜索以展示导入结果。
- **导出**：先静默拉取一次最新状态；全墙为空时提示「暂时没有数据可导出」；否则生成 `todo-wall-backup-YYYYMMDD.json` 下载（`Blob` + 临时 `<a>`），提示「备份文件已开始下载」。
- **同步**：客户端 store 每 6 秒静默轮询；`visibilitychange` 回到可见、`window focus` 立即拉取；手动刷新按钮显示旋转与「同步中…」。静默失败不打断当前画面，但置 `stale` 标记，工具栏显示「同步失败，稍后会自动重试」与红点；下一次成功后恢复。`revision` 防回退：旧响应不会覆盖新快照；`stats` 变化（跨午夜/跨时段）即使 `revision` 未变也会被采用。
- **跨午夜**：日期、问候、每日一句、逾期/今日到期徽章、连续天数、7 天图「今天」、本月筛选都会在下一轮同步或分钟级时钟刷新后更新，无需写操作或刷新页面。

### 5.7 Agent 工具 `todo_wall`

- **注册**：`ctx.inject(['tools'], ...)` 时注册；`config.tools: false` 可关闭。
- **描述**：向模型说明两堵墙的含义、适用场景（问「该干嘛」用 `pick`/`list`；提到要做的事用 `add`；说完成了先 `list` 再 `complete`，找不到就 `add_achievement`）、以及「完成、修改、删除、移回已有条目之前必须得到用户明确同意；只读的 `list`/`pick`/`stats` 不需要」。
- **参数**：`action`（必填，枚举 11 个）、`id`、`title`、`notes`、`priority`（low/normal/high）、`tags`、`dueAt`、`date`、`medal`（gold/silver/bronze/none）、`pinned`、`subtasks`（字符串或 `{text, done}` 数组）、`status`（pending/all/achievements）、`query`、`limit`（默认 30，最大 100）；`additionalProperties: false`。
- **输出**：`output.schema` 要求 `ok`（boolean）与 `summary`（string），允许附加 `items`（数组）、`stats`（对象）、`pick`（对象）；`render` 直接把 `summary` 作为文本块返回。空墙 `pick` 时**不带 `pick` 字段**（避免 null 不符合 object schema）。
- **动作一览**：

| action | 说明 | 返回摘要示例 |
| --- | --- | --- |
| `list` | 查看待办 / 成就 / 两者；可按 `query` 模糊过滤、`limit` 截断 | 分节列出条目（id、标题、徽章、截止相对天数、置顶、标签、子任务勾选、说明 160 字预览）+ 末尾统计；超出显示「…还有 N 条没有显示」 |
| `add` | 添加待办 | `已加入待办墙：` + 条目详情 |
| `update` | 修改待办（至少一个字段） | `已更新待办：` + 更新后详情；无字段时 `ok:false` 并解释 |
| `complete` | 完成待办并生成成就 | `已把待办标记为完成，并挂上成就墙：` + 成就详情 + 提示可 `update_achievement` 补心得 |
| `remove` | 删除待办 | `已从待办墙删除条目 <id>。` |
| `restore` | 把待办来源的成就移回待办 | `已把这项成就移回待办墙：` + 恢复后的待办详情 |
| `add_achievement` | 手动记录成就 | `已记录到成就墙：` + 详情 |
| `update_achievement` | 修改成就 | `已更新成就：` + 详情 |
| `remove_achievement` | 删除成就 | `已从成就墙删除条目 <id>。` |
| `pick` | 只读推荐一件待办 | `推荐先做这一件（理由）：` + 待办详情 + 「待办墙里还有 N 件…」；空墙时说明没有可推荐的事并建议 `add` |
| `stats` | 只读统计 | 今天日期、待办/成就数量拆分、今日/本周/本月、当前/最长连续、下一里程碑或全点亮、常用标签 |

- **错误语义**：所有预期错误（`WallError`）作为正常工具结果返回 `{ ok: false, summary: '操作没有成功：…(code)', error: { code, message } }`，不抛出异常；未知 action 返回可用列表；其他异常兜底为 `操作失败：…`。
- **示例对话**：
  - 「我现在该干嘛？」→ `pick` → 助手转述推荐与理由；
  - 「帮我记一下：周末前把书桌收拾好，顺便买个收纳盒」→ `add`（说明里带收纳盒）；
  - 「那个整理桌面我做完了」→ `list` 找到 → `complete`；
  - 「我上周坚持早睡了五天」→ `add_achievement`。

### 5.8 系统提示动态摘要

- 段名 `todo-wall:awareness`，`order: 3030`；`text` 为函数，每次组装实时读取快照；`config.guidance: false` 可关闭。
- 内容：两堵墙的定位与 `todo_wall` 用法；当前日期、待办数（逾期/今天到期/置顶）、成就数（今日/本周/本月）、连续天数；最靠前的 5 件待办（标题、逾期/今天到期/重要/置顶标记、40 字说明预览、id）；以及四条行为建议（「不知道干什么」时 `pick` 并只建议一件小而具体的；提到想做的事可 `add`；说完成时先 `list` 再 `complete`，找不到就 `add_achievement`；改/删/完成/移回前先征得同意；转述时不暴露内部 id）。
- 实测中它随真实数据变化：子代理写入测试条目时摘要列出这些条目，清理后自动回到空墙描述。

### 5.9 配置

行 id `todo-wall`，`config` 整块替换语义：

| 键 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `dataFile` | string | `''` | 空 = `$DSH_HOME/todo-wall/data.json`；可填绝对路径 |
| `tools` | boolean | `true` | 是否注册 `todo_wall` Agent 工具 |
| `guidance` | boolean | `true` | 是否注入系统提示动态摘要（每轮多一小段） |

未知键被忽略；非对象配置回落默认值；`tools`/`guidance` 仅在严格等于 `false` 时关闭。

### 5.10 国际化

- 界面字典 `todoWall` 命名空间，中文（主）与英文各 **250 个键**，键集合与占位符一一对应；其它语言由 DSH 语言回退链落到英文。
- 日期/星期/时间格式随语言（中文 `zh-CN`，其它 `en-US`）。
- 服务端错误使用稳定 `code`，客户端按 `error.<code>` 映射（19 个错误码 + `generic` 兜底），英文界面不会出现中文报错；没有映射时退回服务端原文或 `HTTP <status>`。
- 插件管理页元数据 `locale/zh.json`、`locale/en.json`：标题、说明、详情文档路径（`docs/DETAIL.zh.md` / `docs/DETAIL.md`，各自只有一张界面截图 `docs/preview.png`）。

### 5.11 无障碍与键盘

- 语义：主区域 `<section aria-labelledby>`；墙标题 `<h2>`；卡片标题 `<h3>`；表单 `<label>` + `aria-label`；筛选 chips `aria-pressed`；完成/子任务为 `role="checkbox"` + `aria-checked`；进度条 `role="progressbar"`；里程碑胶囊、7 天图、奖牌均有读屏文本；说明展开按钮带 `aria-expanded`/`aria-controls`。
- 键盘：Tab 顺序覆盖全部控件；拖拽把手 `tabIndex=-1`（键盘用上移/下移按钮）；hover 才显现的卡片操作在 `:focus-within` 时显示；对话框焦点陷阱与归还；焦点可见样式统一 `2px` 品牌蓝轮廓。
- 输入法：标题/标签等单行输入在 Enter 且 `isComposing`（或 keyCode 229）时不触发提交；子任务输入与笔记框的 Enter/Ctrl+Enter 快捷提交同样有守卫。
- 动效：`prefers-reduced-motion` 下禁用过渡与动画，隐藏彩带。
- 触控：`pointer: coarse` 下输入字号 16px，按钮/芯片/勾选框放大（勾选框 24px，搜索清除 32px）。

### 5.12 错误处理一览

| 场景 | 表现 |
| --- | --- |
| 首次加载失败 | 居中错误卡片：标题、提示、错误详情、重试按钮 |
| 静默同步失败（已有数据） | 保留当前数据，工具栏显示同步失败与红点；恢复后自动消失 |
| 动作校验失败 | 表单内联错误或错误 Toast（按错误码本地化） |
| 条目被并发删除/完成 | 服务端 404 `not_found`；卡片动作 Toast 提示「这条内容已经不在了…」；编辑表单内联显示 |
| 手动成就移回待办 | 服务端拒绝 `not_from_todo`，Toast 说明只有待办来源的成就可移回（UI 本身不显示该按钮） |
| 写入失败（磁盘/权限） | `write_failed`；内存状态不变；Toast 提示检查磁盘或权限 |
| 数据文件损坏 | 另存损坏副本，从空墙启动，顶部提示可关闭 |
| 渲染异常 | 错误边界恢复卡片 +「重新加载」 |
| 请求体过大 / 非 JSON / 跨源 | 413 / 400 / 415 / 403，统一 `{ ok:false, error:{ code, message } }` |

---

## 6. 数据设计

### 6.1 存储位置

```
$DSH_HOME/todo-wall/
├── data.json                      # 当前状态（首次写入时创建）
├── backups/
│   └── data-YYYY-MM-DD.json       # 每日备份，保留最近 14 份
└── data.corrupt-<ISO 时间>.json    # 仅在数据文件无法解析时生成
```

### 6.2 文档结构

```json
{
  "version": 1,
  "revision": 84,
  "createdAt": "2026-12-31T11:07:42.241Z",
  "updatedAt": "2027-01-01T04:20:11.000Z",
  "todos": [ /* Todo[]，按 order 存储 */ ],
  "achievements": [ /* Achievement[] */ ]
}
```

> `revision` 每次成功写入 +1（`importData` 等也只加 1）；`stats`、`dataFile`、`notice`、排序后的列表是 `getSnapshot()` 的派生字段，不落盘。

### 6.3 Todo 字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | `t-` + 7 位 base36，生成时避开现有待办 id 与成就中保留的 `todoId` |
| `title` | string | 必填，单行化，≤200 字符 |
| `notes` | string | 多行详细说明，保留换行，≤20,000 字符，控制字符被剔除 |
| `priority` | `low` \| `normal` \| `high` | 默认 `normal`；完成时映射金/银/铜牌 |
| `tags` | string[] | ≤8 个，每个 ≤24 字符，去重（忽略大小写），去掉前导 `#` |
| `dueAt` | string \| null | `YYYY-MM-DD`（本地日历日）；非法值拒绝写入 |
| `pinned` | boolean | 置顶优先排序 |
| `subtasks` | `{id, text, done}[]` | ≤50 项，每项文字 ≤200；id 缺失/重复时自动生成；`s-` 前缀或导入时保留 |
| `createdAt` / `updatedAt` | ISO string | 服务端时间 |
| `order` | integer | 新条目取当前最小值 − 1（出现在最前）；`reorderTodos` 重排为 0..n−1 |

### 6.4 Achievement 字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | `a-` + 7 位 base36，避开现有成就 id |
| `title` / `notes` / `tags` | 同上 | 说明 ≤20,000；标签同规则 |
| `date` | `YYYY-MM-DD` | 完成/达成日期；默认今天；手动添加与编辑可改 |
| `medal` | `gold` \| `silver` \| `bronze` \| `none` | 待办完成时由优先级决定；手动默认 `gold`；可编辑 |
| `pinned` | boolean | 置顶优先 |
| `source` | `'todo'` \| `'manual'` | 决定来源胶囊与是否可移回待办 |
| `todoId` / `todoCreatedAt` | string \| null | 待办来源时保留原待办 id 与创建时间，用于移回时恢复 |
| `priority` / `dueAt` | 原值 \| null | 待办来源时保留快照，移回时恢复 |
| `subtasks` | 快照数组 | 待办完成时的子任务（含勾选状态）；手动成就为空数组 |
| `createdAt` / `updatedAt` | ISO string | 服务端时间 |

### 6.5 状态机

```mermaid
stateDiagram-v2
    [*] --> Todo: addTodo / add（标题必填）
    Todo --> Todo: updateTodo / toggleSubtask / reorderTodos / 置顶
    Todo --> [*]: deleteTodo
    Todo --> Achievement: completeTodo（原子：移除待办 + 写入成就快照）
    Achievement --> Todo: restoreAchievement（仅 source=todo；恢复原 id 与字段）
    Achievement --> Achievement: updateAchievement / 置顶
    Achievement --> [*]: deleteAchievement
    [*] --> Achievement: addAchievement（手动，source=manual）
```

### 6.6 排序规则

- **待办**：`pinned` 降序 → `order` 升序 → `createdAt` 降序（稳定）。
- **成就**：`pinned` 降序 → `date` 降序 → `createdAt` 降序。
- 前端另有「最新/截止/重要」三种临时排序（均保持置顶优先），不改变存储的 `order`。
- 拖拽与上移/下移只修改同一置顶分组内的相对顺序；跨置顶分组的拖拽被忽略（无高亮、不落点）。

### 6.7 限制与约束

| 项 | 值 |
| --- | --- |
| 标题 | ≤200 字符 |
| 说明 | ≤20,000 字符 |
| 标签 | ≤8 个，每个 ≤24 字符 |
| 子任务 | ≤50 个，每个 ≤200 字符 |
| 单次动作请求体 | ≤12 MiB（路由层硬限制；导入文件实用上限约 8 MiB） |
| 成就日期范围 | 1970–9999 年的合法日历日期 |
| 文本清洗 | 去除控制字符（保留 `\n`、`\t`）；标题单行化；标签去重去 `#` |

---

## 7. 统计口径与推荐算法

`lib/model.js` 的 `computeStats(state, now)` 为纯函数，每次 `getSnapshot()` 按当前本地时间重算。

| 指标 | 口径 |
| --- | --- |
| `today` | 本地日历日 `YYYY-MM-DD` |
| `pending` | 待办总数 |
| `overdue` | `dueAt` 非空且 `< today` |
| `dueToday` | `dueAt === today` |
| `pinned` / `highPriority` | 待办中置顶数 / 优先级 `high` 数 |
| `totalAchievements` | 成就总数（含未来日期的手动成就） |
| `fromTodo` / `manual` | 按 `source` 计数 |
| `doneToday` | `date === today` 的成就数（不限来源） |
| `doneThisWeek` | 本周一至周日的成就数（`date ∈ [monday, sunday]`） |
| `doneThisMonth` | 当月成就数（`date` 前缀等于 `YYYY-MM`） |
| `streak` | 有成就的连续天数：若今天有成就从今天起算，否则从昨天起算，向前数连续日期；今天尚未完成不会显示断签 |
| `longestStreak` | 所有有成就日期排序后的最长连续段 |
| `weekActivity` | 最近 7 天（含今天）每天的成就数 `[{date, count}]` |
| `topTags` | 成就标签频次前 6（次数降序、同次数按标签名） |
| `milestones` | 目标 `[1,3,5,10,20,50,100,200,500]` 各自的 `reached` 与 `remaining` |
| `nextMilestone` | 第一个未到达目标；全部到达为 `null` |

**「帮我挑一件」`pickTodo`**：对每条待办打分并带随机扰动（0–20），取最高分：

| 条件 | 加分 | 理由键 |
| --- | --- | --- |
| 已逾期 | +120 | `overdue` |
| 今天到期 | +70 | `dueToday` |
| 1–2 天后到期 | +25 | `dueSoon`（仅当没有更高优先理由时作为理由） |
| 优先级 high / normal / low | +30 / +12 / +0 | `highPriority` |
| 置顶 | +18 | `pinned` |
| 随机 | +0–20 | `any` |

理由按 `overdue > dueToday > highPriority > pinned > dueSoon > any` 的优先级确定（高优先级会覆盖 `pinned`/`dueSoon` 的理由文案，但所有加分叠加）。空待办返回 `null`。同一算法同时服务于界面「帮我挑一件」与 Agent 工具 `pick`。

---

## 8. 接口设计

### 8.1 HTTP 路由

通过宿主 `webServer.register()` 注册**一条前缀路由** `/api/todo-wall`（`kind: 'prefix'`，`auth: 'anonymous'`），在处理器内按子路径与方法分发。所有响应 `application/json; charset=utf-8`、`cache-control: no-store`、`x-content-type-options: nosniff`。

| 方法 & 路径 | 作用 | 成功响应 |
| --- | --- | --- |
| `GET /api/todo-wall/state` | 读取完整快照 | `{ ok: true, data: snapshot }` |
| `GET /api/todo-wall/health` | 健康检查/诊断 | `{ ok: true, version, dataFile, counts: { pending, achievements, revision } }` |
| `POST /api/todo-wall/action` | 执行动作（JSON 请求体） | `{ ok: true, result, data: snapshot }` |
| 其它 | — | 404 `{ ok:false, error:{ code:'not_found', message } }` |

- `GET /state`、`GET /health` 仅接受 GET/HEAD，其余 405 + `Allow: GET, HEAD`；`/action` 仅接受 POST，否则 405 + `Allow: POST`。
- `/action` 要求 `content-type: application/json`（否则 415），请求体 ≤12 MiB（超出 413），JSON 解析失败 400 `invalid_json`；必须含字符串 `action`（否则 400 `invalid_request`）。
- 错误统一 `{ ok: false, error: { code, message } }`；`WallError` 使用自身 `status`（400/404/413/500），未知异常记录日志并返回 500 `internal`。

**动作表**（`POST /action` 的 `action` 字段）：

| action | 载荷 | 说明 |
| --- | --- | --- |
| `pick` | — | 只读推荐，不写盘、不递增 revision；路由直接处理 |
| `addTodo` | `title, notes?, priority?, tags?, dueAt?, pinned?, subtasks?` | 新增待办 |
| `updateTodo` | `id, patch{title?, notes?, priority?, tags?, dueAt?, pinned?, subtasks?}` | 部分更新；标题不可为空；日期校验 |
| `deleteTodo` | `id` | 删除待办 |
| `toggleSubtask` | `todoId, subId` | 原子翻转子任务勾选状态（基于服务端当前值） |
| `completeTodo` | `id` | 原子完成并生成成就；返回 `{ achievement }` |
| `restoreAchievement` | `id` | 仅 `source: 'todo'`；恢复原 id 与字段；返回 `{ todo }` |
| `addAchievement` | `title, notes?, date?, medal?, tags?, pinned?` | 手动成就 |
| `updateAchievement` | `id, patch{title?, notes?, date?, medal?, tags?, pinned?}` | 部分更新 |
| `deleteAchievement` | `id` | 删除成就 |
| `reorderTodos` | `ids: string[]` | 按给定顺序重写 `order`；未列出的条目排在后面 |
| `importData` | `data, mode?: 'merge' \| 'replace'` | 合并或覆盖导入；未知 mode 按合并处理；返回 `{ mode, imported:{todos, achievements}, skipped }` |

### 8.2 Agent 工具 `todo_wall`

参数 schema、11 个动作、输出 schema 与摘要格式见 §5.7。补充：

- 输入校验由 DSH 工具管线按 JSON Schema 完成（`additionalProperties: false`）；`execute` 内再次按业务规则清洗。
- `output.schema` 中 `pick` 为 `object`；空墙 `pick` 时结果**不含 `pick` 键**（早期尝试 `type: ['object','null']` 导致注册被拒，已回退并回归）。
- 工具不绕过 `WallStore` 的串行队列；与 HTTP 并发写入互不覆盖。

---

## 9. 客户端设计

### 9.1 注册与槽位

| 槽位 | 注册 | 说明 |
| --- | --- | --- |
| `main`（keyed） | `key: 'todo-wall'`，`locale: NS`，`inject: () => ({ store, getLang })` | 中央主面板整页 |
| `sidebar.panellist`（list） | `id: 'todo-wall'`，`order: -1`，`label: () => t('panel')` | 左侧边栏入口图标 |
| `sidebar.panellist.trailing`（list） | `id: 'todo-wall'`，`order: -1`，`inject: () => ({ store })` | 待办数量徽标 |

- 三处均通过 `ctx.slots.inject(key, () => ctx.slots.register(...))` 注册：槽位声明出现时自动安装、声明收起时自动释放、插件卸载时清理。
- `apply(ctx)` 导出 `inject: ['slots', 'locale']`；字典注册 `ctx.locale.register('todoWall', { zh, en })`；`store.start()` 包在 `ctx.effect` 中，返回清理函数（清轮询计时器与窗口/可见性监听）。
- `client.js` 为单文件经典脚本；无 JSX、无构建、无 Harness Client 包导入。

### 9.2 客户端共享 store

```
createWallStore():
  snapshot = { status:'loading'|'ready'|'error', data, error, refreshing, stale }
  subscribe(listener) / getSnapshot()          // 供 useSyncExternalStore
  load({ silent })                             // GET state；非静默时置 refreshing
  mutate(action, payload)                      // 串行队列 POST action
  start()                                      // 首次 load + 6s 轮询 + focus/visibility + 清理
```

- **快照稳定**：只有内容变化才替换 `snapshot` 并通知订阅者，避免 `useSyncExternalStore` 无意义重渲染。
- **`accept(data, patch)`**：拒绝 `revision` 回退；`changed = revision 变化 || stats 序列化不同`；`changed` 或 `stale` 时替换 `data`、清 `stale`/`error`；可附带 `patch`（如 `refreshing:false`）。
- **错误**：`requestJson` 把非 2xx 或 `ok !== true` 转成带 `code` 的 Error；`mutate` 捕获后返回 `{ ok:false, error, code }`，不 reject 队列。
- **页面与徽标共享同一个 store**：完成/添加后徽标计数立即更新；助手在后台写入时，徽标与页面在下一轮询同步。

### 9.3 组件结构（`WallPage` 为根）

```
WallPage（t, store, getLang）
├─ WallErrorBoundary（渲染异常兜底）
└─ WallCtx.Provider（t, tr, lang, today, actions）
   ├─ PageRoot（.tw-page + 内联 <style>）
   │  ├─ 顶部：日期 / 标题 / 副标题 / 导入·导出·刷新
   │  ├─ 每日一句
   │  ├─ StatTile × 4
   │  ├─ 搜索框 + 同步状态
   │  ├─ notice 提示条（可关闭）
   │  ├─ TodoWall
   │  │  ├─ 标题 + 计数 + 「帮我挑一件」
   │  │  ├─ 筛选 chips + 排序 select
   │  │  ├─ 推荐聚焦条（可选）
   │  │  ├─ TodoAddForm
   │  │  └─ TodoCard × N（或空墙 + 灵感 / 空匹配）
   │  │       └─ TodoEditForm（编辑态） / SubtaskEditor
   │  └─ AchievementWall
   │     ├─ 标题 + 计数
   │     ├─ 筛选 chips
   │     ├─ 里程碑 meter + 最近 7 天 meter
   │     ├─ AchAddForm（空墙默认展开）
   │     └─ AchievementCard × N（或空墙 / 空匹配）
   │           └─ AchEditForm（编辑态）
   ├─ Toasts（常驻 live region）
   ├─ Confetti
   ├─ ConfirmDialog（portal）— 删除待办 / 删除成就
   └─ ImportDialog（portal）
```

- 展示组件（`MedalBadge`、`NoteText`、`SubtaskEditor`、`PrioritySeg`、`MedalSeg`、`EmptyTodoArt`、`EmptyAchArt`、图标集）均为无状态/局部状态的函数组件；`WallErrorBoundary` 是唯一的类组件。
- 状态归属：`WallPage` 持有搜索、待办筛选/排序、成就筛选、提示条关闭、时钟 tick、进行中锁、toast/彩蛋队列、确认/导入弹窗；`TodoWall` 持有推荐聚焦、拖拽状态、灵感添加中；`AchievementWall` 无局部状态（筛选受控）；卡片各自持有编辑态/展开态/busy。

### 9.4 关键机制

- **草稿注册表**（模块级 `Map`）：`todo:<id>` / `ach:<id>` → 草稿对象；编辑表单每次变更写入，挂载时优先读取；保存/取消清除；`TodoWall`/`AchievementWall` 在条目确实消失时清理孤儿键。卡片 `editing` 初值由注册表决定，因此被筛选隐藏再出现仍是编辑态。
- **进行中锁**（`inflightOps` Set）：`complete:<id>`、`restore:<id>`、`pin:todo:<id>`、`pin:ach:<id>`、`reorder`；重复触发直接返回 `{ ok:false, code:'busy' }`（不提示）；`addSuggestion` 另有局部 `addingSuggestion` 禁用全部灵感按钮。
- **拖拽算法**：只在 `sort==='manual' && filter==='all' && search===''` 时启用；`dragOver` 检查同 `pinned` 组；`drop` 时在可见（即全部）id 序列中删除拖动项后按原 `targetIndex` 插入——向上拖落在目标之前、向下拖落在目标之后；`dragLeave` 在离开卡片（`relatedTarget` 不在当前卡片内）时清除高亮。
- **上移/下移**：在同 `pinned` 组内找相邻项并交换，提交整份 id 顺序给 `reorderTodos`。
- **IME 守卫**：`isImeComposing(event)` 检查 `nativeEvent.isComposing` / `keyCode === 229`；单行输入 `onKeyDown=guardImeEnter` 阻止合成态 Enter 触发表单提交；子任务回车添加与笔记 Ctrl/Cmd+Enter 提交前显式检查。
- **错误文案**：`errorText(res)` 先查 `error.<code>` 字典键，命中则本地化，否则回退 `res.error` 或 `error.generic`；所有 Toast 错误经 `toast.errorPrefix` 组合。
- **`actions` 对象**（每次渲染创建）：封装 `store.mutate` + 成功/失败提示 + 视图揭示 + 焦点转移 + 锁；子组件通过 `WallCtx` 使用。

### 9.5 样式体系

- 全部样式在 `client.js` 顶部 `CSS` 模板字符串中，经组件内 `<style>` 注入（随组件卸载移除）；类名统一 `tw-` 前缀，避免与宿主冲突。
- **主题 token**：颜色/圆角/阴影全部取 `--dsw-alias-*`、`--dsw-radius-*`、`--dsw-shadow-*` 等；表面层级用 `bg-base` / `card-fill` / `bg-layer-1` / `bg-layer-2`，文字用 `label-primary/secondary/tertiary`。
- **可读性变量**（浅色主题加深、深色恢复原色，通过 `body[data-ds-dark-theme]` 覆盖）：`--tw-blue-text`（品牌蓝 72% 混主文字）、`--tw-gold-text`（金 55% 混主文字）、`--tw-warn-text`（警告 42%）、`--tw-error-text`（错误 78%）、`--tw-success-text`（成功 46%）；`--tw-accent-text` 按墙取蓝/金文字版；`--tw-check-ink` 为勾选框内的勾颜色（蓝底白勾、金底深色勾）。
- **硬编码颜色**仅限装饰：奖牌渐变（金/银/铜）、彩带 7 色、金色强调 `#D99A2B`、图标/插画；所有文字与图标颜色均使用 token 或上述混合变量。
- **响应式**：`.tw-content` 为容器（`container-type: inline-size`），`@container` 断点 900px（两墙改单列）、720px（统计 2×2、标题缩小）、430px（操作区换行、头部按钮占满）。触控/减少动效/粗指针媒体查询见 §5.11。
- **动画**：`tw-rise`（卡片入场）、`tw-pop`（聚焦条/表单）、`tw-toast-in`、`tw-modal-in`、`tw-fade`、`tw-spin`、`tw-pulse`、`tw-confetti-fall`；全部在减少动效下关闭。
- **z-index**：彩带 1250，Toast 1300，模态 1200（遮罩在模态内），均高于宿主页面内容且低于全局极高层（如 9999 的提示层不冲突）。

### 9.6 依赖边界

- 只 `require('react')`、`require('react-dom')`（后者仅 `createPortal`）；不使用 `@deepseek-ai/dsh-client-ui-primitives` 等 Harness Client 包，也不读取其它插件 DOM/样式。
- 不修改 `document.body` 常驻节点（除临时下载 `<a>` 与 portal 模态外）；不写全局变量（模块级注册表仅在插件闭包内）。

---

## 10. 宿主端设计

### 10.1 模块划分

| 文件 | 行数 | 职责 |
| --- | --- | --- |
| `index.js` | 120 | 插件入口 `apply(ctx, config)`：解析配置、创建 `WallStore`、`ctx.inject` 装配路由/工具/提示；错误隔离（某可选服务缺失不影响其它） |
| `lib/util.js` | 244 | 常量与限制、`WallError`、短 id（`t-`/`a-`）、本地日期工具、文本清洗、标签/优先级/徽章/子任务/截止日清洗、`preview`、`safeOrder` |
| `lib/model.js` | 336 | 空文档、`normalizeTodo`/`normalizeAchievement`/`normalizeDoc`（加载/导入共用）、`sortedTodos`/`sortedAchievements`、`computeStats`、`pickTodo`、`MILESTONES`、`assertDoc` |
| `lib/store.js` | 484 | `resolveHomeDir`/`resolveDataFile`、`applyAction`（全部动作，纯函数风格作用于草稿）、`WallStore`（初始化、快照、`mutate` 队列、`_dailyBackup`、`_persist` 原子写、损坏恢复） |
| `lib/routes.js` | 195 | `ROUTE_BASE`、`createRoutes`（前缀路由处理器、JSON 读写、来源围栏、错误映射） |
| `lib/tools.js` | 321 | `createTools`：`todo_wall` 工具定义、参数 schema、11 个 action 的摘要与执行、输出 schema |
| `lib/guidance.js` | 57 | `buildGuidance(store)`：系统提示动态摘要 |
| `cordis.patch.yml` | — | 插入行 `id: todo-wall`，默认配置与注释 |
| `package.json` | — | 清单：`exports`（`.`、`./client`、`./package.json`、`./locale/*.json`、`./icon`）、`dsh.bundle.patch`、`dsh.client`（`platform: web`、`immediately: true`、`inject: [ui-layout, ui-sidebar, client-locale]`）、`engines.dsh: ^0.4.0-rc.2`、`engines.node: >=22` |

### 10.2 装配与生命周期（`index.js`）

1. `resolveConfig(config)`：`dataFile`（trim）、`tools !== false`、`guidance !== false`。
2. `new WallStore({ file: resolveDataFile(config), logger })`；立即 `store.ready()`（不阻塞激活），成功/失败记录日志。
3. `ctx.inject(['webServer'], webCtx => webCtx.effect(() => { register routes; return disposer }))`。
4. `tools` 开启时 `ctx.inject(['tools'], toolCtx => toolCtx.effect(() => { createTools → register each; return disposer }))`；注册异常被捕获并记录，不拖垮插件。
5. `guidance` 开启时 `ctx.inject(['systemPrompt'], promptCtx => promptCtx.effect(() => { section({ name:'todo-wall:awareness', order:3030, text: () => buildGuidance(store) }); return disposer }))`。
6. 所有注册均带清理函数；`ctx.inject` 在服务缺失时保持静默，服务后到时回调执行。

### 10.3 `WallStore` 内部

- `_init()`：`mkdir` 数据目录 → 读取文件（`ENOENT` 视为空）→ `JSON.parse` + `normalizeDoc`；解析失败走损坏恢复；`ready()` 只执行一次并缓存 Promise。
- `mutate(action, payload)`：入队 → `await ready()` → `structuredClone(state)` → `applyAction(draft, action, payload, now)` → `revision++`、`updatedAt` → `_persist(draft)` → `this.state = draft` → 返回 `{ result, snapshot }`。
- `_persist`：确保目录 → `_dailyBackup()`（按天一次，失败只 warn）→ 写 `data.json.tmp-<pid>-<ts>-<rand>` → `writeFile` → `sync` → `close` → `rename`；异常时关闭并删除临时文件，抛 `WallError('write_failed', 500)`。
- `getSnapshot()`：按 `sortedTodos` / `sortedAchievements` 排序并附加 `stats`、`dataFile`、`notice`；不返回内部可变引用（数组为新拷贝，条目对象只读使用）。
- `pick()`：调用 `pickTodo(this.state, Math.random, this.now())`。

### 10.4 工具与提示的耦合

- `createTools(store)` 只依赖 `store.ready/mutate/getSnapshot/pick/state`；工具在空墙 `pick` 时只读；写动作全部走 `mutate`，因此与页面共用串行队列与 revision。
- `buildGuidance(store)` 每次调用读取快照；`store.getSnapshot()` 异常时返回空串（避免提示组装失败）。

---

## 11. 安全与隐私

| 面 | 措施 |
| --- | --- |
| 数据位置 | 仅本机 `$DSH_HOME/todo-wall/`；插件不发起任何外部网络请求（导出下载是浏览器本地 Blob；无遥测/统计/远程日志） |
| HTTP 访问 | 路由声明 `auth: 'anonymous'`：DSH 连接层对匿名路由仍执行可信 Host/Origin 来源检查；路由自身再校验：`Origin` 存在时必须与 `Host` 同源；`Sec-Fetch-Site` 为跨站时拒绝；POST 必须 `application/json`（跨站简单请求无法满足）；`cache-control: no-store`、`nosniff` |
| 写入校验 | 所有字符串清洗、长度限制、日期合法性、枚举归一化、标签/子任务去重；非法导入整体拒绝或丢弃无效条目；请求体上限 12 MiB |
| XSS | 客户端全程 React 文本节点/属性，无 `dangerouslySetInnerHTML`、无 `innerHTML`、无 `eval`；导入内容只经归一化后作为数据渲染；图标为静态 SVG，预览为静态 PNG 截图 |
| 数据完整性 | 原子写、草稿克隆、串行队列、每日备份、损坏另存、revision 防回退、导出/导入 JSON 校验 |
| Agent 写入 | 工具说明要求「完成、修改、删除、移回已有条目之前必须先得到用户明确同意；只读的 list/pick/stats 可直接调用」；这是指令约束而非强制拦截（与 DSH 工具生态一致）；UI 的删除/覆盖有二次确认 |
| 凭据 | 插件不保存任何凭据；不读取 DSH 凭据文件；`config.dataFile` 由用户显式配置 |
| 卸载 | 停用/卸载不删除数据文件；重新启用数据仍在 |

---

## 12. 可靠性与性能

### 12.1 可靠性设计

- **不会半写**：临时文件 + `fsync` + 原子重命名；失败保留旧文件与旧内存状态。
- **不会交错写**：单实例串行队列；页面、Agent、多标签页共享同一 Host store。
- **不会丢草稿**：编辑草稿注册表 + 添加表单选择性清空 + 编辑/取消清除时机。
- **不会连点错乱**：完成/移回/置顶/排序/灵感/添加成就均有进行中锁或禁用；子任务翻转由服务端原子执行。
- **不会静默失败**：所有动作返回显式 `ok/code`；页面 Toast/内联错误；静默同步失败置 `stale` 并显示；数据损坏另存并提示。
- **不会整页白屏**：错误边界；各可选服务独立 `ctx.inject`；工具注册失败仅记录日志。
- **可恢复**：每日备份 + 导出 JSON + 导入合并/覆盖（覆盖有二次确认）。

### 12.2 性能特征

- 数据规模为个人使用（数十到数百条）；`getSnapshot()` 每次 O(n log n) 排序 + O(n) 统计，本地文件读写毫秒级。
- 客户端每 6 秒一次轻量 `GET state`（空墙约 1–2 KB；百条数据约数十 KB）；无变化时不触发重渲染（`accept` 比较 `revision` 与 `stats`）。
- 每次输入搜索/筛选会重渲染两墙卡片；未做虚拟列表与 `React.memo`（在数百条内可接受，见 §15 路线）。
- 宿主端无后台常驻任务、无定时器（除客户端轮询）；无外部依赖启动开销。

---

## 13. 兼容性与国际化

- **DSH 版本**：`engines.dsh: "^0.4.0-rc.2"`，在 0.4.0-rc.2 上安装、重载、槽位注册、工具、提示段均实测通过。
- **Node**：`engines.node: ">=22"`；使用 `node:fs/promises`、`node:crypto`、`node:os`、`node:path`、`structuredClone`、`fsync`。
- **浏览器**：使用 Chromium 支持的 `color-mix()`、容器查询（`@container`）、`:has()`（导入单选高亮）、`Intl.DateTimeFormat`；不使用 `structuredClone`（客户端只用 JSON 数据）。
- **平台**：Windows 实测；逻辑无平台特定依赖（路径由 `node:path` 处理；`os.homedir()` 跨平台）；macOS 顶部安全区通过 `--dsh-frame-top-clearance` 适配，Toast 通过 `--dsh-frame-overlay-top` 避开标题栏（未经真机视觉验证）。
- **语言**：中/英；其它语言回退英文；服务端错误码映射双语；日期随语言。

---

## 14. 测试与验证

### 14.1 测试资产（`tests/`）

| 文件 | 类型 | 覆盖 | 结果 |
| --- | --- | --- | --- |
| `tests/test-store.mjs` | 离线单元/集成 | 宿主 `WallStore` + `applyAction` + 工具 + 提示：增删改查、标签/子任务归一化、完成→成就→移回、手动成就、排序、重排、落盘与重读、合并/覆盖导入、损坏文件恢复、每日备份触发、pick、`todo_wall` 11 个 action、guidance 文本 | 通过（21 组输出断言） |
| `tests/api-e2e.mjs` | 真实 HTTP 端到端 | 针对运行中的插件：校验错误（空标题、404、未知 action、405/415/403/404）、添加/更新（含非法日期与空标题）、pick 只读、完成快照与奖牌、恢复原 id 与字段、手动成就、手动成就拒绝移回、重排、合并导入、无 id 条目、非法导入、未知 mode 回退、落盘一致、无临时文件、清理恢复基线 | **33/33 通过** |
| `tests/ui-logic-test.mjs` | 组件级离屏渲染（React 19.3.1 + `react-dom/server`） | 三槽位注册、中/英文有数据渲染、空墙、统计/里程碑/7 天图/逾期徽章/标签/子任务快照文本、徽标文案与 `aria-label`、**同一 revision 下 stats 变化被接受（跨午夜）**、**强制打开删除确认与导入弹窗渲染**、合并模式无覆盖勾选、英文弹窗、**推荐项在渲染前已消失时不崩溃（`pickedTodo` 归一化为 `null`）** | **20/20 通过** |
| `tests/check-dicts.mjs` | 静态一致性 | 中英字典键集合、占位符、所有字面 `tr()`/`t()` 键存在性 | 通过（各 250 键，0 缺失） |
| 语法/格式 | 静态 | `node --check` 全部 JS；`package.json`、`locale/*.json` JSON 校验；`icon.svg` XML 校验；`docs/preview.png`、`preview-dark.png`、`preview-empty.png` PNG 魔数校验；`promo/dsh-todo-wall-promo.mp4` ftyp、`promo/poster.jpg` JPEG 魔数、`promo/README.md` 非空校验 | 通过（CI 同款校验） |
| 真实环境 | 手工/子代理 | 安装 `application: applied`；`cordis_inspect` 确认三槽位 `active: true`；`Tool.listTools` 含 `todo_wall`；系统提示动态摘要随真实数据更新；重载后再次确认；`toggleSubtask` 并发勾选两个不同子任务均生效、非法子任务 404、清理回基线 | 通过 |

### 14.2 Agent 工具端到端（子代理 `tool-tester`）

只调用 `todo_wall` 工具走完 16 步：空墙 `list` → `add`（完整字段）→ `add` 第二条 → `list pending` → `update`（说明/优先级/子任务）→ `pick` → `complete` → `list achievements` → `add_achievement` → `update_achievement` → `stats` → `restore` → `remove` → `remove_achievement` → `list all` 确认清空 → 不存在的 id `complete` 返回 `ok:false` 语义。全部成功、id 前后一致、测试数据清理干净。

另一次 `probe` 子代理在空墙上验证 `list` 与 `pick`（确认空 `pick` 不带 `pick` 字段、schema 校验通过），并再次确认重载后工具与槽位仍在线。

### 14.3 UX 评审与缺陷修复记录

邀请独立子代理 `ux-reviewer` 做源码级评审（因桌面自动化授权受限，无真实截图）。评审指出的问题与处理：

| 级别 | 问题 | 处理 |
| --- | --- | --- |
| 阻塞 | 删除确认/导入弹窗调用 `useId` 但未从 React 解构，打开即抛 `ReferenceError` | 已解构；`tests/ui-logic-test.mjs` 增加强制打开两弹窗的回归用例（20/20 通过） |
| 阻塞 | 完成/删除「帮我挑一件」选中的待办后，`pickedTodo = todos.find(...)` 为 `undefined`，`pickedTodo !== null && pickedTodo.id` 抛错，整面墙进入错误边界（随后选单、刷新、导入全部失效） | **录制宣传视频时由真实交互暴露**；`pickedTodo` 归一化为 `null`（`todos.find(...) || null`）；`tests/ui-logic-test.mjs` 新增「推荐项在渲染前已消失」回归用例（修复前 19/20 失败并复现同一错误，修复后 20/20 通过） |
| 高 | 跨午夜后统计/徽章/日期不刷新（`revision` 未变被忽略） | `accept` 比较 `stats`；分钟级时钟刷新问候/每日一句；回归用例覆盖同 revision stats 变化 |
| 高 | 拖拽向下拖一格无效、跨置顶组结果与高亮不一致 | 重写落点算法；限制同置顶组；高亮样式改为描边+光圈；`onDragLeave` 清理 |
| 高 | 子任务/笔记的 Enter 无 IME 合成态守卫 | 增加 `isImeComposing` 守卫并覆盖所有单行输入与快捷提交 |
| 中 | 浅色主题金色/蓝色/警示/成功小字对比度不足（2.07–3.6:1） | 引入 `--tw-*-text` 混合文字色变量与深色覆盖；徽章/按钮/计数/标签/图表标签全部切换；勾选图标按底色选墨色；侧栏徽标改用主文字色 + 蓝底 |
| 中 | 英文界面错误提示混入中文、全角冒号 | 19 个 `error.<code>` 映射 + `toast.errorPrefix`；表单/导入/Toast 统一走 `errorText` |
| 中 | 草稿丢失（筛选/搜索/推荐隐藏编辑中的卡片；添加请求在途清空新输入） | 草稿注册表 + 添加表单选择性清空 + 成就表单保持打开并聚焦 |
| 中 | 完成后新成就被成就墙筛选/搜索隐藏；计数不显示筛选状态 | 完成/移回/导入后自动重置对应墙筛选与搜索；计数显示「可见/总数」 |
| 中 | 快速连点竞态（子任务覆盖、重复移回、重复添加灵感、重复排序） | 服务端原子 `toggleSubtask`；`inflightOps` 锁；灵感禁用 |
| 中 | Toast live region 动态挂载；操作后焦点丢失 | Toast 容器常驻；完成/删除/移回/添加成就/保存取消后的焦点落点 |
| 中 | 7 天图/里程碑/奖牌读屏信息不足；说明展开无 `aria-controls` | 增加 `role="img"` + 详细 `aria-label`；视觉隐藏奖牌文本；`aria-controls` |
| 中 | 导入跳过数未提示、无效条目静默成功、覆盖风险 | 跳过数提示；客户端标题校验；覆盖必须勾选确认 |
| 低 | toast 顶部位可能压标题栏；触控目标偏小；重复渐变 id；无错误边界；死代码/未用字典键；英文单复数/置顶徽章文案/日文日期；README 细节与夸大 | 分别修复：`--dsh-frame-overlay-top`；粗指针尺寸；`useId` 唯一渐变 id；错误边界；清理；文案修正；README 更正 |
| 风险 | 卡片/墙边框对比度、侧栏徽标视觉协调度 | 已加强边框；**仍属未经真机视觉确认的风险** |

### 14.4 未验证项（如实记录）

- **真实桌面窗口的整窗截图未完成**：CUA 访问 DeepSeekRuntime 窗口的授权两次超时，未能截取带 DSH 侧边栏的完整窗口。README / 详情页的 `docs/preview.png`（浅色）、`docs/preview-dark.png`（深色）、`docs/preview-empty.png`（空墙）是用插件**真实前端**（`client.js` + 真实 React 19 + 从安装包提取的 DSH 主题 CSS）在 Chromium 中配合**演示数据**渲染出的界面截图：已用脚本核对布局（两墙并排 570px、无横向溢出、无文字截断、浅/深色背景与文字色切换正常、表单/弹窗不越界），并逐张读图检查了浅色、深色、空墙、成就表单与导入弹窗截图，据此完成了一轮视觉打磨（见 §14.3 与 CHANGELOG）。窄屏布局、真实浏览器中的拖拽手感、真实输入法行为、读屏与侧栏徽标在 DSH 真机中的实际观感仍未经真机确认。
- **真实输入法行为**未在微软拼音等实际输入法下操作验证（按标准事件属性实现并有守卫）。
- **真实浏览器拖拽、焦点流转、读屏软件**未手工验证（逻辑核对 + 键盘替代路径）。
- **跨午夜**以真实 store + 伪造时钟 + 客户端 `accept` 单测验证，未让真实页面过夜观察。
- **未重启 DSH**：通过安装与多次重载生效；重启后的持久化由落盘与离线重读覆盖。
- **宣传视频（第二版，72.45 s · 1080p60）**：`promo/dsh-todo-wall-promo.mp4` 的画面是真实插件前端（仓库 HEAD `d466091`）在 Chromium + DSH 主题 CSS 中运行并以 4482 帧高帧率采集、重采样为 60 fps 的记录（真实 `WallStore` 与接口），但**不是 DSH 整窗录屏**，DSH 侧边栏外壳未入镜（片中的侧栏入口标注、聊天气泡与摄影机运动为动效示意）；演示数据为种子脚本生成的虚拟条目（4 待办 + 4 成就 → 5 + 5，日期 2027-01-02）。旁白为神经网络 TTS 合成（「晓伊」女声，非真人录音）；配乐按需求选用第三方现成录音《We Never / 若如初见》（Claude 开智小曲纯享版，**非原创、非 CC0，版权归原作者/权利人**，商业投放前需确认授权），另含少量自制合成音效；制作环境无法试听，仅做了响度（−15.5 LUFS / −1.5 dBTP）、分轨比例、波形与全片解码校验，**发布前建议人耳复听**。详见 `promo/README.md`。

---

## 15. 已知限制与后续路线

### 15.1 已知限制

1. 单机、单用户；无云同步/多设备合并。
2. 数据文件为单 JSON，个人规模；未做虚拟列表、分页与增量写（每次动作整文件重写）。
3. 未做提醒推送与系统通知。
4. 未保存的编辑草稿只在本次插件会话内存中，刷新页面或重载插件会丢失（已保存内容不受影响）。
5. 覆盖导入是整体替换，虽需勾选确认但不可撤销（建议先导出）。
6. `guidance` 默认开启，每轮系统提示会多一小段文本（约 200–400 字）；介意可在配置里关闭。
7. Agent 工具的「写入前需用户同意」是提示词约束，不是强制策略；如需硬拦截可在宿主侧加 `tools.guard`。
8. 视觉与输入法真机验证尚缺（见 §14.4）。

### 15.2 后续路线（建议）

- 提醒：到期日临近/每日固定时间的本地提醒（可复用 DSH 通知类插件或定时器）。
- 数据：按年归档、已完成列表分页、搜索高亮、标签点击筛选、拖拽跨置顶组排序、撤销删除（回收站）。
- 同步：可选的导出/导入目录同步或 git 仓库托管数据（保持本地优先）。
- 体验：自定义主题色/紧凑模式、成就分享卡片导出 PNG、周报/月报、任务预估耗时与番茄钟。
- Agent：工具支持批量操作、周报生成、按标签/截止日查询；可选的 `tools.guard` 硬性审批。
- 工程：为 `client.js` 拆分模块（可选构建）、补充 DOM 级测试（Playwright/真实 DSH 页面）、GitHub Actions 自动发布 tarball。

---

## 16. 文件清单

```
dsh-todo-wall/
├── package.json                 # bundle 清单（exports / dsh / engines / files / license）
├── cordis.patch.yml             # 插入 Host 行 id: todo-wall 与默认配置
├── index.js                     # Host 入口（120 行）
├── lib/
│   ├── util.js                  # 限制、清洗、日期、短 id、WallError（244 行）
│   ├── model.js                 # 归一化、排序、统计、pick（336 行）
│   ├── store.js                 # 持久化、队列、全部 action（484 行）
│   ├── routes.js                # /api/todo-wall 路由（195 行）
│   ├── tools.js                 # todo_wall Agent 工具（321 行）
│   └── guidance.js              # 系统提示动态摘要（57 行）
├── client.js                    # 浏览器端：组件、store、样式、双语字典（3,281 行）
├── locale/
│   ├── zh.json                  # 插件管理页元数据（中文）
│   └── en.json                  # 插件管理页元数据（英文）
├── docs/
│   ├── DETAIL.md                # 英文详情（一张界面截图）
│   ├── DETAIL.zh.md             # 中文详情（一张界面截图）
│   ├── preview.png              # 浅色主题界面截图（演示数据，1440 逻辑宽度 @2x）
│   ├── preview-dark.png         # 深色主题界面截图（演示数据）
│   ├── preview-empty.png        # 空墙状态界面截图（演示数据）
│   └── ENGINEERING_REPORT.md    # 本报告
├── promo/
│   ├── dsh-todo-wall-promo.mp4  # 72 秒宣传片（1080p60，真实界面录屏 + 女声旁白 + Claude 小曲配乐）
│   ├── poster.jpg               # 宣传片封面（开场标题帧）
│   └── README.md                # 章节、素材来源、校验与限制说明
├── tests/
│   ├── test-store.mjs           # 宿主端离线测试
│   ├── api-e2e.mjs              # 真实接口端到端
│   ├── ui-logic-test.mjs        # 组件离屏渲染与逻辑测试
│   └── check-dicts.mjs          # 字典一致性校验
├── .github/workflows/ci.yml     # CI：语法 + 字典 + 离线存储 + 组件渲染 + 资产校验
├── CHANGELOG.md
├── CONTRIBUTING.md
├── LICENSE                      # MIT
├── README.md                    # 面向用户与贡献者的说明
└── .gitignore
```

---

## 17. 附录

### 17.1 默认配置（`cordis.patch.yml`）

```yaml
- insert:
    - id: todo-wall
      name: 'dsh-todo-wall'
      config:
        dataFile: ''   # 空 = $DSH_HOME/todo-wall/data.json
        tools: true    # 注册 todo_wall Agent 工具
        guidance: true # 注入系统提示动态摘要
```

### 17.2 错误码表

| code | HTTP | 触发 |
| --- | --- | --- |
| `title_required` | 400 | 添加/更新时标题为空 |
| `invalid_due_date` | 400 | 待办截止日期不是合法 `YYYY-MM-DD` |
| `invalid_date` | 400 | 成就日期不是合法 `YYYY-MM-DD` |
| `not_found` | 404 | 待办/成就/子任务不存在 |
| `not_from_todo` | 400 | 试图移回手动记录的成就 |
| `invalid_order` | 400 | `reorderTodos` 的 `ids` 为空 |
| `invalid_import` | 400 | 导入内容既无 `todos` 也无 `achievements` |
| `invalid_doc` | — | 内部断言（数据文档结构） |
| `write_failed` | 500 | 落盘失败（磁盘/权限） |
| `too_large` | 413 | 请求体超过 12 MiB |
| `invalid_json` | 400 | 请求体不是有效 JSON / 为空 |
| `invalid_request` | 400 | 请求缺少字符串 `action` |
| `forbidden` | 403 | 跨源 `Origin` 或跨站 `Sec-Fetch-Site` |
| `unsupported_media_type` | 415 | POST 不是 `application/json` |
| `method_not_allowed` | 405 | 方法不符 |
| `unknown_action` | 400 | 未定义的动作名 |
| `internal` | 500 | 未预期异常 |
| `http_<status>` | — | 客户端 fetch 收到非 JSON/非 2xx 时的兜底代码 |
| `generic` | — | 客户端无映射时的兜底文案 |

### 17.3 本地验证命令

```bash
# 全部离线（无需运行中的 DSH）
node --check index.js client.js lib/*.js
node tests/check-dicts.mjs
node tests/test-store.mjs

# 组件离屏渲染：需要 react 19 + react-dom；指向任意装有它们的项目
WALL_REACT_BASE="<path-to>/package.json" node tests/ui-logic-test.mjs

# 真实接口端到端：需要运行中的 DSH（默认 http://127.0.0.1:9086）
WALL_BASE_URL="http://127.0.0.1:9086" node tests/api-e2e.mjs
```

### 17.4 变更记录（v1.0.0，2027-01-01）

- 首个公开版本：待办墙 + 成就墙、侧边栏入口与待办徽标、里程碑/连续天数/7 天图、彩带与撤销、子任务、优先级/截止/标签/置顶/排序/筛选/搜索、「帮我挑一件」、空墙灵感、导入导出、每日备份与损坏恢复、跨午夜滚动、`todo_wall` Agent 工具与系统提示摘要、中英双语、键盘/读屏/IME 守卫、错误边界与本地化错误、完整测试与工程报告。
- 修复：`useId` 未引入导致弹窗崩溃；跨午夜统计不刷新；拖拽向下落点与跨置顶组错乱；IME Enter 误提交；浅色小字对比度；英文错误混中文；草稿丢失；完成/移回后被筛选隐藏；连点竞态；读屏信息缺失；导入跳过数；覆盖导入确认；等（详见 §14.3）。

---

*本报告随 v1.0.0 发布，后续改动请同步更新本文件与 `CHANGELOG.md`。*
