#!/usr/bin/env node
// fk-prototype-html · 自测脚本（零依赖）
// 覆盖：workspace-demo 实跑、示例工作区、HTML 结构完整性、交互绑定、Excel 数据、
// CLI 参数与退出码、失败工作区阻断、缺省壳层回退。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateProject } from './lib/project.mjs';
import { buildPrototypeHtml } from './lib/render.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const skillRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(skillRoot, '..', '..');
const demoWorkspace = path.join(repoRoot, 'workspace-demo');
const exampleWorkspace = path.join(skillRoot, 'examples', 'demo-workspace');
const validateCli = path.join(__dirname, 'validate-project.mjs');
const buildCli = path.join(__dirname, 'build-prototype-html.mjs');

const results = [];
function test(name, fn) {
  try {
    const detail = fn();
    results.push({ ok: true, name, detail: detail || '' });
  } catch (error) {
    results.push({ ok: false, name, detail: error && error.message ? error.message : String(error) });
  }
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function readData(html) {
  const match = html.match(/<script type="application\/json" id="fk-data">([\s\S]*?)<\/script>/);
  assert(match, '未找到 fk-data 数据块');
  return JSON.parse(match[1]);
}
function assertBalanced(html) {
  const divOpen = (html.match(/<div\b/g) || []).length;
  const divClose = (html.match(/<\/div>/g) || []).length;
  assert(divOpen === divClose, `div 标签不平衡：${divOpen}/${divClose}`);
  const scriptOpen = (html.match(/<script\b/g) || []).length;
  const scriptClose = (html.match(/<\/script>/g) || []).length;
  assert(scriptOpen === scriptClose, `script 标签不平衡：${scriptOpen}/${scriptClose}`);
}
function assertShell(html) {
  assert(html.startsWith('<!doctype html>'), '缺少 doctype');
  assert(html.trimEnd().endsWith('</html>'), '缺少 </html>');
  assert(html.includes('id="fk-app"'), '缺少 fk-app 根节点');
  assert(html.includes('.fk-app'), '缺少内联样式');
  const runtime = html.match(/<script data-fk-runtime>\n([\s\S]*?)\n<\/script>/);
  assert(runtime, '缺少运行时脚本');
  new Function(runtime[1]);
  assertBalanced(html);
  assert(!/>undefined</.test(html), '正文出现 undefined 占位');
  assert(!/\[object Object\]/.test(html), '正文出现 [object Object]');
}
function runCli(script, args) {
  return spawnSync(process.execPath, [script, ...args], { cwd: skillRoot, encoding: 'utf8' });
}
function writeWorkspace(dir, files) {
  Object.entries(files).forEach(([rel, content]) => {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`, 'utf8');
  });
}
const basePage = {
  id: 'broken',
  title: '坏页面',
  breadcrumb: ['测试'],
  activeVariantId: 'v1',
  variants: [
    {
      id: 'v1',
      name: '默认',
      blocks: [
        {
          id: 'b-header',
          type: 'PageHeader',
          props: { breadcrumb: ['测试'], title: '坏页面', actions: [] },
        },
      ],
    },
  ],
  updatedAt: '2026-12-02T09:00:00.000Z',
};

test('workspace-demo 校验通过（0 error）', () => {
  assert(fs.existsSync(demoWorkspace), `缺少工作区：${demoWorkspace}`);
  const result = validateProject(demoWorkspace);
  assert(result.ok, `存在 ${result.report.errors.length} 个 error：${result.report.errors.map((item) => item.code).join(',')}`);
  assert(result.stats.pageCount >= 2, '页面数量异常');
  return `${result.stats.pageCount} pages / ${result.stats.blockCount} blocks / ${result.stats.interactionCount} rules / ${result.report.warnings.length} warnings`;
});

test('workspace-demo 编译产物结构完整', () => {
  const result = validateProject(demoWorkspace);
  const built = buildPrototypeHtml(result, {});
  assertShell(built.html);
  const data = readData(built.html);
  assert(data.pages.length === built.stats.pageCount, 'fk-data.pages 数量与统计不一致');
  assert(data.pages.some((page) => page.id === data.defaultPageId), 'defaultPageId 未包含在 pages 中');
  data.pages.forEach((page) => {
    assert(built.html.includes(`data-page-id="${page.id}"`), `缺少页面容器：${page.id}`);
  });
  assert(data.interactions.length === built.stats.interactionCount, '交互规则未完整内联');
  const excelEntries = Object.values(data.excel);
  assert(excelEntries.length === built.stats.excelCount && excelEntries.length > 0, 'Excel 数据缺失');
  excelEntries.forEach((entry) => {
    assert(/\.csv$/.test(entry.fileName), `Excel 文件名未规范化：${entry.fileName}`);
    assert(typeof entry.content === 'string' && entry.content.length > 0, 'Excel 内容为空');
  });
  return `${built.stats.pageCount} pages / ${(built.html.length / 1024).toFixed(1)} KB / excel ${excelEntries.length}`;
});

test('示例工作区校验：0 error + 预期占位告警', () => {
  const result = validateProject(exampleWorkspace);
  assert(result.ok, `存在 error：${result.report.errors.map((item) => item.code).join(',')}`);
  assert(result.stats.interactionCount === 9, `交互数量异常：${result.stats.interactionCount}`);
  const codes = result.report.warnings.map((item) => item.code);
  assert(codes.includes('OVERLAY_BLOCK_MISSING'), '未检出占位覆盖层告警');
  return `16 blocks / 9 rules / warnings ${codes.join('+')}`;
});

test('示例工作区编译：真实与占位覆盖层并存', () => {
  const result = validateProject(exampleWorkspace);
  const built = buildPrototypeHtml(result, {});
  assertShell(built.html);
  assert(built.stats.overlayCount === 3, `覆盖层数量异常：${built.stats.overlayCount}`);
  assert(built.stats.realOverlayCount === 2, `真实覆盖层数量异常：${built.stats.realOverlayCount}`);
  assert(built.stats.syntheticOverlayCount === 1, `占位覆盖层数量异常：${built.stats.syntheticOverlayCount}`);
  assert(built.stats.excelCount === 2, `Excel 数据数量异常：${built.stats.excelCount}`);
  assert(built.html.includes('data-overlay-key="overview::ov-drawer"'), '缺少真实抽屉');
  assert(built.html.includes('data-overlay-key="overview::ov-modal"'), '缺少真实弹窗');
  assert(
    built.html.includes('data-overlay-key="approvals::ap-detail-missing" data-kind="drawer" data-synthetic="true"'),
    '缺少合成占位抽屉',
  );
  return `${built.stats.overlayCount} overlays (${built.stats.realOverlayCount} real + ${built.stats.syntheticOverlayCount} synthetic)`;
});

test('示例工作区交互绑定：Tab / 表格 / 下拉 / 悬浮 / Excel', () => {
  const result = validateProject(exampleWorkspace);
  const html = buildPrototypeHtml(result, {}).html;
  assert(html.includes('data-tab-id="tab-all" data-status-value=""'), '全部 Tab 未按状态清空过滤');
  assert(html.includes('data-tab-id="tab-pending" data-status-value="pending"'), '待审批 Tab 未映射 pending');
  assert(html.includes('data-tab-id="tab-approved" data-status-value="approved"'), '已通过 Tab 未映射 approved');
  assert(html.includes('data-status-value="pending"') && html.includes('<tr data-row-id="r-1001"'), '表格行状态缺失');
  assert(
    html.includes('data-action-label="查看详情" data-rule-ids="rule-table-detail" data-rule-trigger="click"'),
    '表格行操作未绑定 open-drawer 规则',
  );
  assert(html.includes('data-dd') && html.includes('data-rule-trigger="change"'), '下拉未渲染或未绑定 change 规则');
  assert(html.includes('data-tooltip-key="ov-tooltip"') && html.includes('data-trigger="hover"'), '悬浮窗字段未渲染');
  assert(html.includes('data-excel="overview::ov-excel"'), 'Excel 积木按钮未渲染');
  assert(html.includes('data-rule-ids="rule-export"'), '顶栏/页头导出按钮未绑定 Excel 规则');
  assert(html.includes('FY-2026-1003'), 'Excel 模板内容未内联');
  return 'tabs + table + dropdown + tooltip + excel wired';
});

test('最小示例：0 error / 0 warning / 可编译', () => {
  const minimalWorkspace = path.join(skillRoot, 'examples', 'minimal-workspace');
  const result = validateProject(minimalWorkspace);
  assert(result.ok, `存在 error：${result.report.errors.map((item) => item.code).join(',')}`);
  assert(result.report.warnings.length === 0, `存在 warning：${result.report.warnings.map((item) => item.code).join(',')}`);
  const built = buildPrototypeHtml(result, {});
  assertShell(built.html);
  const data = readData(built.html);
  const excelEntries = Object.entries(data.excel);
  assert(excelEntries.length === 1, `Excel 数据数量异常：${excelEntries.length}`);
  const [key, excel] = excelEntries[0];
  assert(key === 'rule-export', `Excel 数据键异常：${key}`);
  assert(excel.fileName === '订单-2026-12.csv', `文件名未规范化：${excel.fileName}`);
  assert(excel.content.includes('SO-2026-001'), 'Excel 回退内容未使用主表格');
  assert(built.html.includes('data-rule-ids="rule-open-detail"'), '抽屉规则未绑定表格操作列');
  assert(built.html.includes('data-rule-ids="rule-export"'), '导出规则未绑定按钮');
  return '0 warnings / 主表格 CSV 回退';
});

test('CLI validate：--json 输出可解析', () => {
  const run = runCli(validateCli, [demoWorkspace, '--json']);
  assert(run.status === 0, `退出码 ${run.status}：${run.stderr}`);
  const payload = JSON.parse(run.stdout);
  assert(payload.ok === true && payload.errors.length === 0, 'JSON 报告未通过');
  return `ok=${payload.ok} warnings=${payload.warnings.length}`;
});

test('CLI build：--json 生成可解析单文件', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fk-build-'));
  try {
    const out = path.join(tmp, 'out', 'prototype.html');
    const run = runCli(buildCli, [exampleWorkspace, '--out', out, '--json']);
    assert(run.status === 0, `退出码 ${run.status}：${run.stderr}`);
    const payload = JSON.parse(run.stdout);
    assert(payload.ok === true && payload.stats.pageCount === 2, '构建摘要异常');
    assert(fs.existsSync(out), '输出文件不存在');
    const html = fs.readFileSync(out, 'utf8');
    assert(html.startsWith('<!doctype html>'), '输出文件缺少 doctype');
    assert(html.includes('id="fk-data"'), '输出文件缺少 fk-data');
    return `${(payload.bytes / 1024).toFixed(1)} KB -> ${path.basename(out)}`;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('坏工作区：校验报错且 build 拒绝产出', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fk-bad-'));
  try {
    writeWorkspace(tmp, {
      'project.json': { name: '坏工作区', pages: [{ id: 'broken', title: '坏页面', path: 'pages/broken.json' }], menu: [] },
      'pages/broken.json': basePage,
      'app-shell.json': {
        viewport: { preset: '1440x900', width: 1440, height: 900 },
        header: { visible: true, height: 56, title: '坏工作区', actions: [], allowPageOverride: true },
        sidebar: {
          visible: true,
          width: 232,
          collapsedWidth: 64,
          collapsed: false,
          collapsible: true,
          items: [{ id: 'nav-x', label: '坏导航', pageId: 'missing-page' }],
        },
        contentSlot: { mode: 'fill', padding: 24 },
        pageOverrides: {},
      },
    });
    const result = validateProject(tmp);
    assert(!result.ok && result.report.errors.length > 0, '坏工作区未被拦截');
    const out = path.join(tmp, 'dist', 'prototype.html');
    const run = runCli(buildCli, [tmp, '--out', out]);
    assert(run.status === 1, `build 退出码应为 1，实际 ${run.status}`);
    assert(!fs.existsSync(out), '校验失败时不应产出 HTML');
    return `errors=${result.report.errors.length} build exit=${run.status}`;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('缺省壳层回退：无 app-shell / site-tree 仍可编译', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fk-fallback-'));
  try {
    writeWorkspace(tmp, {
      'project.json': { name: '最小工作区', pages: [{ id: 'broken', title: '坏页面', path: 'pages/broken.json' }], menu: [] },
      'pages/broken.json': basePage,
    });
    const result = validateProject(tmp);
    assert(result.ok, `回退场景不应报 error：${result.report.errors.map((item) => item.code).join(',')}`);
    const codes = result.report.warnings.map((item) => item.code);
    assert(codes.includes('SHELL_MISSING') && codes.includes('SITE_TREE_MISSING'), '缺少回退告警');
    const built = buildPrototypeHtml(result, {});
    assertShell(built.html);
    assert(built.html.includes('data-page-id="broken"'), '回退壳层未渲染页面');
    return `warnings=${codes.join('+')}`;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

const passed = results.filter((item) => item.ok).length;
process.stdout.write(`[fk-prototype] smoke: ${passed === results.length ? 'PASS' : 'FAIL'} ${passed}/${results.length}\n`);
results.forEach((item, index) => {
  process.stdout.write(`${String(index + 1).padStart(2, '0')}. ${item.ok ? 'ok  ' : 'FAIL'} ${item.name}${item.detail ? ` · ${item.detail}` : ''}\n`);
});
process.exitCode = passed === results.length ? 0 : 1;
