# fk-prototype 开发约定

fk-prototype 是本地优先的 HTML 原型画布工作台。页面 JSON、共享导航、交互规则和 HTML 积木文件是原型的持久化来源。

修改代码前，先看 [CHANGELOG](docs/CHANGELOG.md) 的最新记录，以及 `git status` 和 `git diff`。

- `packages/shared/src/` 提供数据结构和公共操作。
- `packages/server/src/` 提供本地文件读写、监听和 WebSocket 同步。
- `packages/web/src/` 提供积木、画布、预览和状态管理。
- `workspace-demo/` 是公开的虚构示例。做手工回归时，把它复制到 `test-workspace/`，用 `WORKSPACE_DIR` 指向副本。
- `skills/fk-prototype-html/` 包含原型文件的写作约定、校验和 HTML 导出工具。

修改共享代码后先运行 `npm run build -w packages/shared`。交付前运行 `npm run typecheck` 和受影响的测试。改动示例时还应运行 `node skills/fk-prototype-html/scripts/validate-project.mjs workspace-demo`。

日常改动在 [CHANGELOG](docs/CHANGELOG.md) 顶部用 3–5 行记录现象、变更与实际验证。
