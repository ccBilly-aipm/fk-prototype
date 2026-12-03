import { API_ROUTES, createDefaultAppShell, createPageDocument } from '@fk/shared';
import type { ReverseImportDocument, ReverseImportRequest, SiteTreeSchema } from '@fk/shared';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../index.js';
import { readReverseHtml } from '../reverseHtml.js';
import { WorkspaceStorage } from '../storage.js';

const page = createPageDocument({ id: 'overview', title: '旧版概览' });
const document: ReverseImportDocument = {
  version: 1,
  appShell: {
    header: { title: '运营工作台' },
    sidebar: { items: [
      { id: 'menu-overview', label: '概览', pageId: 'overview' },
      { id: 'menu-detail', label: '明细', pageId: 'detail' },
    ] },
    pageOverrides: { overview: { activeNavId: 'menu-overview' } },
  },
  pages: [
    { id: 'overview', title: '新版概览', blocks: [
      { id: 'overview-title', type: 'PageHeader', props: { title: '新版概览', actions: [
        { id: 'open-detail', label: '查看明细', binding: { action: 'navigate-page', payload: { pageId: 'detail' } } },
      ] } },
      { id: 'custom', type: 'unknown', html: '<p>自定义模块</p>' },
    ] },
    { id: 'detail', title: '明细', blocks: [{ id: 'table', type: 'DataTable' }] },
  ],
  siteTree: { nodes: [
    { id: 'node-overview', kind: 'page', refId: 'overview', label: '概览' },
    { id: 'node-detail', kind: 'page', refId: 'detail', label: '明细' },
  ], interactions: [
    { id: 'go-detail', action: 'navigate-page', trigger: 'click', sourceNodeId: 'node-overview',
      targetNodeId: 'node-detail', payload: { pageId: 'detail' } },
  ] },
};

let directory: string;
let storage: WorkspaceStorage;
let agent: ReturnType<typeof request>;
const broadcast = vi.fn();
const body: ReverseImportRequest = { source: { text: JSON.stringify(document) }, mode: 'append' };
const preview = (input: ReverseImportRequest) => agent.post(API_ROUTES.reverseImportPreview).send(input).expect(200);
const commit = (input: ReverseImportRequest, revision: string, deriveVariant = false) =>
  agent.post(API_ROUTES.commitReverseImport).send({ ...input, revision, deriveVariant });

beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), 'fk-r22-'));
  storage = new WorkspaceStorage(directory);
  await storage.ensureDirs();
  await storage.writeJson(['project.json'], { name: '测试', pages: [
    { id: page.id, path: 'pages/overview.json', title: page.title },
  ], menu: [], updatedAt: page.updatedAt });
  await storage.writeJson(['pages', 'overview.json'], page);
  broadcast.mockClear();
  agent = request(createApp(storage, broadcast, { webDistDir: false }));
});

afterEach(async () => { await rm(directory, { recursive: true, force: true }); });

