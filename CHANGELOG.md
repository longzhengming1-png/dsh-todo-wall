# Changelog

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 的组织方式，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

### Added

- **DeskBox 同步（可选，默认可用）**：把待办墙单向镜像到开源桌面整理工具 DeskBox（1.6.5+）的原生「待办」格子——通过 DeskBox 官方 Agent 命名管道与 `externalSource` / `externalId` 外部键（不直接改 `todo.json`），同步标题、Markdown 说明、三档优先级、截止日期与子任务；DeskBox 里的完成/取消完成回写为待办墙的完成（→成就墙）/ 移回待办，并支持历史「由待办完成」成就回填、删除同步与多格子选择。新增 `lib/deskbox-sync.js`、HTTP `GET /api/todo-wall/deskbox` 与 `POST /api/todo-wall/deskbox/sync`、页面「同步 DeskBox」按钮、`scripts/deskbox-sync.mjs` 命令行工具、`deskbox.{enabled,widgetId,pipeName,autoSyncSeconds}` 配置，以及 `tests/test-deskbox-sync.mjs`（17 项离线/命名管道/路由测试，CI 同步执行）。DeskBox 每次访问仍按其安全设计在弹窗中由用户点「允许」；15 分钟内同连接同操作可复用授权。
- **宣传视频（第二版，替换 83 秒旧版）**：`promo/dsh-todo-wall-promo.mp4` 重做为 **72.45 秒 · 1920×1080 · 60 fps** 的短片（H.264 High@L4.2 + AAC 192k，约 25 MB；−15.5 LUFS / −1.5 dBTP）：插件作者第一人称文案（共情开场 → 添加待办 → 帮我挑一件并完成 → 成就墙 → 里程碑与 7 天 → DSH 助手 pick/add → 导入/深色/英文 → GitHub CTA）；女声旁白换为更年轻活泼的「晓伊」神经语音（文字稿见 `promo/README.md`）；配乐按需求选用网络热门纯音乐《We Never / 若如初见》（Claude 开智小曲，第三方版权，发布前请确认授权），配少量自制合成音效；录屏以 4482 帧高帧率采集、60 fps 输出，镜头缓动推拉、光标 GPU 合成、主题切换暖白过场，解决旧版卡顿；封面 `promo/poster.jpg` 重拍；README、`promo/README.md`、工程报告与 Release 附件同步更新。
- 回归测试：`tests/ui-logic-test.mjs` 新增「推荐项在渲染前已消失时不崩溃」用例（组件测试 20/20）。

### Fixed

- 完成或删除「帮我挑一件」选中的待办后，`todos.find(...)` 返回 `undefined`，`pickedTodo !== null` 仍为真，渲染读取 `.id` 抛错，整面墙进入错误边界（随后「帮我挑一件」、刷新、导入等全部失效）。现将 `pickedTodo` 归一化为 `null`；录制宣传视频时由真实交互暴露。

### Changed

- README、插件详情页（`docs/DETAIL*.md`）与预览图改为**真实界面截图**：`docs/preview.png`（浅色）、`docs/preview-dark.png`（深色）与 `docs/preview-empty.png`（空墙状态），由插件实际前端 `client.js` 在 Chromium 中配合从安装包提取的 DSH 真实主题 token 与**演示数据**渲染，替换原先手绘的 `preview.svg`。截图不含任何个人待办，也不包含 DSH 侧边栏宿主壳。
- 界面打磨（基于真实截图的读图评审）：成就墙头部新增「记录一项成就」按钮，与待办墙「帮我挑一件」对称（表单从该按钮展开，空墙默认展开；打开期间按钮隐藏）；待办完成圈加品牌蓝描边与淡底更易识别；卡片底部留白收紧、操作按钮略缩小；中文长日期在「日」与「星期」之间加空格；移除成就表单重复的顶部「取消」与导入弹窗重复的「还没有选择文件」文案；README 增加深色与空墙状态截图。
- 更正产品名称：此前文档误写为 `DeepSeekRuntime`；实际产品名为 **DeepSeek Harness**（简称 DSH，安装目录与可执行文件名为 `DeepSeek Harness`）。README、CONTRIBUTING、工程报告与 GitHub 仓库描述已同步更新。

## [1.0.0] - 2027-01-01

首个公开版本。

### Added

