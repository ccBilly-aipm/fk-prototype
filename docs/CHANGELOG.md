# 变更记录

## 2026-12-03 · 首次开源

- 示例替换为虚构的「流动图书馆调度」，包含四个页面、五个页面方案、可下载的排班表、可复用模板和首屏方案探索。
- 修复成组复制时的动作与表格引用、本地服务的访问限制，以及 HTML 导出校验对有效页面按钮的误报。涉及 `packages/shared/src/tree.ts`、`packages/server/src/index.ts` 和 `skills/fk-prototype-html/scripts/lib/project.mjs`。
- 通过构建、类型检查和 455 个测试。示例校验和 HTML 导出均无警告。浏览器实测并排对比、筛选、抽屉沙箱、跨页和 CSV 下载。
