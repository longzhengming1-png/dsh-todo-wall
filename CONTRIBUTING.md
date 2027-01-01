# 参与贡献

感谢你愿意改进 **dsh-todo-wall（待办墙 · 成就墙）**。这是一个刻意保持「零依赖、零构建」的 DSH 本地插件，改动时请尽量保持这个特性。

## 开发环境

- DeepSeek Harness `0.4.0-rc.2`（或兼容的 0.4.x 版本）
- Node.js ≥ 22（测试脚本也只需要 Node，无需安装任何包）
- 可选：`react@19.3.1` + `react-dom@19.3.1`（仅 `tests/ui-logic-test.mjs` 的离屏渲染测试需要）

## 目录速览

| 路径 | 说明 |
| --- | --- |
| `index.js` | Host 入口：装配 store / routes / tools / guidance |
| `lib/store.js` | 持久化、串行动作队列、全部 `action`（改行为通常从这里开始） |
| `lib/model.js` | 归一化、排序、统计（连续天数/里程碑/7 天）、`pick` 推荐 |
| `lib/routes.js` | `/api/todo-wall` 的 `state` / `health` / `action` |
| `lib/tools.js` | `todo_wall` Agent 工具（11 个 action） |
| `lib/guidance.js` | 系统提示动态摘要 |
| `client.js` | 浏览器端全部组件、store、样式与中英字典（单文件经典脚本，无 JSX） |
| `tests/` | 离线存储、真实接口、组件离屏渲染、字典校验 |
| `docs/ENGINEERING_REPORT.md` | 完整工程报告（架构、功能、数据、验证、限制） |

## 本地验证

```bash
# 1) 语法
node --check index.js client.js lib/*.js

# 2) 字典一致性（新增文案时必跑）
node tests/check-dicts.mjs

# 3) 宿主端离线测试（临时目录，不碰真实数据）
node tests/test-store.mjs

# 4) 组件离屏渲染测试（需要 react 19 + react-dom；把 WALL_REACT_BASE 指向装有它们的 package.json）
WALL_REACT_BASE="<path-to>/package.json" node tests/ui-logic-test.mjs

# 5) 真实接口端到端（可选；会临时写入并清理带 【E2E】 前缀的条目，需要运行中的 DSH）
WALL_BASE_URL="http://127.0.0.1:9086" node tests/api-e2e.mjs
```

> 第 5 项会操作用户的真实墙（测试条目会自动清理）；不要在正在使用的个人数据上随意运行。更安全的做法是先把 `dataFile` 指向临时文件再启动一个测试实例。

## 修改指引

- **新增/修改界面文案**：同时更新 `client.js` 中 `ZH` 与 `EN` 两个字典，并运行 `tests/check-dicts.mjs`。
- **新增 `action`**：在 `lib/store.js` 的 `applyAction` 里实现（必须作用于传入的草稿并返回可序列化结果），在 `lib/routes.js` 无需额外路由；如 Agent 需要，再扩展 `lib/tools.js` 的枚举、描述与执行分支；同步更新 README / 工程报告。
- **新增服务端错误**：抛出 `new WallError('code', '中文说明', status)`，并在 `client.js` 的 `error.<code>` 字典里补齐中英文；客户端 `errorText` 会自动映射。
- **改样式**：只使用 `--dsw-alias-*` / `--dsw-radius-*` / `--dsw-shadow-*` 主题 token 与 `color-mix()` 派生色；小号彩色文字使用 `--tw-*-text` 文字安全色；硬编码颜色仅限奖牌、彩带、示意图等装饰美术。同时检查浅色与深色主题。
- **改拖拽/焦点/输入法相关逻辑**：请阅读工程报告 §9.4 与 §14.3，那里记录了已经修过的坑（落点算法、IME 守卫、草稿注册表、连点锁等）。
- **改数据格式**：务必保持向后兼容（`normalizeDoc` 容忍旧字段/缺失字段），并在 `tests/test-store.mjs` 加回归。

## 提交与 PR

- 建议使用 [Conventional Commits](https://www.conventionalcommits.org/zh-hans/) 风格：`feat: …`、`fix: …`、`docs: …`、`test: …`、`refactor: …`。
- 一个 PR 聚焦一件事；说明「改了什么、为什么、怎么验证的」。涉及界面的改动请附上浅色/深色截图（如果条件允许）。
- 提交前请确保：`node --check` 全部通过、`tests/check-dicts.mjs` 通过、`tests/test-store.mjs` 通过；改到渲染逻辑时跑 `tests/ui-logic-test.mjs`。
- 不要提交任何用户数据（`~/.dsh/todo-wall/` 下的文件不在仓库内）、凭据、个人路径或本机截图以外的隐私内容。
- 不要在提交里加入第三方依赖或构建产物；如确实需要，请先在 Issue 里讨论。

## 报告问题

请尽量附上：DSH 版本、操作系统、复现步骤、期望结果与实际结果、相关截图或浏览器控制台/宿主日志片段（注意打码个人信息）。安全问题请勿公开提交可利用细节，先通过仓库的私密渠道联系维护者。

## 许可

提交贡献即表示你同意以 [MIT License](LICENSE) 授权你的贡献。
