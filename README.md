# dsh-todo-wall · 待办墙与成就墙

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![DeepSeek Harness](https://img.shields.io/badge/DeepSeek_Harness-0.4.0--rc.2-4d93f8.svg)](https://github.com/longzhengming1-png/dsh-todo-wall)
[![Node](https://img.shields.io/badge/Node.js-%E2%89%A522-3fb950.svg)](package.json)
[![Zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)

> 一个给 DeepSeek Harness（DSH）用的本地插件：在左侧边栏最上面放一面「待办墙」，把想做的事放上来、把做到的事挂到成就墙上。

![待办墙与成就墙界面截图（浅色主题，演示数据）](docs/preview.png)

> 以上是**真实界面截图**（不是手绘示意图）：由插件实际前端 `client.js` 在 Chromium 中配合 DSH 真实主题 token 渲染，内容为演示数据，不含任何个人待办。更多截图（深色主题、空墙状态）见文末[界面截图](#界面截图)。

打开 DSH 后常常不知道干什么？这面墙就是为此做的：

- **待办墙**：想做的事先放上来，每条都能写自己的**详细说明**，还能加优先级、截止日期、标签、子任务；支持置顶、拖动/上下移动排序、筛选、搜索、四种排序，以及「**帮我挑一件**」。
- **成就墙**：在待办左侧点一下圆圈即完成，它**自动挂上成就墙**（记录完成日期、说明、子任务快照，按重要程度配金/银/铜牌）；也可以**手动记录**任何成就；点错了能撤销，也能「移回待办」。
- **常驻侧边栏入口**：左侧边栏全局面板里排在最上面，带**待办数量徽标**；不依赖是否打开了会话，一键打开。
- **数据只在本机**：一个可读的 JSON 文件，原子写入、每日自动备份、损坏自动另存；导入/导出 JSON；没有任何网络请求、账号或遥测。
- **和 DSH 助手打通**：注册 `todo_wall` 工具，并在系统提示里放一段「墙上现在有什么」的动态摘要。你可以直接问助手「我现在该干嘛？」，或者说「帮我记一下……」。

## 宣传视频

[![观看宣传视频：待办墙 · 成就墙（72 秒，1080p60）](promo/poster.jpg)](promo/dsh-todo-wall-promo.mp4)

> 72 秒中文宣传短片（1920×1080 · **60 fps** · H.264 + AAC · 约 25 MB）。**第二版**：插件作者第一人称文案、更年轻有劲的女声旁白、熟悉的纯音乐《We Never / 若如初见》（Claude 开智小曲）、以及高帧率重录的顺滑镜头。画面来自插件的**真实界面**：真实 `client.js` + React 19 + 从安装包提取的 DSH 主题 CSS，在 Chromium 中由真实 `WallStore` 与真实接口驱动（演示数据，不含个人待办）。从「你是不是经常坐在电脑前，打开 DeepSeek，却不知道该干什么」讲起：写个标题就能加待办（说明 / 优先级 / 标签）、帮我挑一件并完成（满屏彩带、自动挂上成就墙）、里程碑与近 7 天、和 DSH 助手配合（`todo_wall · pick` / `add`）、导入备份、深色模式与英文界面，最后是片尾标语、仓库地址与二维码。
>
> 也可以直接下载：[`promo/dsh-todo-wall-promo.mp4`](promo/dsh-todo-wall-promo.mp4)（同时是 Release 附件）。章节时间点、全文旁白、素材来源与如实说明见 [promo/README.md](promo/README.md)。视频中的「左侧边栏入口」标注与聊天气泡是动效示意，DSH 宿主侧边栏外壳未入镜；配乐为第三方现成录音（版权归原作者/权利人，发布前请确认授权），旁白与音效为合成，制作环境无法试听，建议发布前自己听一遍。

完整的功能、架构、数据设计、接口、测试与限制见 **[工程报告 docs/ENGINEERING_REPORT.md](docs/ENGINEERING_REPORT.md)**。

---

## 安装

**环境要求**：DeepSeek Harness `0.4.0-rc.2`（`engines.dsh: ^0.4.0-rc.2`），Node.js ≥ 22。插件零依赖、无构建步骤，不需要 `pnpm install`。

### 方式一：DSH 插件页安装本地目录（推荐）

1. 把本仓库克隆或下载到本机任意位置（目录名建议保持 `dsh-todo-wall`）。
2. 打开 DSH → **插件** → **Add plugin**（添加插件）→ 选择本地目录，填入该目录的绝对路径（或打包后的 tarball）。
3. 安装完成后启用 **待办墙**（`dsh-todo-wall`）；宿主会热重载，左侧边栏最上面出现「待办墙」入口。
4. 如果页面没有自动更新前端，刷新一次页面（`Ctrl+R`）。

### 方式二：手动加入 profile

在 profile 的 `package.json` 中加入本地依赖（如 `"dsh-todo-wall": "link:/abs/path/to/dsh-todo-wall"`）并把 `dsh-todo-wall` 加入 `dsh.profile.bundles`，再重载 profile。通常不需要手改——用插件页安装即可。

> 本项目**没有发布到 npm**；请从本仓库获取。

安装后如果想调整配置，在 profile 的 `cordis.patch.yml` 里按行 id `todo-wall` 覆盖（见[配置](#配置)）。停用或卸载插件**不会删除数据文件**。

## 入口在哪

- 左侧边栏的全局面板列表里，**排在最上面**（`order: -1`，紧挨着「插件」之上），名称 **待办墙**。
  - 侧边栏里是跟随主题的**单色描边图标**：带勾选的便签 + 小星星（`currentColor`）。
  - 插件管理页/详情页使用彩色版 `icon.svg`：蓝底白勾便签 + 带深色描边的金色星星。
- 名称右侧显示当前**待办数量**的小徽标：`> 99` 显示 `99+`，读屏可读「待办墙：N 件待办」；侧边栏收起成图标栏时叠在图标右上角；待办为 0 时不显示。
- 点击后，在中央主面板打开这面墙（`main` 键控槽位 `todo-wall`）。它不依赖会话，切换会话不会把它关掉。
- 本插件不注册 `sidebar.panellist.actions`；没有其它插件注册该槽位时，宿主不显示「更多」菜单/取消固定入口，入口始终显示。

## 功能

### 待办墙

- **添加**：标题（必填，回车提交）+ 可展开的「详细说明」+ 可展开的「优先级 / 截止日期 / 标签」。提交期间可继续输入下一条，成功后只清空仍等于提交值的字段，并保持输入框聚焦。
- **完成**：点卡片左侧的圆圈 → 待办原子地移到成就墙，触发小彩带，并弹出带「撤销」的提示（6.5 秒内可撤销；之后也可以在成就卡片上点「移回待办」）。若成就墙当时停在会把新成就藏起来的筛选/搜索上，会自动重置成就墙视图。
- **卡片**：标题、重要/不急徽章、到期徽章（今天到期 / 明天到期 / 已逾期 N 天 / 日期到期）、置顶徽章、标签、说明（长说明折叠可展开）、子任务进度条与可直接勾选的清单。
- **编辑**：内联表单：标题、详细说明、优先级、截止日期、标签、子任务（增删改、勾选）。**编辑草稿不会因筛选、搜索、置顶或「帮我挑一件」而丢失**（草稿保存在插件本次会话的内存里；保存或取消后清除；刷新/重载会丢未保存草稿）。
- **整理**：置顶、上移/下移（同一置顶分组内）、拖动卡片底部操作栏最左侧的把手排序。
  - 拖动仅在「手动排序 + 全部 + 无搜索」时启用，且只在同一置顶分组内生效；松手后拖动卡片落到目标卡片的位置（向上拖到目标之前、向下拖到目标之后）。
- **筛选 / 排序**：全部 / 置顶 / 重要 / 有截止；手动排序 / 最新添加 / 按截止日期 / 按重要程度。墙标题旁的数量在筛选或搜索时显示「可见/总数」。
- **搜索**：顶部搜索框同时过滤两堵墙（标题、说明、标签，不区分大小写）。
- **帮我挑一件**：按「逾期 > 今天到期 > 两天内到期 > 重要 > 置顶」加权并带随机扰动，挑出一件并高亮、滚动到卡片，显示推荐理由；可「换一件」或「知道了」。
- **空墙灵感**：待办为空时给出 8 条一键可加的小事（如「整理桌面 5 分钟」「读 10 页书」），已存在的标题自动滤掉。
- **删除**：二次确认对话框（默认聚焦「取消」，Esc 关闭，Tab 焦点陷阱，关闭后焦点归还）。

### 成就墙

- **自动进入**：完成待办时记录完成日期、说明、标签、优先级、截止日期、子任务快照；重要→金牌、普通→银牌、不急→铜牌；来源标记「由待办完成」。
- **手动添加**：成就墙头部的「记录一项成就」按钮展开表单（空墙时默认展开）：标题、说明、完成日期（默认今天）、徽章（金/银/铜/不挂徽章）、标签；添加后也有小彩带。
- **编辑 / 删除 / 置顶**：内联编辑（标题、说明、日期、徽章、标签）、删除确认、置顶；草稿保护同待办。
- **移回待办**：由待办完成的成就可一键移回待办墙（恢复原 id、创建时间、说明、标签、子任务与优先级）；若待办墙当时停在会藏起它的筛选/搜索上，会自动重置待办墙视图。
- **里程碑**：累计 1 / 3 / 5 / 10 / 20 / 50 / 100 / 200 / 500 项成就的徽章进度——已点亮实心、下一个虚线、未到达浅色；每个徽章有读屏标签；显示「下一里程碑：累计 X 项成就，还差 N 项」。
- **最近 7 天**：按天统计完成数的迷你柱状图（今天高亮），整图带完整的读屏摘要。
- **筛选**：全部 / 来自待办 / 手动记录 / 本月。
- 每张卡片都有读屏可读的奖牌类型（金/银/铜/不挂徽章）。

### 顶部概览

- 本地化长日期、按时段变化的问候（早上/下午/晚上，每分钟静默刷新）、每日一句（按日期轮换）。
- 四个统计块：**待办中**（逾期/今天到期提示）、**今日完成**（本周数）、**连续达成**（最长记录）、**成就总数**（距下一枚徽章还差多少）。
  - 连续天数以「至少完成 1 项成就的日期」为准（手动与待办完成都算，按成就日期）；今天还没完成时从昨天往前数，不会因为早上还没开始就显示断掉。
  - 页面开着跨过午夜：下一次同步会采用新一天的统计（即使数据 `revision` 未变，客户端也比较 `stats`），日期、逾期/今天到期、7 天图、「本月」筛选与连续天数都会更新，不需要写操作或刷新。
- 操作：导入、导出备份、刷新、**同步 DeskBox**（见下文，按配置显示）；同步状态指示（同步中 / 已自动保存 / 同步失败自动重试）；搜索框。
- 页面最外层有错误边界：渲染出错时显示恢复卡片与「重新加载」，不会整页空白。

### 数据与备份

- 数据只保存在**这台电脑**：默认 `$DSH_HOME/todo-wall/data.json`（通常是 `~/.dsh/todo-wall/data.json`），首次写入时创建，是可读、可 diff、可手工备份的 JSON。
- 所有写入走同一个串行队列；先写临时文件（`fsync`）再原子重命名；动作先在私有副本上校验/应用，写入成功才替换内存状态。
- 每天第一次写入前自动备份到 `backups/data-YYYY-MM-DD.json`，保留最近 14 天（首次创建文件那天没有旧数据可备份）。
- 若数据文件不是有效 JSON：自动把损坏原文件另存为 `data.corrupt-<时间>.json`，从空墙开始，并在页面顶部提示（可关闭）。
- 每 6 秒静默同步一次；窗口重新获得焦点或从后台回来也会立刻同步。同步失败时工具栏显示「同步失败，稍后会自动重试」，恢复后自动消失。
- **导出**：整面墙下载为 `todo-wall-backup-YYYYMMDD.json`（`format: "dsh-todo-wall"`、`version: 1`、`exportedAt`、`todos`、`achievements`）。
- **导入**：选择 `.json` 文件或粘贴 JSON；可选「合并」（保留现有内容，只加入 id 不冲突的条目；无 id 条目分配新 id）或「覆盖」（红色警示 + 必须勾选确认才能提交）。完成提示会报告新增与跳过数量；客户端先校验至少有一条带标题的待办或成就，服务端再统一归一化。

### 同步到 DeskBox 桌面待办

把待办墙接到开源桌面整理工具 [DeskBox](https://github.com/Tianyu199509/DeskBox) 的原生「待办」格子（需 DeskBox 1.6.5+ 且已启用一个待办格子）：

- **单向镜像（待办墙 → DeskBox）**：墙上的待办创建/更新为 DeskBox 原生待办，使用稳定外部键 `externalSource: dsh-todo-wall` + `externalId: <待办 id>`；同步标题、Markdown 说明、优先级（高/普通/不急 → 高/中/普通）、截止日期、子任务（→ steps）。DeskBox 里不是本插件创建的本地待办不会被修改或删除；墙上删除的待办会删掉对应的镜像。
- **完成状态回写（DeskBox → 待办墙）**：在 DeskBox 勾选完成镜像待办，会调用待办墙的「完成」，自动挂上成就墙（金/银/铜牌按原优先级）。在成就墙「移回待办」会把 DeskBox 对应项重新取消勾选；反过来在待办墙直接完成会镜像为 DeskBox 已完成，之后在 DeskBox 取消勾选会把成就移回待办。首次同步会把历史「由待办完成」的成就回填为 DeskBox 的已完成任务；删除这类成就也会移除对应的 DeskBox 已完成项。
- **不做的部分**：置顶、标签在 DeskBox 原生待办里没有对应字段；首次创建时按墙上顺序（置顶在前）插入，之后墙上重新排序/置顶不会回写 DeskBox 顺序。DeskBox 里对镜像待办的标题、备注、优先级、步骤等编辑不回写待办墙（下次同步以墙为准）。手动成就与 DeskBox 本地待办不同步；DeskBox 的重复、提醒、颜色、附件也不同步。DeskBox 里手动删除镜像待办不会被当作删除墙上待办；无法自动恢复时会在同步结果的 `warnings` 中提示。
- **入口**：待办墙顶部「同步 DeskBox」按钮（`deskbox.enabled` 默认开启）、本机 `POST /api/todo-wall/deskbox/sync`，或 `node scripts/deskbox-sync.mjs --url <DSH Web 地址>`。
- **审批**：同步通过 DeskBox 官方 Agent 命名管道（`\\.\pipe\DeskBox_Agent_Ipc_*`）读写原生待办，**不直接编辑 `todo.json`**。DeskBox 会弹出「允许访问待办或随记？」窗口，60 秒不点自动拒绝；点「允许」后同一连接、同一操作、同一格子可复用 15 分钟（`session: true`）。第一次通常要点两次（读取清单、添加任务），发生完成回写时要再点一次「修改任务」；15 分钟后再次同步会重新询问。插件会保持这一条 DeskBox 连接以复用授权窗口。
- **状态**：`deskbox-sync.json` 与 `data.json` 同目录，只保存完成态确认标记与最近一次结果，不复制待办内容；损坏时回退为空状态。同步失败的错误码是 `deskbox_*`，页面 toast 会给出下一步提示（如确认 DeskBox 在运行、重试并点允许、为多个格子配置 `widgetId`）。

| 待办墙 | DeskBox 原生待办 | 备注 |
| --- | --- | --- |
| `title` | `text` | 单行 |
| `notes` | `notes` | Markdown 文本 |
| `priority` 高 / 普通 / 不急 | `priority` high / medium / normal | 三档一一对应 |
| `dueAt` | `dueIso` | 只同步日期；无具体时刻 |
| `subtasks[].text / done` | `steps[].text / completed` | DeskBox 保留自己的步骤 id |
| `completed`（完成 / 移回待办） | `completed` | 双向切换并映射成就墙 |
| `pinned`、`tags` | — | 不同步（置顶只影响首次创建顺序） |
| — | 重复、提醒、颜色、附件 | 不同步 |
| `externalSource = dsh-todo-wall`，`externalId = 待办 id` | `externalSource` / `externalId` | 稳定对应，不按标题匹配 |

> `deskbox.autoSyncSeconds` 默认 `0`（只手动）。设为 `60` 等值会定时尝试；但 DeskBox 审批仍然生效，无人点「允许」时该次同步会失败并记录错误，因此不建议无人值守开启。

### 与 DSH 助手协作：`todo_wall` 工具

启用 `tools`（默认开启）时，插件注册一个 Agent 工具 `todo_wall`，并在系统提示里加入动态摘要（待办数、逾期/今天到期数、成就数、连续天数、最靠前的 5 件待办；每次提示组装时按最新数据重算）。因此助手天然知道这面墙的存在，也能帮你读写：

| action | 作用 | 关键参数 |
| --- | --- | --- |
| `list` | 查看待办 / 成就（默认只看待办） | `status`: `pending` / `all` / `achievements`；`query`；`limit`（默认 30，最多 100） |
| `add` | 添加待办 | `title`（必填）、`notes`、`priority`、`tags`、`dueAt`、`pinned`、`subtasks` |
| `update` | 修改待办 | `id` + 至少一个可改字段 |
| `complete` | 完成待办并挂上成就墙 | `id` |
| `remove` | 删除待办 | `id` |
| `restore` | 把由待办完成的成就移回待办 | 成就 `id` |
| `add_achievement` | 手动记录成就 | `title`（必填）、`notes`、`date`、`medal`、`tags`、`pinned` |
| `update_achievement` | 修改成就 | `id` + 至少一个可改字段 |
| `remove_achievement` | 删除成就 | `id` |
| `pick` | 推荐一件现在最值得先做的事（空墙时正常返回说明） | — |
| `stats` | 数量、连续天数、本月完成、里程碑、常用标签 | — |

对话示例：

- 「我现在该干嘛？」→ 助手调 `todo_wall(action="pick")`，把推荐的一件和理由告诉你。
- 「帮我记一下：周末前把书桌收拾好，顺便买个收纳盒」→ 助手 `add` 一条待办（说明里带上买收纳盒）。
- 「那个整理桌面我做完了」→ 助手 `list` 找到对应条目，`complete`，它出现在成就墙上。
- 「我上周坚持早睡了五天」→ 助手 `add_achievement` 记一笔。

工具说明明确要求：**完成、修改、删除、移回已有条目之前必须先得到用户明确同意**；只读的 `list` / `pick` / `stats` 可以直接用。这是给模型的指令约束，不是强制拦截；界面里的删除与覆盖有二次确认。

### 提示、错误与无障碍

- 所有服务端错误有稳定机器码；客户端按 `error.<code>` 映射成中文或英文提示（如 `title_required`、`invalid_date`、`not_found`、`not_from_todo`、`write_failed`），英文界面不会混入中文报错。
- Toast 区域常驻 DOM 作为 `aria-live="polite"` 区域；错误使用警示图标与语气。
- 模态对话框：`role="dialog"` / `aria-modal` / `aria-labelledby`、打开聚焦默认按钮、Tab 焦点陷阱、Esc 关闭、关闭后焦点归还。
- 完成/删除/移回/添加成就/保存或取消编辑后，焦点会落到对应墙标题、编辑按钮或输入框。
- 单行输入都有 IME 守卫：中文输入法按 Enter 选词不会误提交表单或把半截拼音加进子任务；子任务与笔记框的快捷提交同样有守卫。
- 子任务勾选走服务端原子动作 `toggleSubtask`，快速连续勾选不同子任务不会互相覆盖；完成、移回、置顶、排序、加灵感等都有进行中锁。
- 触控设备（`pointer: coarse`）下输入字号 16px 防缩放，主要按钮/芯片/勾选框放大到 32–36px。
- 颜色对比：版式与控件只用 DSH 主题 token（`--dsw-alias-*`、`--dsw-radius-*`、`--dsw-shadow-*`）与 `color-mix()` 派生色；浅色主题下小号彩色文字（金、蓝、警示、错误、成功）会与主文字色混合加深到 ≥4.5:1，深色主题用原始 token/金色。硬编码颜色只用于奖牌、彩带、示意图与金色强调色。`prefers-reduced-motion` 下关闭动效并隐藏彩带。

## 配置

配置由插件自己的 `cordis.patch.yml` 提供默认值；要改时在 profile 的 `cordis.patch.yml` 里按行 id 覆盖（`config` 是**整块替换**，没写的键会回到默认值）：

```yaml
- id: todo-wall
  name: dsh-todo-wall
  config:
    dataFile: ''      # 留空 = $DSH_HOME/todo-wall/data.json；也可以填绝对路径
    tools: true       # 是否注册 todo_wall 助手工具
    guidance: true    # 是否在系统提示里加入墙上的动态摘要（每轮多一小段文本，介意可关）
    deskbox:            # 同步到 DeskBox 原生「待办」格子（见「同步到 DeskBox 桌面待办」）
      enabled: true     # 是否显示「同步 DeskBox」按钮并开放同步接口；false 可完全关闭
      widgetId: ''      # 留空 = 自动使用唯一启用的 DeskBox 待办格子；有多个格子时填其 ID
      pipeName: ''      # 留空 = 自动发现 DeskBox Agent 命名管道
      autoSyncSeconds: 0 # 0 = 仅手动；>0 定时尝试（仍需在 DeskBox 点允许）
```

## HTTP 接口（本机）

浏览器端通过宿主 `webServer` 上的一个前缀路由访问（客户端使用相对于页面 `<base>` 的路径 `api/todo-wall/...`）：

- `GET /api/todo-wall/state` → `{ ok: true, data: snapshot }`（含 `todos`、`achievements`、`stats`、`revision`、`dataFile`、`notice`）。
- `GET /api/todo-wall/health` → `{ ok: true, version, dataFile, counts }`。
- `GET /api/todo-wall/deskbox` → `{ ok: true, result: { enabled, autoSyncSeconds, busy, widgetId, lastSyncAt, lastTrigger, lastResult, lastError } }`；只读内存状态，不触发 DeskBox 审批。
- `POST /api/todo-wall/deskbox/sync` → 执行一次 DeskBox 同步（只接受同源 POST）。成功 `{ ok: true, result: summary, data: snapshot }`，`summary` 含 `at`、`created`、`updated`、`completed`、`restored`、`removed`、`unchanged`、`warnings`；失败为 `{ ok: false, error: { code: 'deskbox_*', message } }`（如 `deskbox_denied`、`deskbox_offline`、`deskbox_conflict`）。会触发 DeskBox 的审批弹窗。
- `POST /api/todo-wall/action`（`content-type: application/json`）→ `{ action, ...payload }`，返回 `{ ok: true, result, data }`。动作：`addTodo` / `updateTodo` / `deleteTodo` / `toggleSubtask` / `completeTodo` / `restoreAchievement` / `addAchievement` / `updateAchievement` / `deleteAchievement` / `reorderTodos` / `importData`；`pick` 由路由直接处理，不写盘。

安全说明：路由声明 `auth: 'anonymous'`，因为数据是本地个人文件，且 DSH 的连接层对匿名路由仍执行 Host/Origin 来源检查；路由自身还会拒绝跨源 `Origin`、跨站 `Sec-Fetch-Site` 和非 JSON 的 POST。这让本机的 `curl`/脚本可以备份或诊断，而网页只能同源调用。详见工程报告 §11。

## 界面截图

以下均为**真实界面截图**（演示数据，不含个人待办）：由插件实际前端 `client.js` 在 Chromium 中配合 DSH 真实主题 token 渲染，非手绘示意图；1440 逻辑宽度、2x 像素密度。侧边栏入口与徽标属于 DSH 宿主壳，不在页面截图内。

### 深色主题

![待办墙与成就墙界面截图（深色主题，演示数据）](docs/preview-dark.png)

### 空墙状态（浅色）

![空墙状态：待办墙给出 8 条一键灵感小事，成就墙展开记录成就表单](docs/preview-empty.png)

## 工程报告

**[docs/ENGINEERING_REPORT.md](docs/ENGINEERING_REPORT.md)** 是本项目的完整工程报告，包含：背景与目标、需求对照、系统架构与数据流、逐项功能规格、数据模型与状态机、统计口径与推荐算法、HTTP 与工具接口、客户端与宿主端设计、安全与隐私、可靠性与性能、兼容性与国际化、测试与验证记录、已知限制与后续路线、错误码表与本地验证命令。

## 开发与测试

零依赖、零构建：`index.js`、`lib/*.js`、`client.js` 都是可直接运行的普通 ESM / 经典脚本；`client.js` 只使用 DSH 浏览器基线的 `react` / `react-dom`。

```bash
# 语法
node --check index.js client.js lib/*.js tests/*.mjs

# 字典一致性（中/英各 273 键，所有字面使用的键都存在）
node tests/check-dicts.mjs

# 宿主端离线测试（临时目录；不碰真实数据）
node tests/test-store.mjs

# DeskBox 同步：真实 WallStore + 仿真 DeskBox，含命名管道协议（离线，临时目录/管道）
node tests/test-deskbox-sync.mjs

# 可选：对运行中的 DSH 真正同步一次到 DeskBox（会弹出审批；先备份数据）
node scripts/deskbox-sync.mjs --url http://127.0.0.1:<DSH Web 端口>

# 组件离屏渲染与逻辑测试（需要 react@19 + react-dom；把 WALL_REACT_BASE 指向装有它们的 package.json）
WALL_REACT_BASE="<path-to>/package.json" node tests/ui-logic-test.mjs

# 真实接口端到端（可选；会临时写入并清理带 【E2E】 前缀的条目；请先备份或指向测试数据文件）
WALL_BASE_URL="http://127.0.0.1:9086" node tests/api-e2e.mjs
```

GitHub Actions（`.github/workflows/ci.yml`）会在 push / PR 时跑语法、字典、离线存储与组件渲染测试。更多修改指引见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 兼容性与验证状态

- **运行环境**：DeepSeek Harness `0.4.0-rc.2`，Node.js ≥ 22；Windows 上实测，逻辑无平台特定依赖（macOS 顶部安全区与 Toast 位置用宿主变量适配，未做真机视觉验证）。
- **语言**：中文与英文；其它语言回退英文；日期随语言。
- **已验证**：安装与多次重载 `application: applied`；三个客户端槽位 `active: true`；`todo_wall` 工具由独立子代理实际走完 16 步全流程并在空墙回归；真实 HTTP 接口 33/33 断言；组件离屏渲染 20/20（中英文、空墙、两个弹窗、跨午夜统计、推荐项消失回归）；中英字典各 273 键一致；`toggleSubtask` 并发与 404 回归；宣传视频（第二版，72.45 s · 1080p60）ffmpeg 全片解码零错误、−15.5 LUFS / −1.5 dBTP，并抽帧读图复核（限制见 `promo/README.md`）。DeskBox 同步：`tests/test-deskbox-sync.mjs` 17/17（真实 `WallStore` + 仿真 DeskBox + 真实命名管道协议 + 路由）；对真实 DeskBox 1.6.5 完成首次同步，新增 21 项（19 条待办 + 2 项由待办完成的成就），待办墙数据与原有本地示例待办均未被破坏；宿主动态重载后 `GET /api/todo-wall/deskbox` 返回 200。
- **未验证 / 限制**：README 的三张截图（浅色、深色、空墙）是插件真实前端在 Chromium + DSH 真实主题 token 下用演示数据渲染的，已用脚本核对布局（两墙并排、无横向溢出、无文字截断、浅/深色切换正常）并逐张读图检查，另检查了成就表单与导入弹窗的调试截图；但未截到带 DSH 侧边栏的完整窗口（宣传视频同理，未录到 DSH 整窗）；窄屏、拖拽手感、真实输入法行为与读屏尚未真机验收。未重启 DSH（通过安装与重载生效）。详见工程报告 §14.4 与 §15。DeskBox 的勾选完成回写、取消完成、删除、多格子、审批拒绝等路径由 17 项离线/命名管道/路由测试覆盖；为避免改动真实待办与成就，未对真实 DeskBox 数据执行这些写操作；页面「同步 DeskBox」按钮未做真实点击录屏验收（其 SSR/交互逻辑在组件测试与独立 mock 中通过）。

## 许可

[MIT](LICENSE) © 2027 dsh-todo-wall contributors
