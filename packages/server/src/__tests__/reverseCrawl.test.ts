import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { analyzeHtml } from '../reverse/dom.js';
import { crawlHtml } from '../reverse/crawl.js';
import { analyzeSource } from '../reverse/source.js';

let root: string;
beforeEach(async () => { root = await mkdtemp(path.join(os.tmpdir(), 'fk-r21-source-')); });
afterEach(async () => { await rm(root, { recursive: true, force: true }); });

async function file(name: string, content: string) {
  const absolute = path.join(root, name);
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, content, 'utf8');
  return absolute;
}

it('recognizes the HTML fixture modules and retains tab, table and drawer details', () => {
  const capture = analyzeHtml(`
    <header data-brand>CRM</header><nav><ul><li>销售<ul><li><a href="/orders">订单</a></li></ul></li></ul></nav>
    <main><h1>订单</h1><div data-kpi><dt>订单数</dt></div>
    <div role="tablist"><button role="tab" aria-selected="true">全部</button></div>
    <form role="search"><label>客户 <input></label></form>
    <div data-grid><section aria-label="摘要"><p>正文</p></section>
    <table><thead><tr><th>客户</th><th>状态</th></tr></thead></table></div>
    <button aria-controls="edit">编辑</button><dialog id="edit" data-drawer aria-label="编辑订单">
      <form><label>负责人<select name="owner"></select></label></form></dialog>
    <span title="筛选说明">帮助</span><a href="/export.xlsx" download>Excel</a></main>`, '/');
  expect(new Set(capture.modules.map((block) => block.type))).toEqual(new Set([
    'PageHeader', 'KpiGroup', 'StatusTabs', 'FilterBar', 'GridContainer', 'FreeHtmlBlock',
    'DataTable', 'modal-drawer', 'FormSection', 'dropdown-select', 'tooltip-field', 'excel-action',
  ]));
  expect(capture.navigation[0]).toMatchObject({ label: '销售', children: [{ href: '/orders' }] });
  expect(capture.modules).toContainEqual(expect.objectContaining({ type: 'DataTable', summary: '客户、状态' }));
  expect(capture.controls).toContainEqual(expect.objectContaining({ label: '编辑', intent: 'update', target: 'edit', probe: true }));
  expect(capture.activeTab).toBe('全部');
});

it('follows local HTML links, records declared edges, and stops cycles', async () => {
  const entry = await file('index.html', `
    <title>CRM</title><nav><a href="/orders.html">订单</a></nav><main><h1>首页</h1>
    <button data-target="#create">新建</button><dialog id="create" aria-label="新建订单"></dialog></main>`);
  await file('orders.html', '<main><h1>订单</h1><a href="index.html">返回首页</a><a href="../outside.html">外部</a></main>');
  const result = await crawlHtml(entry);
  expect(result.pages.map((page) => page.route)).toEqual(['/index.html', '/orders.html']);
  expect(result.siteTree.interactions.map((edge) => edge.action)).toEqual(expect.arrayContaining(['navigate-page', 'open-modal']));
  expect(result.pages[0].variants.map((variant) => variant.name)).toContain('新建');
  expect(result.siteTree.interactions.every((edge) => edge.evidence === 'declared')).toBe(true);
});

it('preserves structural fragments without executable markup or form values', () => {
  const capture = analyzeHtml(`<main><section><h2>编辑</h2>
    <form action="/save" onsubmit="run()"><label>名称<input value="private" /></label>
      <input type="hidden" value="session" /><textarea>draft</textarea></form>
    <a href="/details?session=private">查看</a><script>run()</script></section></main>`, '/');
  const fragment = capture.modules[0].html;
  expect(fragment).toContain('<label>名称<input></label>');
  expect(fragment).not.toMatch(/private|session|draft|<script|onsubmit|action=/);
});

it('reads nested React JSX routes, imported components and useState modal triggers', async () => {
  await file('src/router.tsx', `
    import Order from './Order';
    export const menu = [{ label: '订单管理', children: [{ label: '订单', path: '/ops/orders' }] }];
    export default <Routes><Route path="/ops" element={<main><h1>运营</h1></main>}>
       <Route path="orders" element={<Order />}>
         <Route path=":id" element={<main><h1>订单详情</h1></main>} />
       </Route></Route></Routes>;`);
  await file('src/Order.tsx', `
    export default function Order() {
      const [editOpen, setEditOpen] = useState(false);
      return <main><h1>订单</h1><table><thead><tr><th>编号</th></tr></thead></table>
        <button onClick={() => setEditOpen(true)}>编辑</button><a href="/ops/orders/123">详情</a>
        <Drawer open={editOpen} title="编辑订单" /></main>;
    }`);
  const result = await analyzeSource(root);
  const parent = result.pages.find((page) => page.route === '/ops')!;
  const child = result.pages.find((page) => page.route === '/ops/orders')!;
  expect(child).toMatchObject({ sourceFile: 'src/Order.tsx', breadcrumb: [parent.title] });
  expect(child.blocks).toContainEqual(expect.objectContaining({ type: 'DataTable', summary: '编号' }));
  expect(result.shell.navigation[0].children?.[0].pageId).toBe(child.id);
  expect(result.siteTree.interactions).toContainEqual(expect.objectContaining({ action: 'open-drawer', evidence: 'declared' }));
  expect(result.siteTree.interactions).toContainEqual(expect.objectContaining({
    action: 'navigate-page', targetNodeId: result.pages.find((page) => page.route === '/ops/orders/:id')?.id,
    payload: expect.objectContaining({ note: '详情' }),
  }));
});

it('reads Vue router children, lazy SFCs, and component markup', async () => {
  await file('src/router/index.ts', `
    export const routes = [{ path: '/admin', component: () => import('../Admin.vue'), children: [
      { path: 'users/:id', meta: { title: '用户详情' }, component: () => import('../User.vue') }
    ] }];`);
  await file('src/Admin.vue', '<template><header>控制台</header><main><h1>后台</h1></main></template>');
  await file('src/User.vue', `<template><main><h1>用户详情</h1>
    <el-button @click="show = true">编辑</el-button><el-dialog v-model="show" title="用户编辑">
      <el-form><label>用户名</label></el-form></el-dialog>
    </main></template>`);
  const result = await analyzeSource(root);
  expect(result.pages[1]).toMatchObject({ route: '/admin/users/:id', title: '用户详情', sourceFile: 'src/User.vue' });
  expect(result.pages[1].blocks).toContainEqual(expect.objectContaining({ type: 'FormSection', summary: '用户名' }));
  expect(result.shell.header?.title).toBe('控制台');
  expect(result.siteTree.interactions).toContainEqual(expect.objectContaining({ action: 'open-modal' }));
});