describe('reverse import API', () => {
  it('previews without writes, partially appends and remaps shell and graph', async () => {
    const input = { ...body, selected: [0] };
    const { body: plan } = await preview(input);
    expect(plan.pages[0]).toMatchObject({ pageId: 'overview-2', action: 'create', blocks: [
      { type: 'PageHeader', fallback: false }, { type: 'FreeHtmlBlock', fallback: true },
    ] });
    expect(plan.shell.menus).toEqual([{ label: '概览', pageId: 'overview-2' }]);
    expect(plan.skippedInteractions).toBe(1);
    expect(plan).toMatchObject({ skippedUnselectedMenuItems: 1, skippedUnselectedBindings: 1 });
    expect(await storage.exists('pages', 'overview-2.json')).toBe(false);
    const result = await commit(input, plan.revision, true).expect(201);
    expect(result.body.pages[0]).toMatchObject({ pageId: 'overview-2', derivedVariantId: 'v-b', original: { name: '原版基线' } });
    expect(await storage.readJson(['pages', 'overview.json'])).toEqual(page);
    expect(await storage.exists('pages', 'detail.json')).toBe(false);
    const added = await agent.get(API_ROUTES.page('overview-2')).expect(200);
    expect(added.body.variants.map((item: { name: string }) => item.name)).toEqual(['原版', '改版方案 B']);
    expect(added.body.variants[0].blocks).toEqual(added.body.variants[1].blocks);
    expect(added.body.variants[0].blocks[0].props.actions[0].binding).toBeUndefined();
    const shell = await agent.get(API_ROUTES.appShell).expect(200);
    expect(shell.body).toMatchObject({ header: { title: '运营工作台' }, sidebar: { items: [{ pageId: 'overview-2' }] },
      pageOverrides: { 'overview-2': { activeNavId: 'menu-overview' } } });
    const tree = await agent.get(API_ROUTES.siteTree).expect(200);
    expect(tree.body.interactions).toMatchObject([{ payload: { pageId: 'overview-2' } }]);
    expect(broadcast).toHaveBeenCalledWith(expect.objectContaining({ type: 'page:changed', pageId: 'overview-2' }));
  });

  it('snapshots the pre-overwrite page and imported original and restores both', async () => {
    const input = { ...body, mode: 'overwrite' as const };
    const { body: plan } = await preview(input);
    expect(plan.pages.map((item: { action: string }) => item.action)).toEqual(['overwrite', 'create']);
    const result = await commit(input, plan.revision).expect(201);
    const { original, beforeOverwrite } = result.body.pages[0];
    const snapshots = await agent.get(API_ROUTES.snapshots('overview')).expect(200);
    expect(snapshots.body).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: '覆盖前基线' }), expect.objectContaining({ name: '原版基线' }),
    ]));
    const restored = await agent.post(API_ROUTES.snapshotRestore('overview', beforeOverwrite.id)).expect(200);
    expect(restored.body).toEqual({ ...page, updatedAt: restored.body.updatedAt });
    const imported = await agent.post(API_ROUTES.snapshotRestore('overview', original.id)).expect(200);
    expect(imported.body.title).toBe('新版概览');
    expect(await storage.exists('pages', 'detail.json')).toBe(true);
  });

  it('backs up both changed configs byte for byte and counts removed tree nodes and rules', async () => {
    const tree: SiteTreeSchema = {
      nodes: [{ id: 'old-page', kind: 'page', refId: 'overview', label: page.title, children: [
        { id: 'old-block', kind: 'block', refId: 'removed', label: '旧区块', children: [
          { id: 'old-tab', kind: 'tab', refId: 'old-tab', label: '旧页签' },
        ] },
        { id: 'kept-title', kind: 'block', refId: 'overview-title', label: '保留区块' },
      ] }],
      interactions: [
        { id: 'removed-rule', sourceNodeId: 'old-tab', trigger: 'click', action: 'show-toast' },
        { id: 'kept-rule', sourceNodeId: 'kept-title', trigger: 'click', action: 'show-toast' },
      ],
    };
    const originals = {
      'app-shell.json': Buffer.from(`${JSON.stringify(createDefaultAppShell())}\r\n`),
      'site-tree.json': Buffer.from(` ${JSON.stringify(tree, null, '\t')}\r\n`),
    };
    for (const [name, data] of Object.entries(originals)) await storage.writeBinary([name], data);
    await storage.writeText(['reverse-imports', 'draft.json'], JSON.stringify(document));
    const input = { source: { file: 'draft.json' }, mode: 'overwrite' as const };
    const { body: plan } = await preview(input);
    expect(plan).toMatchObject({ removedTreeNodes: 2, removedInteractionRules: 1 });
    expect(await storage.exists('.fk-backups')).toBe(false);
    const { body: result } = await commit(input, plan.revision).expect(201);
    const backupPaths: string[] = result.configBackups;
    expect(backupPaths).toHaveLength(2);
    expect(backupPaths.map((file) => file.split('/').at(-1)).sort()).toEqual(Object.keys(originals));
    for (const backup of backupPaths) {
      const segments = backup.split('/');
      expect(backup).toMatch(new RegExp(`^\\.fk-backups/reverse-import/\\d{8}-\\d{6}-${plan.revision.slice(0, 8)}/`));
      expect(await storage.readBinary(segments)).toEqual(originals[segments[3] as keyof typeof originals]);
    }
    expect((await agent.get(API_ROUTES.appShell).expect(200)).body.header.title).toBe('运营工作台');
    const updatedTree = (await agent.get(API_ROUTES.siteTree).expect(200)).body;
    expect(updatedTree.interactions.map((rule: { id: string }) => rule.id)).toContain('kept-rule');
    expect(JSON.stringify(updatedTree)).not.toMatch(/old-block|old-tab|removed-rule/);
    expect((await agent.get(API_ROUTES.snapshots('overview')).expect(200)).body).toHaveLength(2);
    expect((await agent.get(API_ROUTES.reverseImportSources).expect(200)).body).toEqual(['draft.json']);
  });

  it('leaves both unchanged configs untouched and creates no backup directory', async () => {
    const tree = { interactions: [], nodes: [{ id: 'site-overview', kind: 'page', label: page.title, refId: 'overview' }] };
    const treeBytes = Buffer.from(`${JSON.stringify(tree)}\r\n`);
    const shellBytes = Buffer.from(`${JSON.stringify(createDefaultAppShell())}\r\n`);
    await storage.writeBinary(['site-tree.json'], treeBytes);
    await storage.writeBinary(['app-shell.json'], shellBytes);
    const input = { mode: 'overwrite' as const, source: { text: JSON.stringify({
      pages: [{ id: page.id, title: page.title, blocks: [] }],
    }) } };
    const { body: plan } = await preview(input);
    expect(plan).toMatchObject({ removedTreeNodes: 0, removedInteractionRules: 0 });
    expect((await commit(input, plan.revision).expect(201)).body.configBackups).toEqual([]);
    expect(await storage.readBinary(['site-tree.json'])).toEqual(treeBytes);
    expect(await storage.readBinary(['app-shell.json'])).toEqual(shellBytes);
    expect(await storage.exists('.fk-backups')).toBe(false);
  });

  it('aborts before writing any workspace files when config backup fails', async () => {
    await storage.writeJson(['app-shell.json'], createDefaultAppShell());
    await storage.writeText(['.fk-backups'], 'expected a directory');
    const { body: plan } = await preview(body);
    const write = vi.spyOn(storage, 'writeJson');
    try {
      const response = await commit(body, plan.revision).expect(500);
      expect(response.body.message).toContain('无法备份');
      expect(write).not.toHaveBeenCalled();
      expect(broadcast).not.toHaveBeenCalled();
    } finally {
      write.mockRestore();
    }
  });

  it('rejects stale and concurrent confirmations', async () => {
    const input = { ...body, mode: 'overwrite' as const };
    const { body: plan } = await preview(input);
    await agent.put(API_ROUTES.page(page.id)).send({ ...page, title: '更新后的正式稿' }).expect(200);
    await commit(input, plan.revision).expect(409);
    const { body: fresh } = await preview(input);
    const attempts = await Promise.all([commit(input, fresh.revision), commit(input, fresh.revision)]);
    expect(attempts.map((attempt) => attempt.status).sort()).toEqual([201, 409]);
  });

  it('reverts partial writes and can retry the same preview', async () => {
    const input = { ...body, mode: 'overwrite' as const };
    const originalShell = Buffer.from(`${JSON.stringify(createDefaultAppShell())}\r\n`);
    await storage.writeBinary(['app-shell.json'], originalShell);
    const { body: plan } = await preview(input);
    const write = storage.writeJson.bind(storage);
    const spy = vi.spyOn(storage, 'writeJson').mockImplementation(async (target, data) => {
      if (target[0] === 'site-tree.json') throw new Error('模拟落盘失败');
      await write(target, data);
    });
    await commit(input, plan.revision).expect(500);
    spy.mockRestore();
    expect(await storage.readJson(['pages', 'overview.json'])).toEqual(page);
    expect(await storage.exists('pages', 'detail.json')).toBe(false);
    expect(await storage.readBinary(['app-shell.json'])).toEqual(originalShell);
    expect((await agent.get(API_ROUTES.snapshots('overview'))).body).toEqual([]);
    expect(broadcast).not.toHaveBeenCalled();
    const parent = ['.fk-backups', 'reverse-import'];
    const [firstBackup] = await readdir(storage.resolveSafe(...parent));
    const target = [...parent, firstBackup!, 'app-shell.json'];
    expect(await storage.readBinary(target)).toEqual(originalShell);
    const { body: result } = await commit(input, plan.revision).expect(201);
    expect(result.configBackups).toHaveLength(1);
    expect(result.configBackups).not.toContain(target.join('/'));
    expect(await storage.readBinary(target)).toEqual(originalShell);
  });

  it('lists workspace files and imports plain HTML by semantic elements', async () => {
    const html = '<main><h1>原型</h1><table><tr><th>名称</th></tr><tr><td>明细</td></tr></table><widget>原样</widget></main>';
    await storage.writeText(['reverse-imports', 'prototype.html'], html);
    expect((await agent.get(API_ROUTES.reverseImportSources)).body).toEqual(['prototype.html']);
    const input = { source: { file: 'prototype.html' }, mode: 'append' as const };
    const { body: plan } = await preview(input);
    expect(plan.pages[0].blocks).toMatchObject([{ type: 'PageHeader' }, { type: 'DataTable' }, { fallback: true }]);
    await commit(input, plan.revision).expect(201);
    expect((await agent.get(API_ROUTES.page('prototype'))).body.variants[0].blocks[2].props.html).toBe('<widget>原样</widget>');
    await agent.post(API_ROUTES.reverseImportPreview).send({ ...input, source: { file: '../project.json' } }).expect(400);
  });

  it('retains full HTML when styles or complex table cells would be lost', () => {
    const styled = '<html><head><style>.hero{color:red}</style></head><body><h1>Demo</h1></body></html>';
    expect(readReverseHtml(styled).blocks).toEqual([{ type: 'free-html', html: styled }]);
    const complex = '<table><tr><th>x</th></tr><tr><td><button>编辑</button></td></tr></table>';
    expect(readReverseHtml(complex).blocks).toEqual([{ type: 'free-html', html: complex }]);
  });

  it('imports an R21 draft with captured HTML, hierarchy, and alternate states', async () => {
    const at = '2026-12-03T12:00:00.000Z';
    const html = '<article><strong>原版业务信息</strong></article>';
    const input = { mode: 'append' as const, source: { text: JSON.stringify({
      version: 1, id: 'r21', title: 'R21 草案', source: { mode: 'html', path: 'example.html' }, capturedAt: at,
      coverage: { visited: 1, notes: [] },
      shell: { header: null, navigation: [{ id: 'draft-nav', label: 'R21 页面', pageId: 'draft' }] },
      siteTree: { nodes: [{ id: 'draft-app', kind: 'app', label: '草案', children: [
        { id: 'draft', kind: 'page', label: 'R21 页面', refId: 'draft', children: [
          { id: 'capture', kind: 'block', label: '业务信息', refId: 'capture' },
        ] },
      ] }], interactions: [] },
      pages: [{
        id: 'draft', title: 'R21 页面', route: '/', breadcrumb: [], activeVariantId: 'default', updatedAt: at,
        blocks: [{ id: 'capture', type: 'FreeHtmlBlock', label: '业务信息', summary: '摘要', html, evidence: 'declared' }],
        variants: [
          { id: 'default', name: '默认', blockIds: ['capture'], evidence: 'declared' },
          { id: 'alternate', name: '隐藏', blockIds: [], evidence: 'observed' },
        ],
      }],
    }) } };
    const { body: plan } = await preview(input);
    expect(plan.pages[0].blocks).toEqual([expect.objectContaining({ id: 'capture', fallback: true })]);
    await commit(input, plan.revision, true).expect(201);
    const { body: doc } = await agent.get(API_ROUTES.page('draft')).expect(200);
    expect(doc.variants).toMatchObject([
      { id: 'default', blocks: [{ id: 'capture', props: { html } }] },
      { id: 'alternate', blocks: [{ id: 'capture', hidden: true }] },
      { id: 'v-b', blocks: [{ id: 'capture', hidden: false }] },
    ]);
  });
});
