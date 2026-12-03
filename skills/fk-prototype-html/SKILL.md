---
name: fk-prototype-html
description: 把产品需求变成 fk-prototype 工作区里的可点击原型。用于复用原生积木搭页面、修改现有流程、为同一想法写多套候选模块、校验工作区或导出离线 HTML。
---

# fk-prototype-html

直接编辑工作台正在读取的文件，让产品经理能在界面里看到、点击和比较结果。工作台监听文件变化并自动刷新。需要分享时，可以另行导出可双击打开的单文件 HTML。

## 何时使用

- 用户给出 `workspace` 目录（含 `app-shell.json`、`site-tree.json`、`pages/*.json`），要求生成 / 更新可交互原型 HTML。
- 要在现有原型上加页面、Tab、筛选、表格、弹窗、抽屉、下拉、悬浮说明、Excel 导出。
- 原型行为异常，需要定位是 JSON 结构问题还是交互绑定问题。

## 目录与命令

```text
skills/fk-prototype-html/
├── SKILL.md
├── schema-guide.md                  # Schema 速查与最小完整示例
├── scripts/
│   ├── validate-project.mjs         # 结构与引用完整性校验
│   ├── build-prototype-html.mjs     # 单文件 HTML 编译
│   ├── smoke-test.mjs               # 自测（含 workspace-demo 实跑）
│   ├── lib/project.mjs              # 加载 / 校验 / CSV 工具
│   ├── lib/render.mjs               # 积木与壳层渲染
│   └── runtime/                     # 内联 CSS / 零依赖运行时 JS
└── examples/
    ├── demo-workspace/              # 覆盖 12 类积木 + 6 种交互的完整示例
    └── minimal-workspace/           # 单页零 warning 的最小可编译示例
```

```bash
node scripts/validate-project.mjs <workspace> [--strict] [--json]
node scripts/validate-project.mjs <workspace> --exploration <batch-id>
node scripts/build-prototype-html.mjs <workspace> [-o out.html] [--variant <id>] [--strict] [--json]
node scripts/smoke-test.mjs
```

- 校验退出码：`0` 通过，`1` 有 error，`2` 参数 / 工作区错误。`--strict` 把 warning 视为 error。
- 编译默认输出 `<workspace>/dist/prototype.html`；校验失败时**拒绝产出**。
- 产物为单文件：CSS、运行时 JS、Excel CSV 数据全部内联，无网络请求、无外部资源。

## 工作区模型

| 文件 | 作用 | 关键内容 |
|---|---|---|
| `project.json` | 项目与页面清单 | `name`、`pages[{id,title,path}]`、`menu` |
| `app-shell.json` | 公共底板 | `viewport`、`header`、`sidebar`、`contentSlot`、`pageOverrides` |
| `pages/*.json` | 单页内容 | `PageDocument`：`variants[].blocks[]` |
| `site-tree.json` | 组织树 + 交互图谱 | `nodes[]`（app/nav/page/tab/block/overlay）、`interactions[]` |
| `assets/excel/*` | Excel 下载模板 | CSV 文本，供 `templateAssetPath` 引用 |
| `html-blocks/*` | 自由 HTML 片段 | 供 `FreeHtmlBlock.mode = "file"` 引用 |

字段的权威定义见 `packages/shared/src/schema.ts`；本 Skill 的 `schema-guide.md` 是精简速查。

## 从想法到可点的原型

