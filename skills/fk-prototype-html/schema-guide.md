# fk-prototype Schema 速查

面向 AI 读写 fk-prototype 工作区的精简 Schema。权威 TypeScript 定义见 `packages/shared/src/schema.ts`；完整示例见 `examples/demo-workspace/`，零 warning 最小示例见 `examples/minimal-workspace/`。

## 1. 工作区文件结构

```text
workspace/
├── project.json          # 项目与页面清单
├── app-shell.json        # 公共壳层（可缺省，缺省时按 project.menu / pages 生成）
├── site-tree.json        # 页面组织树与交互图谱（可缺省，缺省时无交互）
├── pages/
│   └── <pageId>.json     # 页面文档
├── assets/excel/         # Excel 模板（CSV 文本）
├── html-blocks/          # FreeHtmlBlock 的 HTML 片段
└── dist/                 # 编译产物（默认输出位置）
```

所有 id 建议使用小写短横线；页面内积木 id 必须唯一（同一页面的所有 variants 共用 id 空间），site-tree 节点 id 全树唯一，交互规则 id 全局唯一。

编译时每个页面只渲染一个变体：默认 `activeVariantId`，可用 `--variant <id>` 覆盖；其他变体仍参与校验。

## 2. `project.json`（ProjectDocument）

```json
{
  "name": "费用管理原型",
  "description": "可选",
  "pages": [
    { "id": "overview", "title": "费用总览", "path": "pages/overview.json" }
  ],
  "menu": [
    {
      "id": "group-expense",
      "label": "费用管理",
      "items": [{ "id": "menu-overview", "label": "费用总览", "pageId": "overview" }]
    }
  ],
  "updatedAt": "2026-12-02T09:00:00.000Z"
}
```

| 字段 | 必填 | 说明 |
|---|---|---|
| `name` | 是 | 产物标题与 localStorage 折叠状态键 |
| `pages[].id` | 是 | 页面 id，必须与页面文件内 `id` 一致 |
| `pages[].path` | 否 | 缺省为 `pages/<id>.json` |
| `menu` | 否 | 仅在没有 `app-shell.json` 时用于生成回退侧边栏 |

`pages/` 下未登记的文件也会被纳入（按文件名作 id），但会产生 `PAGE_NOT_IN_PROJECT` warning。

## 3. `app-shell.json`（AppShellSchema）

```json
{
  "viewport": { "preset": "1440x900", "width": 1440, "height": 900 },
  "header": {
    "visible": true,
    "height": 56,
    "title": "费用管理原型",
    "actions": [
      { "id": "hd-export", "label": "导出 Excel", "actionId": "act-export" },
      { "id": "hd-back", "label": "返回工作台" }
    ],
    "allowPageOverride": true
  },
  "sidebar": {
    "visible": true,
    "width": 232,
    "collapsedWidth": 64,
    "collapsed": false,
    "collapsible": true,
    "items": [
      { "id": "nav-overview", "label": "费用总览", "icon": "badge-check", "pageId": "overview", "badge": "3" },
      {
        "id": "nav-approvals",
        "label": "审批中心",
        "pageId": "approvals",
        "children": [{ "id": "nav-approvals-todo", "label": "待我审批", "pageId": "approvals" }]
      }
    ]
  },
  "contentSlot": { "mode": "fill", "padding": 24 },
  "pageOverrides": {
    "overview": { "headerTitle": "费用总览 · 2026 年 11 月", "activeNavId": "nav-overview" }
  }
}
```

| 字段 | 取值 | 说明 |
|---|---|---|
| `viewport.preset` | `1440x900` / `1280x800` / `custom` | 仅元信息；`width/height` 必须为正数 |
| `header.actions[].id` | string | 按钮唯一 id |
| `header.actions[].actionId` | string? | 与页面内 `PageHeader` action id 建立同义绑定 |
| `sidebar.items[].pageId` | 页面 id | 必须存在，否则 `NAV_PAGE_MISSING` |
| `sidebar.items[].icon` | string? | 内置图标名：`badge-check`、`shield-check`、`list-checks`、`grid`、`file`、`folder`、`plus` 等 |
| `sidebar.items[].children` | NavItem[]? | 生成可展开子菜单 |
| `contentSlot.mode` | `fill` / `custom` | `custom` 时用 `width` / `height` 固定内容槽 |
| `pageOverrides[pageId]` | object | `headerTitle` 覆盖顶栏标题；`activeNavId` 必须存在 |

