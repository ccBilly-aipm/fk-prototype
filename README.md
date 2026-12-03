# fk-prototype

fk-prototype 是一个本地运行的 HTML 原型画布工作台。可以用积木搭建后台页面，在浏览器里编辑、比较和预览，并把结果导出为单文件 HTML。页面、共享顶栏和侧栏、交互规则及模板都保存在本地文件中。外部编辑器或 Agent 改动这些文件后，打开的画布会实时刷新。

## 启动

需要 Node.js 22.22.2 或更高的 22.x 版本，或 Node.js 24.15 或更高的 24.x 版本。

```bash
npm ci
npm run build
npm start
```

在浏览器中访问 [本地工作台](http://127.0.0.1:4173/)。`PORT` 可以更改生产预览端口。服务默认只在本机监听。

开发时运行 `npm run dev`，打开 [开发工作台](http://localhost:5173/)。开发模式使用 5173 和 4173 两个端口。Windows 可双击 `scripts\start.cmd` 启动，双击 `scripts\stop.cmd` 停止。

## 体验内置示例

「流动图书馆 · 调度中心」使用虚构的路线、站点和库存数据，包含调度看板、服务站点、图书与补货、异常工单四个页面。

1. 在调度看板切换「逐车排班」和「片区运力」，也可打开「并排对比」。
2. 打开「预览」，点击「需改线」筛选线路。点击「调整排班」编辑已有记录，或用「新增排班」添加记录。预览中的修改先保存在沙箱里，可撤回或回到初始状态。
3. 从共享侧栏切换到服务站点、图书库存或异常工单，在调度看板下载示例 CSV。
4. 在「页面树」查看页面之间的交互规则，在「模板库」复用调度列表，在「方案探索」查看两套首屏布局。

## 管理原型文件

默认加载 `workspace-demo/`。要把项目数据独立保存，可复制示例或指定已有工作区，并设置 `WORKSPACE_DIR`。工作台支持使用相对路径或绝对路径。

```bash
WORKSPACE_DIR="./my-workspace" npm start
```

PowerShell 可先执行 `$env:WORKSPACE_DIR = ".\my-workspace"`，再运行 `npm start`。

- `project.json` 和 `pages/` 保存页面清单、布局和方案。
- `app-shell.json` 和 `site-tree.json` 保存共享导航与交互规则。
- `html-blocks/` 和 `assets/` 保存原型引用的 HTML 与文件。
- `templates/` 和 `explorations/` 保存模板和探索方案。

## 校验和导出

```bash
npm run typecheck
npm test
node skills/fk-prototype-html/scripts/validate-project.mjs workspace-demo
node skills/fk-prototype-html/scripts/build-prototype-html.mjs workspace-demo -o dist/prototype.html
```

直接打开导出的 `dist/prototype.html` 即可浏览原型。工作台编辑、方案拼装和预览沙箱在本地工作台中使用。仓库内的 [Agent Skill](skills/fk-prototype-html/SKILL.md) 包含约定、字段说明和示例。

`npm run reverse -- --help` 显示已有目录、静态 HTML 或网页的导入草案生成方式。

## 源码与许可

`packages/shared` 定义数据结构，`packages/server` 负责文件读写和实时同步，`packages/web` 提供画布与预览界面。变更记录见 [CHANGELOG](docs/CHANGELOG.md)。

使用 [MIT 许可证](LICENSE)。