1. 确定这次要验证的角色、任务和完成动作。需求有多种合理解法时，先提取共同业务样例，再进入「方案探索」。需求已经明确时，直接搭一条从入口到完成反馈的最短路径。
2. 找实际工作区。工作台已打开时，从当前服务的 `/api/health` 读取 `workspaceDir`。用户给出工作区路径时以该路径为准。新原型可从 `workspace-demo` 的独立副本开始，用 `WORKSPACE_DIR` 启动服务。
3. 查 [积木字段与 JSON](schema-guide.md#5-原生积木)。数值总览用 `KpiGroup`，分类对比或趋势用 `Chart`，列表用 `StatusTabs` / `FilterBar` / `DataTable`，查看与提交用 `modal-drawer` / `FormSection`。页面中部、底部或空态旁边的动作复用 `ActionBar`，业务说明、异常和空态用 `Notice`。跨页面共享的组合可以从工作区 `templates/` 找，再用新 id 插入。
4. 写真实业务文案和可区分的示例数据。按钮绑定页面、弹层、提示或下载，并走一遍会改变评审结论的分支。有专属视觉且现有积木无法表达时，才用 `FreeHtmlBlock`。
5. 校验后交付当前预览地址、页面入口和最短点击路线。明确说明做了哪类验证。需要评审附件时运行离线导出，并在导出文件里实点关键动作。

## 方案探索

在「方案探索」新建空批次后，可以复制当前批次指令。按指令中的健康接口确定工作区，再读 `explorations/<batch-id>.json` 和目标页面。沿用该文件的 `id`、`targetPageId`、`createdAt` 和 `variantId`，填入各方案的 `label`、`summary` 和 `blocks`。

- 每套方案回答同一个产品问题。沿用同一组样例数据，改变信息优先级、入口或关键步骤。`summary` 写清优化了哪种任务和对应取舍。
- `blocks` 中的每个顶层积木对应画廊里一个可勾选模块。需要一起合入的按钮、目标弹层等放进同一个 `GridContainer`。批次内的积木 id 用方案前缀区分。
- 写入批次 JSON 后运行 `validate-project.mjs <workspace> --exploration <batch-id>`，检查画廊已出现候选。由用户跨方案勾选模块，再用拼装篮合入。合入后检查画布和完整预览中的绑定。

## 文件编辑与离线交付

### 生成原型

1. 读 `project.json` → 得到页面 id 与文件路径。
2. 读 `app-shell.json` → 理解顶栏、侧边栏、内容槽与页面标题覆盖。
3. 读 `site-tree.json` → 理解页面归属、Tab、积木节点与交互规则。
4. 按需读 `pages/*.json` → 确认积木内容与状态值。
5. 运行 `validate-project.mjs`，先消除 error（warning 可保留但要在汇报中说明）。
6. 运行 `build-prototype-html.mjs`，确认 `PASS` 与输出路径；汇报 pages / blocks / interactions / overlays / excel 数量。

### 按自然语言修改

1. **定位**：用 id 检索 JSON，而不是猜文件。先 `grep` 页面标题 / 积木 id / 交互 id。
2. **改文件**：只改工作区内 JSON；页面内容改 `pages/*.json`，壳层改 `app-shell.json`，交互与组织关系改 `site-tree.json`。
3. **保 id**：除用户明确要求改名，保持既有 `id` 稳定；新增 id 必须全局唯一（页面内积木 id 唯一，site-tree 节点 id 全树唯一）。
4. **验证**：运行校验脚本并打开工作台确认热刷新。需要单文件时再编译和打开 HTML。

常用改法：

| 需求 | 改动位置 |
|---|---|
| 改顶栏标题 / 按钮 | `app-shell.json` → `header.title` / `header.actions` |
| 加侧边栏入口 | `app-shell.json` → `sidebar.items[]`，`pageId` 必须对应真实页面 |
| 加页面 | 新建 `pages/<id>.json`，登记 `project.json.pages`，在 `site-tree.json` 加 `page` 节点（可选加侧边栏入口） |
| 加 Tab 过滤 | `StatusTabs.props.tabs[]`，Tab id 后缀与 statusMap 值对齐（见下） |
| 加弹窗 / 抽屉 | 页面加 `modal-drawer` 积木，`site-tree.interactions` 加 `open-modal` / `open-drawer` 规则 |
| 加下拉 / 悬浮说明 | 页面加 `dropdown-select` / `tooltip-field` 积木，规则按需绑定 |
| 加图表、按钮组和业务提示 | 页面加 `Chart` / `ActionBar` / `Notice` 积木，在 `actions[].binding` 中设置独立按钮动作 |
| 加 Excel 导出 | 页面加 `excel-action` 积木，或 `site-tree` 加 `download-excel` 规则并配置 `templateAssetPath` |
| 调整两栏布局 | 用 `GridContainer` 包住子积木，`props.layout` 为 `two-col` / `three-col` / `left-wide` / `right-wide` |

## 理解公共壳层

- `header.actions[].id` 与可选 `actionId` 都会参与交互匹配：`site-tree` 中某个节点的 `refId` 等于其中任意一个，规则就绑到该按钮。
- `sidebar.items[]` 是原生切页入口，点击直接按 `pageId` 切页，**不需要** `navigate-page` 规则；`children` 生成可展开子菜单。
- `sidebar.collapsed` 是初始折叠状态；运行时折叠状态按项目名持久化到 `localStorage`。
- `contentSlot.mode = "fill"` 撑满剩余空间；`custom` 用 `width/height` 固定子容器；`padding` 控制内边距。
- `pageOverrides[pageId].headerTitle` 覆盖该页顶栏标题；`activeNavId` 指定该页高亮的侧边栏项。页面切换时运行时自动更新标题与高亮。

## 理解页面组织树与交互

`site-tree.nodes` 用 `kind + refId` 把 UI 元素挂到树上：

| kind | refId 指向 | 说明 |
|---|---|---|
| `app` | 无 | 根节点 |
| `nav` | `sidebar.items[].id` | 侧边栏入口 |
| `page` | 页面 `id` | 该子树内规则默认归属此页 |
| `tab` | `StatusTabs.tabs[].id` | Tab 切换 |
| `block` | 积木 `id` | 按钮 / 表格 / 下拉 / 悬浮字段 / Excel 按钮 |
| `overlay` | `modal-drawer` 积木 `id` | 弹窗或抽屉目标 |

交互规则 `interactions[]` 通过 `sourceNodeId` 找到源节点，再用源节点的 `refId` 绑定到实际 UI：

| action | 绑定方式 | payload 关键字段 | 运行时效果 |
|---|---|---|---|
| `navigate-page` | 侧边栏本身已原生切页；规则用于语义记录 | `pageId` | 切换到目标页 |
| `switch-tab` | 源节点 `refId` = `tab.id`，或规则 `payload.tabId` 匹配 | `pageId`、`tabId` | 点击 Tab 并触发状态过滤 |
| `open-modal` / `open-drawer` | 源节点 `refId` = 触发积木 id（表格操作列按 `note` 中「」引用的按钮文案匹配） | `pageId`、`modalBlockId` / `drawerBlockId` | 打开对应覆盖层 |
| `show-tooltip` | 源节点 `refId` = `tooltip-field` 积木 id | `tooltipBlockId` | 悬停 / 点击显示说明 |
| `download-excel` | 源节点 `refId` = 顶栏 action id / `actionId` / 页头 action id | `fileName`、`templateAssetPath` | 点击下载 CSV |
| `show-toast` | 源节点 `refId` = 按钮 id | `message` | 显示点击提示 |

注意：

- 表格操作列按钮要绑定规则时，规则 `sourceNodeId` 必须指向**表格积木**节点，且 `payload.note` 用「」写出按钮文案，例如 `"note": "点击行内「查看详情」打开抽屉"`；没有「」时会绑定该表格的所有操作按钮。
- 顶栏 action 对应的 site 节点挂在 `app` 层（页面上下文外），可避免被当作页面积木而产生 `SITE_REF_BLOCK_MISSING` warning。
- 下拉只有 `trigger: "change"` 规则会绑定；`click` / `hover` 规则对下拉无效。
- 工具提示既可由运行时直接按 `data-tooltip-key` 工作，也可用 `show-tooltip` 规则显式声明语义。

## Tab 状态过滤约定

`StatusTabs` 会驱动**同页主表格**（优先取 site-tree 引用的 `DataTable`）按状态过滤：

1. Tab 标签含「全部 / 所有」→ 不过滤。
2. 否则取 Tab `id` 最后一个 `-` 之后的后缀；后缀等于 `statusMap[].value` 时生效。例如 `tab-pending` → `pending`。
3. 后缀匹配不到时，用 Tab 标签与 statusMap 标签做包含匹配。
4. 表格行状态取**第一个** `type: "status"` 列的单元格值（即 `row.cells[statusColumn.key]`）。

因此新增 Tab 时，优先采用 `tab-<状态值>` 命名，并确保 statusMap 中存在同名 value。

## 弹窗 / 抽屉

- 页面 blocks 中放 `modal-drawer` 积木（`mode: "modal"` 或 `"drawer"`），会渲染一个触发按钮；覆盖层 key 为 `<pageId>::<blockId>`。
- `site-tree` 的 `open-modal` / `open-drawer` 规则若指向同页真实积木，直接复用；若目标积木不存在，编译器会生成**占位覆盖层**并给出 `SYNTHETIC_OVERLAY` / `OVERLAY_BLOCK_MISSING` 告警，保证原型仍可演示。
- 目标 `payload.pageId` 必须与积木所属页面一致，否则覆盖层 key 对不上、点击不出现。

## Excel 下载

- `download-excel` 规则：数据键为规则 `id`；优先读 `payload.templateAssetPath`（相对工作区、必须存在），否则回退该页主表格生成 CSV。
- `excel-action` 积木：数据键为 `<pageId>::<blockId>`；可用 `props.templateAssetPath`，否则用 `columns + sampleRows` 生成。
- 下载文件名统一规范化为 `.csv`（`.xlsx` / `.xls` 后缀会被替换），内容为 `UTF-8 BOM + CSV`，Excel 可直接打开。
- 资源路径越出工作区会被忽略并产生 `ASSET_OUTSIDE_WORKSPACE` 告警。

## 常见问题定位

| 现象 | 优先检查 |
|---|---|
| 点击按钮没反应 | `sourceNodeId` 是否存在；节点 `refId` 是否等于按钮 id / 表格积木 id；`trigger` 是否与控件匹配（下拉必须 `change`）；表格按钮文案是否写在 `note` 的「」里 |
| Tab 点击不过滤 | Tab id 后缀是否等于 statusMap 的 value；是否存在 `type: "status"` 列；Tab 节点 `refId` 是否指向该 Tab |
| 弹窗 / 抽屉不出现 | 规则 `payload.pageId` 与目标积木所在页是否一致；目标积木 id 是否存在于该页 blocks；是否被 `hidden` |
| Excel 下载为空 | 是否有 `templateAssetPath` 或同页 `DataTable`；`fileName` 是否配置；路径是否在工作区内 |
| 页面切不过去 | `sidebar.items[].pageId` 是否存在于 `project.json.pages`；页面文件是否存在 |
| 布局不生效 | `GridContainer.props.layout` 是否合法；子积木必须放在 `children[]`，其他类型不消费 children |
| 产物缺少样式 / 脚本 | 是否改坏了 `scripts/runtime/`；重跑 `build` 的完整性检查会直接报错 |
| 校验报 `RULE_*` / `SITE_REF_*` | 交互或节点引用了不存在的页面 / Tab / 积木 / 导航 id |

## 约束

- 搭业务原型时，把改动放在用户指定的工作区文件里。
- 所有脚本保持 Node ESM、零外部依赖；产物不得引用 CDN 或本地外链。
- 不为了让校验通过而删除用户内容；warning 可以保留，但必须在汇报中列出。
- 交付离线 HTML 前运行校验与编译。改动渲染器或运行时后还要运行 `smoke-test.mjs`。

更细的字段表、状态过滤规则与最小完整示例见 `schema-guide.md`。