## 4. 页面文档（PageDocument）

```json
{
  "id": "overview",
  "title": "费用总览",
  "breadcrumb": ["费用管理", "费用总览"],
  "activeVariantId": "v-main",
  "updatedAt": "2026-12-02T09:00:00.000Z",
  "variants": [
    {
      "id": "v-main",
      "name": "默认方案",
      "blocks": []
    }
  ]
}
```

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` / `title` | 是 | 页面标识与标题 |
| `breadcrumb` | 否 | 页面内 `PageHeader` 未配置时可用 |
| `activeVariantId` | 是 | 必须存在于 `variants[]`；编译默认渲染该变体 |
| `variants[].blocks` | 是 | 积木数组 |

构建器支持 `--variant <variantId>` 覆盖渲染变体。

### BlockNode 通用字段

```json
{
  "id": "ov-table",
  "type": "DataTable",
  "props": {},
  "hidden": false,
  "layout": { "fillRemaining": true, "minHeight": 320, "colSpan": 2, "responsive": true },
  "children": []
}
```

| 字段 | 说明 |
|---|---|
| `id` | 页面内唯一，交互与 site-tree 都靠它定位 |
| `type` | 原生积木类型，见下 |
| `props` | 类型专属配置 |
| `hidden` | `true` 时不渲染 |
| `layout.fillRemaining` | 弹性撑满剩余高度 |
| `layout.minHeight` | 最小高度（px） |
| `layout.colSpan` | 栅格占列数 |
| `layout.responsive` | 响应式标记 |
| `children` | 仅 `GridContainer` 消费；其他类型带 children 会产生 warning 且不渲染 |

## 5. 原生积木

### 5.1 `PageHeader`

```json
{
  "breadcrumb": ["费用管理", "费用总览"],
  "title": "费用总览",
  "description": "可选描述",
  "actions": [{ "id": "act-export", "label": "导出", "variant": "primary" }]
}
```

`breadcrumb` 必须为字符串数组，`actions` 必须为数组（可为空）。

### 5.2 `KpiGroup`

```json
{
  "columns": 4,
  "items": [
    { "id": "kpi-1", "label": "审批单总数", "value": "128", "unit": "单",
      "delta": "较上月 +16", "deltaTone": "success", "tone": "default" }
  ]
}
```

`columns` 只能为 2–6；`tone` / `deltaTone` 取 `default|success|warning|danger|info`。

### `Chart`、`ActionBar` 与 `Notice`

以下是可以直接放进 `variants[].blocks[]` 或候选方案 `blocks[]` 的完整积木。

```json
[
  {
    "id": "weekly-chart",
    "type": "Chart",
    "props": {
      "kind": "line", "title": "工单处理趋势", "unit": "单",
      "points": [{ "id": "mon", "label": "周一", "value": 12 }, { "id": "tue", "label": "周二", "value": 18 }]
    }
  },
  {
    "id": "review-actions",
    "type": "ActionBar",
    "props": { "actions": [
      { "id": "acknowledge", "label": "确认已查看", "variant": "primary", "binding": { "action": "show-toast", "payload": { "message": "已确认" } } }
    ] }
  },
  {
    "id": "no-overdue",
    "type": "Notice",
    "props": { "kind": "empty", "title": "暂无逾期工单", "description": "有逾期工单后会在这里显示。" }
  }
]
```

- `Chart.kind` 取 `bar` 或 `line`。`points` 按展示顺序排列，每个点提供唯一 `id`、`label` 和数值 `value`。空数组显示「暂无图表数据」。多序列可以先用两张同口径的图，图表数据由 `points` 显式提供。
- `ActionBar.props.actions[]` 的 `variant` 取 `primary`、`default` 或 `danger`。界面中的属性面板可以给每个按钮配置 `show-toast`（`message`）、`navigate-page`（`pageId`）、`open-modal`（`modalBlockId`）、`open-drawer`（`drawerBlockId`）、`download-excel`（`excelBlockId` 或 `templateAssetPath`）。这些字段写在 `binding.payload`，弹层和下载积木引用同页积木 id。可以给独立的弹层积木加 `hidden: true`，只通过绑定的按钮打开。
- `Notice.kind` 取 `info`、`success`、`warning`、`danger` 或 `empty`。它是固定的说明或状态模块。需要列表筛选后的空态时，使用 `DataTable.props.emptyText`。需要动作时，把 `Notice` 与 `ActionBar` 放在相邻位置。
- 可从 `workspace-demo/pages/inventory.json` 取完整页面示例，从 `workspace-demo/explorations/exp-dispatch-focus.json` 取跨方案拼装示例。

### 5.3 `StatusTabs`

```json
{
  "activeTabId": "tab-all",
  "tabs": [
    { "id": "tab-all", "label": "全部", "count": 128 },
    { "id": "tab-pending", "label": "待审批", "count": 23 }
  ],
  "actions": [{ "id": "act-sync", "label": "同步" }]
}
```

`tabs` 数组不能为空，`activeTabId` 必须指向其中一个 Tab。

### 5.4 `FilterBar`

```json
{
  "showQuery": true,
  "showReset": true,
  "items": [
    { "id": "f-keyword", "label": "关键字", "controlType": "input", "placeholder": "单据编号 / 申请人" },
    { "id": "f-org", "label": "归属组织", "controlType": "select", "placeholder": "请选择",
      "options": [{ "label": "半导体显示事业部", "value": "display" }] }
  ]
}
```

`controlType`：`input` / `select` / `date` / `radioCards`。筛选作用于同页主表格：关键字匹配行文本，`select` 匹配单元格显示文本或选项文本。

### 5.5 `DataTable`

```json
{
  "selectable": true,
  "showPagination": true,
  "pageSize": 4,
  "total": 6,
  "emptyText": "暂无数据",
  "columns": [
    { "id": "c-id", "key": "id", "title": "单据编号", "type": "text", "width": 160 },
    { "id": "c-amount", "key": "amount", "title": "金额（元）", "type": "number", "width": 140 },
    { "id": "c-status", "key": "status", "title": "状态", "type": "status", "width": 110,
      "statusMap": [
        { "value": "pending", "label": "待审批", "tone": "warning" },
        { "value": "approved", "label": "已通过", "tone": "success" }
      ] },
    { "id": "c-action", "key": "actions", "title": "操作", "type": "action", "width": 110, "actions": ["查看详情"] }
  ],
  "rows": [
    { "id": "r-1", "cells": { "id": "FY-1001", "amount": 128460.5, "status": "pending" } }
  ]
}
```

- `type`：`text` / `number` / `status` / `action`。
- 行状态取**第一个** `status` 列的 `cells[key]`，用于 Tab 过滤。
- `action` 列的按钮文案写在 `actions[]`，交互绑定依赖 site-tree 规则。
- `pageSize` 必须是正数。

### 5.6 `FormSection`

```json
{
  "title": "分摊规则设置",
  "columns": 2,
  "fields": [
    { "id": "ff-name", "label": "规则名称", "controlType": "input", "required": true, "value": "按部门人数分摊" },
    { "id": "ff-ratio", "label": "人数占比", "controlType": "number", "value": 45, "hint": "按 11 月在职人数计算" },
    { "id": "ff-note", "label": "备注", "controlType": "textarea", "span": 2 }
  ]
}
```

`columns` 只能为 1–3；`controlType`：`input|textarea|number|select|date|radioCards|switch`；`options` 用于 `select` / `radioCards`；`span` 为 1–3。

### 5.7 `GridContainer`

```json
{
  "id": "ov-grid",
  "type": "GridContainer",
  "props": { "layout": "two-col", "gap": 16 },
  "children": [
    { "id": "ov-form", "type": "FormSection", "props": { "columns": 2, "fields": [] } },
    { "id": "ov-dd", "type": "dropdown-select", "props": { "label": "分摊方式", "multiple": false, "searchable": true, "options": [] } }
  ]
}
```

`layout` 只能是 `two-col` / `three-col` / `left-wide` / `right-wide`。**注意 `layout` 在 `props` 内**，BlockNode 顶层的 `layout` 是自适应布局对象。

### 5.8 `FreeHtmlBlock`

```json
{ "mode": "inline", "html": "<div>任意 HTML</div>", "height": 200 }
```

`mode = "file"` 时读取 `<workspace>/html-blocks/<filename>`；`html` 原样注入，使用方需自行保证内容可信。

### 5.9 `modal-drawer`

```json
{
  "mode": "drawer",
  "triggerLabel": "查看详情",
  "title": "审批详情",
  "width": 480,
  "description": "单据 FY-2026-1001",
  "content": "补充说明文本",
  "fields": [
    { "id": "df-note", "label": "审批意见", "controlType": "textarea", "span": 2 }
  ]
}
```

`mode`：`modal` / `drawer`；`triggerLabel`、`title` 必填。覆盖层 key 为 `<pageId>::<blockId>`。

### 5.10 `dropdown-select`

```json
{
  "label": "分摊方式（级联选择）",
  "placeholder": "请选择",
  "multiple": false,
  "searchable": true,
  "value": "org-headcount",
  "options": [
    {
      "label": "按组织分摊",
      "value": "org",
      "children": [
        { "label": "按部门人数", "value": "org-headcount" },
        { "label": "按部门费用", "value": "org-expense" }
      ]
    },
    { "label": "按成本中心分摊", "value": "cost-center" }
  ]
}
```

`multiple`、`searchable` 必须是布尔值；只有 `change` 触发器规则会绑定到下拉。

### 5.11 `tooltip-field`

```json
{
  "label": "11 月分摊金额（元）",
  "value": "¥1,284,560.35",
  "trigger": "hover",
  "popoverTitle": "费用口径说明",
  "popoverContent": "含税金额，汇率按 11 月 30 日中行现汇卖出价折算。",
  "required": true
}
```

`trigger`：`hover` / `click`；`popoverContent` 必填。

### 5.12 `excel-action`

```json
{
  "buttonText": "下载分摊明细",
  "fileName": "分摊明细-2026-11.xlsx",
  "columns": [
    { "key": "id", "title": "单据编号", "width": 160 },
    { "key": "amount", "title": "金额（元）", "width": 140 }
  ],
  "sampleRows": [{ "id": "FY-1001", "amount": 128460.5 }],
  "templateAssetPath": "assets/excel/allocation-sample.csv"
}
```

`buttonText`、`fileName`、`columns`、`sampleRows` 必填。`templateAssetPath` 存在时优先用模板内容，否则用 `columns + sampleRows` 生成 CSV。

## 6. `site-tree.json`（SiteTreeSchema）

```json
{
  "nodes": [
    {
      "id": "site-app", "kind": "app", "label": "费用管理原型",
      "children": [
        { "id": "site-nav-overview", "kind": "nav", "label": "费用总览", "refId": "nav-overview",
          "children": [
            { "id": "site-page-overview", "kind": "page", "label": "费用总览", "refId": "overview",
              "children": [
                { "id": "site-tab-pending", "kind": "tab", "label": "待审批", "refId": "tab-pending" },
                { "id": "site-block-table", "kind": "block", "label": "表格", "refId": "ov-table" },
                { "id": "site-overlay-drawer", "kind": "overlay", "label": "详情抽屉", "refId": "ov-drawer" }
              ] }
          ] }
      ]
    }
  ],
  "interactions": [
    { "id": "rule-detail", "sourceNodeId": "site-block-table", "trigger": "click",
      "action": "open-drawer", "targetNodeId": "site-overlay-drawer",
      "payload": { "pageId": "overview", "drawerBlockId": "ov-drawer", "note": "点击「查看详情」打开抽屉" } }
  ]
}
```

### kind 与 refId

| kind | refId 指向 | 规则绑定效果 |
|---|---|---|
| `app` | 无 | 仅组织树根 |
| `nav` | `sidebar.items[].id` | 标记导航节点（切页本身原生） |
| `page` | 页面 `id` | 子节点默认归属该页 |
| `tab` | `StatusTabs.tabs[].id` | 点击 Tab 绑定 |
| `block` | 积木 `id` | 绑定按钮 / 表格 / 下拉 / 悬浮字段 / Excel 按钮 |
| `overlay` | `modal-drawer` 积木 `id` | 弹窗 / 抽屉目标 |

### interactions 字段

| 字段 | 取值 | 说明 |
|---|---|---|
| `id` | string | 全局唯一；`download-excel` 的数据键就是它 |
| `sourceNodeId` | site 节点 id | 必须存在，决定绑定哪个 UI |
| `trigger` | `click` / `hover` / `change` | 下拉必须 `change` |
| `action` | 6 种动作 | 见下表 |
| `targetNodeId` | site 节点 id? | 目标节点（页面 / 覆盖层等） |
| `payload.pageId` | 页面 id? | 目标 / 归属页面 |
| `payload.tabId` | Tab id? | switch-tab 必填 |
| `payload.modalBlockId` / `drawerBlockId` | 积木 id? | 覆盖层目标 |
| `payload.tooltipBlockId` | 积木 id? | 悬浮窗目标 |
| `payload.templateAssetPath` | 工作区相对路径? | Excel 模板 |
| `payload.fileName` | string? | 下载文件名，最终规范为 `.csv` |
| `payload.message` | string? | 点击后的提示内容 |
| `payload.note` | string? | 表格按钮匹配时用「」标注文案 |

### 离线导出支持的 action

| action | payload 关键字段 | 运行效果 |
|---|---|---|
| `navigate-page` | `pageId` | 切换页面 |
| `switch-tab` | `pageId`、`tabId` | 切 Tab 并触发状态过滤 |
| `open-modal` | `pageId`、`modalBlockId`（或 target overlay 的 refId） | 打开弹窗 |
| `open-drawer` | `pageId`、`drawerBlockId` | 打开抽屉 |
| `show-tooltip` | `pageId`、`tooltipBlockId` | 显示悬浮说明 |
| `download-excel` | `pageId`、`fileName`、`templateAssetPath?` | 下载 CSV |
| `show-toast` | `message` | 显示点击提示 |

## 7. 绑定与过滤规则（零幻觉要点）

1. **绑定靠 source 节点的 refId**：规则的 `sourceNodeId` 指向的节点，其 `refId` 等于某个按钮 / Tab / 积木 id，规则才绑定到该 UI。
2. **顶栏按钮**：`app-shell.header.actions[].id` 或 `actionId` 命中源节点 `refId` 即可绑定；该 site 节点应挂在 `app` 层（页面上下文之外），否则会被当作页面积木校验并产生 `SITE_REF_BLOCK_MISSING` warning。
3. **表格操作列**：源节点 `refId` = 表格积木 id；`payload.note` 中「」包裹的文案与按钮文案匹配。没有「」时绑定该表格全部操作按钮。
4. **Tab 过滤**：
   - Tab 标签含「全部 / 所有」→ 不过滤；
   - 否则取 Tab id 最后一个 `-` 后的后缀，等于某 `statusMap[].value` 才生效（如 `tab-pending` → `pending`）；
   - 后缀不匹配时再用标签包含匹配；
   - 行状态取第一个 `status` 列的单元格值。
5. **占位覆盖层**：`open-modal` / `open-drawer` 目标积木不在同页 blocks 时，编译器生成占位覆盖层并告警，不中断构建。
6. **同页要求**：覆盖层 key 为 `<pageId>::<blockId>`，`payload.pageId` 必须与积木所属页面一致。

## 8. 校验码速查

| 前缀 / 编码 | 含义 |
|---|---|
| `PAGES_EMPTY`、`PAGE_FILE_MISSING`、`PAGE_INVALID`、`PAGE_DUPLICATE_ID`、`PAGE_ID_MISMATCH` | 页面缺失 / 非法 / 重复 / 与 project 登记不一致 |
| `PAGE_VARIANTS_EMPTY`、`PAGE_VARIANT_INVALID`、`PAGE_VARIANT_DUPLICATE`、`PAGE_ACTIVE_VARIANT_*` | 变体缺失 / 非法 / activeVariantId 无效 |
| `SHELL_INVALID`、`SHELL_VIEWPORT_*`、`SHELL_HEADER_*`、`SHELL_NAV_*`、`SHELL_SLOT_INVALID`、`SHELL_OVERRIDE_INVALID` | 壳层字段非法 |
| `NAV_PAGE_MISSING`、`OVERRIDE_PAGE_MISSING`、`OVERRIDE_NAV_MISSING` | 侧边栏 / 页面覆盖引用了不存在的页面或导航 |
| `BLOCK_INVALID`、`BLOCK_ID_DUPLICATE`、`BLOCK_TYPE_UNKNOWN`、`BLOCK_PROPS_INVALID`、`BLOCK_LAYOUT_INVALID` | 积木非法 / id 重复 / 类型未知 / props 或 layout 非法 |
| `BLOCK_CHILDREN_UNEXPECTED` | 非 GridContainer 带了 children（warning，不渲染） |
| `SITE_TREE_INVALID`、`SITE_NODE_INVALID`、`SITE_NODE_KIND_INVALID`、`SITE_NODE_ID_DUPLICATE` | 组织树结构非法 |
| `SITE_REF_PAGE_MISSING`、`SITE_REF_NAV_MISSING`、`SITE_REF_BLOCK_MISSING`、`SITE_REF_CONTEXT_MISSING` | 节点 refId 指向的对象不存在或上下文不明 |
| `RULE_INVALID`、`RULE_SOURCE_MISSING`、`RULE_TARGET_MISSING`、`RULE_TARGET_KIND` | 规则字段缺失 / 源或目标节点不存在 / 目标类型不符 |
| `RULE_ACTION_INVALID`、`RULE_TRIGGER_INVALID`、`RULE_PAGE_MISSING`、`RULE_TAB_MISSING` | 动作 / 触发器 / 页面 / Tab 非法 |
| `RULE_OVERLAY_UNRESOLVED`、`RULE_TOOLTIP_UNRESOLVED`、`RULE_EXCEL_FILE_NAME` | 覆盖层 / 悬浮窗目标缺失或 Excel 文件名缺失（多为 warning） |
| `OVERLAY_BLOCK_MISSING`、`TOOLTIP_BLOCK_MISSING`、`SITE_REF_BLOCK_MISSING` | 覆盖层 / 悬浮窗目标积木不在页面中（warning，可生成占位） |
| `EXCEL_ASSET_MISSING`、`ASSET_OUTSIDE_WORKSPACE` | Excel 模板不存在 / 资源越出工作区 |
| `PROJECT_MISSING`、`SHELL_MISSING`、`SITE_TREE_MISSING` | 可选文件缺失（warning，走回退逻辑） |

`--strict` 会把所有 warning 视为 error。

## 9. 最小完整示例

一个页面、一个表格、一个抽屉、一个顶栏导出，可零 warning 编译：

`project.json`

```json
{
  "name": "订单原型",
  "pages": [{ "id": "orders", "title": "订单列表", "path": "pages/orders.json" }],
  "menu": [],
  "updatedAt": "2026-12-02T09:00:00.000Z"
}
```

`app-shell.json`

```json
{
  "viewport": { "preset": "1440x900", "width": 1440, "height": 900 },
  "header": {
    "visible": true, "height": 56, "title": "订单原型",
    "actions": [{ "id": "hd-export", "label": "导出订单", "actionId": "act-export" }],
    "allowPageOverride": true
  },
  "sidebar": {
    "visible": true, "width": 232, "collapsedWidth": 64,
    "collapsed": false, "collapsible": true,
    "items": [{ "id": "nav-orders", "label": "订单列表", "pageId": "orders" }]
  },
  "contentSlot": { "mode": "fill", "padding": 24 },
  "pageOverrides": { "orders": { "headerTitle": "订单列表", "activeNavId": "nav-orders" } }
}
```

`pages/orders.json`

```json
{
  "id": "orders",
  "title": "订单列表",
  "breadcrumb": ["订单管理", "订单列表"],
  "activeVariantId": "v-main",
  "updatedAt": "2026-12-02T09:00:00.000Z",
  "variants": [{
    "id": "v-main",
    "name": "默认方案",
    "blocks": [
      { "id": "orders-header", "type": "PageHeader",
        "props": { "breadcrumb": ["订单管理", "订单列表"], "title": "订单列表",
          "actions": [{ "id": "act-export", "label": "导出订单" }] } },
      { "id": "orders-table", "type": "DataTable",
        "props": {
          "showPagination": true, "pageSize": 10,
          "columns": [
            { "id": "c-no", "key": "no", "title": "订单号", "type": "text", "width": 160 },
            { "id": "c-amount", "key": "amount", "title": "金额（元）", "type": "number", "width": 140 },
            { "id": "c-status", "key": "status", "title": "状态", "type": "status", "width": 110,
              "statusMap": [
                { "value": "pending", "label": "待支付", "tone": "warning" },
                { "value": "paid", "label": "已支付", "tone": "success" }
              ] },
            { "id": "c-action", "key": "actions", "title": "操作", "type": "action", "width": 100, "actions": ["查看详情"] }
          ],
          "rows": [
            { "id": "r-1", "cells": { "no": "SO-2026-001", "amount": 1280, "status": "pending" } },
            { "id": "r-2", "cells": { "no": "SO-2026-002", "amount": 980, "status": "paid" } }
          ]
        } },
      { "id": "orders-drawer", "type": "modal-drawer",
        "props": { "mode": "drawer", "triggerLabel": "查看详情", "title": "订单详情", "width": 480,
          "content": "订单 SO-2026-001" } }
    ]
  }]
}
```

`site-tree.json`

```json
{
  "nodes": [
    { "id": "site-app", "kind": "app", "label": "订单原型", "children": [
      { "id": "site-act-export", "kind": "block", "label": "导出订单", "refId": "act-export" },
      { "id": "site-nav-orders", "kind": "nav", "label": "订单列表", "refId": "nav-orders", "children": [
        { "id": "site-page-orders", "kind": "page", "label": "订单列表", "refId": "orders", "children": [
          { "id": "site-block-table", "kind": "block", "label": "订单表格", "refId": "orders-table" },
          { "id": "site-overlay-drawer", "kind": "overlay", "label": "订单详情抽屉", "refId": "orders-drawer" }
        ] }
      ] }
    ] }
  ],
  "interactions": [
    { "id": "rule-open-detail", "sourceNodeId": "site-block-table", "trigger": "click",
      "action": "open-drawer", "targetNodeId": "site-overlay-drawer",
      "payload": { "pageId": "orders", "drawerBlockId": "orders-drawer", "note": "点击「查看详情」打开抽屉" } },
    { "id": "rule-export", "sourceNodeId": "site-act-export", "trigger": "click",
      "action": "download-excel", "targetNodeId": "site-block-table",
      "payload": { "pageId": "orders", "fileName": "订单-2026-12.xlsx" } }
  ]
}
```

编译：

```bash
node scripts/validate-project.mjs <workspace>
node scripts/build-prototype-html.mjs <workspace> -o <workspace>/dist/prototype.html
```

无 `templateAssetPath` 时，`download-excel` 自动用页面主表格生成 CSV；示例仓库 `examples/demo-workspace/` 覆盖了全部 12 类积木与 6 种交互，可直接复制改写。
