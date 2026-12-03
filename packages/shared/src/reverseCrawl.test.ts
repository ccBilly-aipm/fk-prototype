import { describe, expect, it } from 'vitest';
import { mapReverseCrawl, reverseCrawlResultSchema, summarizeReverseImport } from './reverseCrawl.js';

const date = '2026-12-03T12:00:00.000Z';
function draft() {
  return {
    version: 1, id: 'accounts-draft', title: '业务工作台',
    source: { mode: 'source', path: 'D:/source' }, capturedAt: date,
    shell: { header: { title: '应用', actions: [{ id: 'help', label: '帮助' }] },
      navigation: [{ id: 'nav', label: '后台', pageId: '', children: [{ id: 'menu', label: '账号', pageId: 'accounts' }] }] },
    siteTree: {
      nodes: [{ id: 'app', kind: 'app', label: '应用', children: [
        { id: 'nav', kind: 'nav', label: '后台', refId: 'nav', children: [{ id: 'menu', kind: 'nav', label: '账号', refId: 'menu' }] },
        { id: 'accounts', kind: 'page', label: '账号', refId: 'accounts', children: [
          { id: 'table', kind: 'block', label: '账号列表', refId: 'table' },
        ] },
      ] }],
      interactions: [{ id: 'edge', sourceNodeId: 'menu', targetNodeId: 'accounts', trigger: 'click',
        action: 'navigate-page', payload: { pageId: 'accounts' }, evidence: 'declared' }],
    },
    pages: [{ id: 'accounts', route: '/admin/accounts', title: '账号', breadcrumb: ['后台'],
      updatedAt: date, activeVariantId: 'base',
      blocks: [{ id: 'table', label: '账号列表', type: 'DataTable', summary: '名称、状态', evidence: 'declared' }],
      variants: [{ id: 'base', name: '默认状态', blockIds: ['table'], evidence: 'declared' }],
    }],
    coverage: { visited: 1, notes: ['静态声明'] },
  };
}

describe('R21 reverse crawl contract', () => {
  it('round-trips nested nodes, preserves import references and keeps evidence', () => {
    const snap = reverseCrawlResultSchema.parse(JSON.parse(JSON.stringify(draft())));
    const mapped = mapReverseCrawl(snap);
    expect(mapped.appShell.header).toMatchObject({ title: '应用', visible: true });
    expect(mapped.appShell.sidebar.items[0].children?.[0].pageId).toBe(mapped.pages[0].id);
    expect(mapped.siteTree.interactions).toEqual(snap.siteTree.interactions);
    expect(mapped.pages).toEqual(snap.pages);
    expect(summarizeReverseImport(snap)).toMatchObject({ id: 'accounts-draft', pageCount: 1 });
  });

  it('rejects foreign references and unsupported block types', () => {
    const snap = draft();
    snap.siteTree.interactions[0].targetNodeId = 'missing';
    snap.pages[0].variants[0].blockIds = ['absent'];
    expect(reverseCrawlResultSchema.safeParse(snap).success).toBe(false);
    const wrongType = draft();
    wrongType.pages[0].blocks[0].type = 'FancyTable';
    expect(reverseCrawlResultSchema.safeParse(wrongType).success).toBe(false);
  });

  it('rejects cyclic block parents and unsafe import IDs', () => {
    const snap = draft();
    const page = snap.pages[0];
    page.blocks = [{ ...page.blocks[0], ...{ parentId: 'table' } }];
    expect(reverseCrawlResultSchema.safeParse(snap).success).toBe(false);
    expect(reverseCrawlResultSchema.safeParse({ ...draft(), id: '../outside' }).success).toBe(false);
  });
});
