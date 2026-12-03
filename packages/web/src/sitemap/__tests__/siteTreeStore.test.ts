import { API_ROUTES } from '@fk/shared';
import type { SiteTreeSchema } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SITE_TREE_SAVE_DELAY_MS,
  findSiteNode,
  flattenSiteNodes,
  flushSiteTree,
  useSiteTreeStore,
} from '../../store/siteTreeStore';

function sampleTree(): SiteTreeSchema {
  return {
    nodes: [
      {
        id: 'app',
        kind: 'app',
        label: '费用管理原型',
        children: [
          {
            id: 'nav-1',
            kind: 'nav',
            label: '费用管理',
            refId: 'nav-1',
            children: [
              {
                id: 'page-1',
                kind: 'page',
                label: '账号归属与分摊',
                refId: 'account-claim',
                children: [
                  { id: 'tab-1', kind: 'tab', label: '全部', refId: 'tab-all' },
                  { id: 'block-1', kind: 'block', label: '明细表格', refId: 'claim-table' },
                  { id: 'overlay-1', kind: 'overlay', label: '编辑抽屉', refId: 'claim-drawer' },
                ],
              },
            ],
          },
        ],
      },
    ],
    interactions: [
      {
        id: 'rule-nav',
        sourceNodeId: 'nav-1',
        trigger: 'click',
        action: 'navigate-page',
        targetNodeId: 'page-1',
        payload: { pageId: 'account-claim' },
      },
      {
        id: 'rule-drawer',
        sourceNodeId: 'block-1',
        trigger: 'click',
        action: 'open-drawer',
        targetNodeId: 'overlay-1',
        payload: { drawerBlockId: 'claim-drawer' },
      },
      {
        id: 'rule-self',
        sourceNodeId: 'tab-1',
        trigger: 'click',
        action: 'switch-tab',
        targetNodeId: 'tab-1',
        payload: { tabId: 'tab-all' },
      },
    ],
  };
}

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return { ok, status, statusText: '', json: async () => body } as unknown as Response;
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  useSiteTreeStore.setState({
    siteTree: sampleTree(),
    selectedNodeId: null,
    selectedRuleId: null,
    loading: false,
    loadError: null,
    saveStatus: 'idle',
  });
  fetchMock = vi.fn(async () => jsonResponse(sampleTree()));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(async () => {
  await flushSiteTree();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('siteTreeStore 加载与保存', () => {
  it('loadSiteTree 从 /api/workspace/site-tree 读取并写入 state', async () => {
    const remote = sampleTree();
    remote.nodes[0]!.label = '远端站点树';
    fetchMock.mockResolvedValueOnce(jsonResponse(remote));

    const ok = await useSiteTreeStore.getState().loadSiteTree();

    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(API_ROUTES.siteTree, {
      headers: { Accept: 'application/json' },
    });
    expect(useSiteTreeStore.getState().siteTree.nodes[0]!.label).toBe('远端站点树');
    expect(useSiteTreeStore.getState().loadError).toBeNull();
  });

  it('加载失败时保留旧树并记录 loadError', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: '站点树文件损坏' }, false, 500));

    const ok = await useSiteTreeStore.getState().loadSiteTree();

    const state = useSiteTreeStore.getState();
    expect(ok).toBe(false);
    expect(state.loadError).toBe('站点树文件损坏');
    expect(state.siteTree.nodes[0]!.id).toBe('app');
  });

  it('saveSiteTree 防抖后用 PUT 落盘最新树', async () => {
    const store = useSiteTreeStore.getState();
    store.updateNode('page-1', { label: '账号归属与分摊 v2' });
    store.updateNode('page-1', { refId: 'account-claim-v2' });

    expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(SITE_TREE_SAVE_DELAY_MS - 20);
    expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(40);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(API_ROUTES.siteTree);
    expect(init.method).toBe('PUT');
    const body = JSON.parse(String(init.body)) as SiteTreeSchema;
    const page = findSiteNode(body.nodes, 'page-1')!;
    expect(page.label).toBe('账号归属与分摊 v2');
    expect(page.refId).toBe('account-claim-v2');
    expect(useSiteTreeStore.getState().saveStatus).toBe('saved');
  });

  it('flushSiteTree 立即落盘；失败时标记 error 并保留脏数据', async () => {
    useSiteTreeStore.getState().updateNode('page-1', { label: '待保存' });
    expect(await flushSiteTree()).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce(jsonResponse({ error: '磁盘写入失败' }, false, 500));
    useSiteTreeStore.getState().updateNode('page-1', { label: '再改一次' });
    expect(await flushSiteTree()).toBe(false);
    expect(useSiteTreeStore.getState().saveStatus).toBe('error');
    expect(findSiteNode(useSiteTreeStore.getState().siteTree.nodes, 'page-1')!.label).toBe('再改一次');
  });
});