- **待办墙**：添加（标题 + 可展开的详细说明 + 优先级/截止日期/标签）、卡片（徽章、说明折叠、子任务进度与直接勾选、标签）、内联编辑、删除确认、置顶、上移/下移、拖动排序、四种排序、四种筛选、全局搜索。
- **成就墙**：待办完成后自动进入（记录完成日期、说明、标签、子任务快照，按优先级配金/银/铜牌）；手动添加成就（标题、说明、日期、徽章、标签）；内联编辑、置顶、删除确认；「移回待办」；「由待办完成 / 手动记录」来源标识。
- **侧边栏入口**：`sidebar.panellist` 全局面板（`order: -1` 排在所有面板之上）+ `sidebar.panellist.trailing` 待办计数徽标（0 隐藏、>99 显示 `99+`、读屏文案）；主面板 `main['todo-wall']`。
- **顶部概览**：本地化日期、按时段问候、每日一句、四个统计块、导入/导出/刷新、同步状态、搜索。
- **游戏化与反馈**：里程碑徽章（1/3/5/10/20/50/100/200/500）、连续达成与最长记录、最近 7 天完成柱状图、完成/添加成就彩带、带「撤销」的完成提示、空墙灵感小事、推荐聚焦条。
- **「帮我挑一件」**：按逾期/今天到期/两天内到期/重要/置顶加权 + 随机扰动的只读推荐；界面与 Agent 工具共用。
- **数据与备份**：`$DSH_HOME/todo-wall/data.json` 原子写、串行队列、每日备份（保留 14 份）、损坏文件另存与恢复提示、导入（合并/覆盖，覆盖需勾选确认，合并报告跳过数）、导出 JSON。
- **同步**：6 秒静默轮询 + 窗口聚焦/可见性恢复即时同步；revision 防回退；同 revision 下 stats 变化（跨午夜）也会采用；同步失败显示 `stale` 提示并自动重试。
- **Agent 集成**：`todo_wall` 工具（`list` / `add` / `update` / `complete` / `remove` / `restore` / `add_achievement` / `update_achievement` / `remove_achievement` / `pick` / `stats`）与 `todo-wall:awareness` 系统提示动态摘要；可分别用 `tools` / `guidance` 关闭。
- **配置**：`dataFile`、`tools`、`guidance`。
- **国际化**：中文/英文界面各 251 个键；服务端 19 个错误码双语映射；日期随语言。
- **无障碍与输入体验**：对话框焦点陷阱/Esc/焦点归还、操作后焦点落点、常驻 live region、`aria-label`/`aria-pressed`/`aria-expanded`/`aria-controls`、进度条与图表读屏摘要、奖牌读屏文本、中文输入法 Enter 守卫、`prefers-reduced-motion`、粗指针放大、错误边界。
- **工程**：无第三方依赖、无构建；`tests/` 四套校验脚本；GitHub Actions CI；完整工程报告 `docs/ENGINEERING_REPORT.md`。

### Fixed（发布前评审发现并修复）

- 删除确认与导入弹窗因未从 React 解构 `useId` 而打开即崩溃。
- 跨午夜后日期、逾期/今日到期统计、到期徽章、7 天图与「本月」筛选不刷新。
- 拖拽向下拖一格无效；跨置顶分组拖动时高亮与结果不一致。
- 中文输入法按 Enter 选词会提前提交子任务/表单。
- 浅色主题下金色/蓝色/警示/成功小字对比度不足。
- 英文界面错误提示混入中文服务端文案。
- 编辑草稿在筛选/搜索/推荐/置顶后丢失；添加请求在途时新输入被清空。
- 完成后新成就被成就墙筛选/搜索隐藏；墙计数未反映筛选状态。
- 快速连点导致的子任务覆盖、重复移回、重复添加灵感、重复排序。
- 导入跳过数未提示、无效条目静默成功；覆盖导入缺少额外确认。
- Toast live region 动态挂载；多个操作后焦点丢失；7 天图/里程碑/奖牌读屏信息不足；重复 SVG 渐变 id；无错误边界。
- 文档与实现不一致处（把手位置、图标配色、「更多」菜单行为、验证表述等）。

### Security

- HTTP 路由来源围栏（同源 `Origin`、拒绝跨站 `Sec-Fetch-Site`、仅接受 `application/json` 的 POST）、请求体上限、输入清洗与长度限制、无 `innerHTML`/`eval`、Agent 写操作需用户同意的提示词约束、数据仅存本机且无外部网络请求。

### Testing

- 真实 HTTP 端到端 33/33；组件离屏渲染 18/18；`todo_wall` 工具 16 步全流程；字典 251 键双向一致；离线存储/工具/损坏恢复/备份测试；重载与 `toggleSubtask` 并发回归。未做真实截图视觉验收（详见工程报告 §14.4）。

[Unreleased]: https://github.com/longzhengming1-png/dsh-todo-wall/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/longzhengming1-png/dsh-todo-wall/releases/tag/v1.0.0
