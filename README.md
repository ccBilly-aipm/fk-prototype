# fk-prototype · 后台产品原型工作台

fk-prototype 是一个本地运行的开源 HTML 原型工具，面向做后台系统的产品经理、设计师和前端工程师。你可以用表格、筛选栏、表单和抽屉搭好一个能点击的原型，比较不同方案，再导出一个 HTML 文件发给同事评审。

[快速开始](#快速开始) · [交给自己的 AI](#交给自己的-ai) · [功能截图](#功能截图)

![调度看板编辑界面，左侧是页面和积木库，中间是调度表格，右侧是页面属性](docs/screenshots/canvas.webp)

## 谁会用，什么时候用

| 使用者 | 可以拿它做什么 |
| --- | --- |
| 产品经理 | 在需求评审前，把工单列表、状态筛选、详情抽屉和处理流程搭成原型，让评审者按真实操作顺序点一遍 |
| 交互或产品设计师 | 为同一页做多个版本并排比较，验证不同的筛选、分栏或导航设计，再选一个方案继续改 |
| 前端工程师 | 在重做已有后台时，从 React/Vue 路由、静态 HTML 或网页生成导入草案，带进工作台调整页面结构和交互 |

典型用法是先搭一个列表页，再补上跨页跳转和弹窗。用「预览」走一遍流程，确认交互后，把原型导出为单文件 HTML。收到文件的人可以直接用浏览器打开。

## 快速开始

先安装 Node.js，使用 22.22.2 或更高的 22.x，或 24.15 或更高的 24.x。使用下面的克隆命令时，还需要安装 Git。

在终端依次运行下面的命令。

```bash
git clone https://github.com/ccBilly-aipm/fk-prototype.git
cd fk-prototype
npm ci
npm run build
npm start
```

也可以从 GitHub [下载源码 ZIP](https://github.com/ccBilly-aipm/fk-prototype/archive/refs/heads/main.zip)，解压后在项目目录里运行后面三条 npm 命令。

看到启动地址后，保留终端运行，在浏览器打开 [http://127.0.0.1:4173/](http://127.0.0.1:4173/)。第一次打开会加载「流动图书馆 · 调度中心」，里面有调度看板、服务站点、图书补货和异常工单四个页面。

1. **试一遍交互。** 点右上角「预览」，选择「需改线」，再点表格里的「调整排班」。预览中的修改保存在沙箱中，可以撤回或重置。
2. **试着改页面。** 回到「画布」，双击页面标题改文案，在左侧拖一个表单或状态页签到画布，再到右侧属性面板改字段。
3. **从副本开始自己的项目。** 复制 [`workspace-demo/`](workspace-demo/) 到独立目录，启动时用 `WORKSPACE_DIR` 指向副本。以后备份或移交时，可以把整个工作区目录一起带走。

在 macOS 或 Linux 上，下面两条命令会复制示例并启动副本。先用 `Ctrl+C` 停止运行在同一端口的实例。

```bash
cp -R workspace-demo my-workspace
WORKSPACE_DIR=./my-workspace npm start
```

在 Windows PowerShell 里按下面的方式启动副本。

```powershell
Copy-Item -Recurse workspace-demo my-workspace
$env:WORKSPACE_DIR = ".\my-workspace"
npm start
```

打开示例中的「图书与补货」，可以看到柱状图、库存警告和操作按钮组。「方案探索」的调度首屏候选里有折线图。三类积木都可以在左侧搜索并添加，也可以由 Agent 直接写入页面 JSON。

## 交给自己的 AI

有终端和文件权限的编程 Agent 可以直接克隆项目、运行工作台，也可以按你的要求修改原型。页面和交互都保存在本地 JSON 和 HTML 文件里，Agent 改完文件后，已打开的工作台会实时刷新。

把下面一段发给你的编程 Agent，再把里面的业务需求换成自己的。

```text
请克隆 https://github.com/ccBilly-aipm/fk-prototype 并读 README。
先启动自带示例，然后把 workspace-demo 复制到独立工作区。
请读 skills/fk-prototype-html/SKILL.md，把调度看板改成设备巡检工单页。
加上待处理、处理中、已关闭三个状态，支持按设备筛选，并从表格行的操作按钮打开详情抽屉。
校验工作区，导出一个可离线打开的 HTML，并告诉我本地预览地址和导出文件路径。
```

- [Agent Skill](skills/fk-prototype-html/SKILL.md) 解释怎样修改页面结构、按钮绑定和工作区文件。
- [字段手册](skills/fk-prototype-html/schema-guide.md) 提供 JSON 字段和可直接参考的写法。
- 要查某个页面，从工作区的 `project.json` 找到对应的 `pages/*.json`。共享导航在 `app-shell.json`，页面关系和交互规则在 `site-tree.json`。

已经知道要做什么时，给 Agent 角色、任务和完成反馈，让它先搭一条能跑通的路径。要比较做法时，在「方案探索」创建空批次并复制指令，让 Agent 用同一组样例数据写出候选。画廊会随文件更新，选中的模块可跨方案合入页面。更多用法和积木盘点见 [产品原型工作流](docs/PROTOTYPING.md)。

## 功能截图

### 方案对比

一个页面可以保留多套方案。示例左边按车辆排班，右边按片区汇总运力。也可以在「方案探索」里从不同候选方案挑选模块，再拼回目标页面。

![两个调度看板方案并排显示，分别按车辆和片区组织数据](docs/screenshots/compare.webp)

### 可点击的成品预览

这里展示了按状态筛选后的列表和「调整排班」抽屉。可以在预览里试切页、筛选、提交表单和下载 CSV。

![成品预览里的需改线列表和编辑路线调度抽屉](docs/screenshots/preview.webp)

### 页面树与交互

查看按钮点下去会切到哪一页、打开哪个抽屉或下载什么文件。页面中常用的表格、筛选栏和抽屉也可以存到模板库，拿到其他页面继续用。

![页面组织树用连线展示导航跳转、打开抽屉和下载表格等交互](docs/screenshots/page-tree.webp)

## 导出并发给别人

在项目目录运行下面两条命令。要导出自己的原型，把 `workspace-demo` 换成工作区路径。

```bash
node skills/fk-prototype-html/scripts/validate-project.mjs workspace-demo
node skills/fk-prototype-html/scripts/build-prototype-html.mjs workspace-demo -o dist/prototype.html
```

把生成的 `dist/prototype.html` 发给评审者，他们可以直接双击打开。要继续编辑，使用本地工作台打开原工作区。

## 开发与许可

- `npm run dev` 启动开发工作台，页面地址为 [http://localhost:5173/](http://localhost:5173/)。后端使用 4173 端口。
- `npm run typecheck` 与 `npm test` 用于本地验证。首次验证前先运行 `npm run build`。
- `npm run reverse -- --help` 查看生成导入草案的用法。
- Windows 也可使用 `scripts/start.cmd` 和 `scripts/stop.cmd` 启停。单端口运行方式可用 `PORT` 修改端口。
- `packages/shared` 定义数据结构，`packages/server` 负责文件读写和实时同步，`packages/web` 提供画布和预览界面。

[变更记录](docs/CHANGELOG.md) · [MITNC-1.0 许可证](LICENSE)

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](https://github.com/the-shop/mitnc/blob/main/LICENSE)

**English** — An open-source, local-first prototyping tool for interactive admin dashboards and internal tools. Edit visually or with your own coding agent, compare page variants, and export a standalone offline HTML prototype.