describe('siteTreeStore 节点增删改', () => {
  it('addNode 支持根节点与子节点，并自动选中新节点', () => {
    const store = useSiteTreeStore.getState();
    const tab = store.addNode({ parentId: 'page-1', kind: 'tab', label: ' 待确认分摊 ', refId: 'tab-pending' });
    expect(tab).not.toBeNull();
    expect(tab!.label).toBe('待确认分摊');
    expect(tab!.refId).toBe('tab-pending');
    expect(findSiteNode(useSiteTreeStore.getState().siteTree.nodes, tab!.id)?.label).toBe('待确认分摊');
    expect(useSiteTreeStore.getState().selectedNodeId).toBe(tab!.id);

    const secondApp = useSiteTreeStore.getState().addNode({ kind: 'app', label: '第二应用' });
    expect(secondApp).not.toBeNull();
    expect(useSiteTreeStore.getState().siteTree.nodes).toHaveLength(2);
    expect(useSiteTreeStore.getState().selectedNodeId).toBe(secondApp!.id);
  });

  it('addNode 父节点不存在时拒绝写入', () => {
    const before = useSiteTreeStore.getState().siteTree;
    const node = useSiteTreeStore.getState().addNode({ parentId: 'missing', kind: 'page', label: 'x' });
    expect(node).toBeNull();
    expect(useSiteTreeStore.getState().siteTree).toBe(before);
  });

  it('updateNode 支持改名、改类型与清空 refId', () => {
    useSiteTreeStore.getState().updateNode('block-1', {
      label: '账号明细表格',
      kind: 'overlay',
      refId: '',
    });
    const node = findSiteNode(useSiteTreeStore.getState().siteTree.nodes, 'block-1')!;
    expect(node.label).toBe('账号明细表格');
    expect(node.kind).toBe('overlay');
    expect(node.refId).toBeUndefined();
  });

  it('removeNode 级联删除子树，并清理引用该节点的交互规则', () => {
    useSiteTreeStore.getState().selectNode('page-1');
    useSiteTreeStore.getState().selectRule('rule-drawer');

    useSiteTreeStore.getState().removeNode('page-1');

    const state = useSiteTreeStore.getState();
    const nav = findSiteNode(state.siteTree.nodes, 'nav-1')!;
    expect(nav.children).toEqual([]);
    expect(flattenSiteNodes(state.siteTree.nodes).map((entry) => entry.node.id)).toEqual(['app', 'nav-1']);
    // rule-nav 目标是 page-1，rule-drawer / rule-self 的来源节点也在被删子树里
    expect(state.siteTree.interactions).toHaveLength(0);
    expect(state.selectedNodeId).toBeNull();
    expect(state.selectedRuleId).toBeNull();
  });

  it('删除无关节点不影响其他节点与规则', () => {
    useSiteTreeStore.getState().removeNode('block-1');
    const state = useSiteTreeStore.getState();
    expect(findSiteNode(state.siteTree.nodes, 'block-1')).toBeUndefined();
    expect(state.siteTree.interactions.map((rule) => rule.id)).toEqual(['rule-nav', 'rule-self']);
  });
});

describe('siteTreeStore 交互规则增删改', () => {
  it('addInteractionRule 校验来源与目标节点，并自动选中规则', () => {
    const store = useSiteTreeStore.getState();
    expect(
      store.addInteractionRule({ sourceNodeId: 'missing', trigger: 'click', action: 'open-modal' }),
    ).toBeNull();
    expect(
      store.addInteractionRule({
        sourceNodeId: 'block-1',
        trigger: 'click',
        action: 'open-modal',
        targetNodeId: 'missing',
      }),
    ).toBeNull();

    const rule = useSiteTreeStore.getState().addInteractionRule({
      sourceNodeId: 'block-1',
      trigger: 'click',
      action: 'open-modal',
      targetNodeId: 'overlay-1',
      payload: { modalBlockId: 'claim-modal', note: '点击行打开弹窗' },
    });
    expect(rule).not.toBeNull();
    expect(useSiteTreeStore.getState().siteTree.interactions).toHaveLength(4);
    expect(useSiteTreeStore.getState().selectedRuleId).toBe(rule!.id);
    expect(useSiteTreeStore.getState().siteTree.interactions.at(-1)!.payload).toEqual({
      modalBlockId: 'claim-modal',
      note: '点击行打开弹窗',
    });
  });

  it('updateInteractionRule 支持改动作、清空目标与替换 payload', () => {
    useSiteTreeStore.getState().updateInteractionRule('rule-drawer', {
      action: 'download-excel',
      targetNodeId: undefined,
      payload: { fileName: '分摊明细.xlsx' },
    });
    const rule = useSiteTreeStore.getState().siteTree.interactions.find((item) => item.id === 'rule-drawer')!;
    expect(rule.action).toBe('download-excel');
    expect('targetNodeId' in rule).toBe(false);
    expect(rule.payload).toEqual({ fileName: '分摊明细.xlsx' });
  });

  it('removeInteractionRule 删除规则并清空选中的规则', () => {
    useSiteTreeStore.getState().selectRule('rule-nav');
    useSiteTreeStore.getState().removeInteractionRule('rule-nav');
    const state = useSiteTreeStore.getState();
    expect(state.siteTree.interactions.map((rule) => rule.id)).toEqual(['rule-drawer', 'rule-self']);
    expect(state.selectedRuleId).toBeNull();
  });

  it('selectNode 会清空已选规则，避免面板显示错节点', () => {
    useSiteTreeStore.getState().selectRule('rule-nav');
    useSiteTreeStore.getState().selectNode('page-1');
    expect(useSiteTreeStore.getState().selectedRuleId).toBeNull();
    expect(useSiteTreeStore.getState().selectedNodeId).toBe('page-1');
  });
});
