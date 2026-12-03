import { API_ROUTES } from '@fk/shared';
import type {
  BlockNode,
  CherryPickMergeResponse,
  ExplorationBatchSchema,
  ExplorationListItem,
  PageDocument,
  SnapshotMeta,
} from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  assembleCherryPickRequest,
  createPlaceholderVariants,
  moduleBadgeText,
  useExploreStore,
  variantLetter,
} from '../../store/exploreStore';
import type { ExplorePick } from '../../store/exploreStore';

function kpi(id: string, label: string): BlockNode {
  return {
    id,
    type: 'KpiGroup',
    props: { columns: 2, items: [{ id: `${id}-item`, label, value: '1' }] },
  } as BlockNode;
}

function makeBatch(overrides: Partial<ExplorationListItem> = {}): ExplorationListItem {
  const variants = [
    {
      variantId: 'v1',
      label: '方案 A · 紧凑数据流',
      summary: '信息密度最高',
      blocks: [kpi('v1-kpi', '总量'), kpi('v1-tabs', '页签')],
    },
    {
      variantId: 'v2',
      label: '方案 B · 卡片看板',
      blocks: [kpi('v2-kpi', '卡片')],
    },
    {
      variantId: 'v3',
      label: '方案 C · 任务驱动',
      blocks: [kpi('v3-kpi', '待办'), kpi('v3-table', '明细')],
    },
  ];
  return {
    id: 'exp-1',
    title: '首页数据概览区探索',
    prompt: '想在首页加一块数据概览区',
    targetPageId: 'account-claim',
    variants,
    variantCount: variants.length,
    blockCount: 5,
    createdAt: '2026-12-02T10:00:00.000Z',
    ...overrides,
  };
}

function makePick(variantId: string, blockId: string, order: number): ExplorePick {
  return {
    variantId,
    variantLabel: `方案 ${variantId.toUpperCase()}`,
    blockId,
    blockLabel: `模块 ${order + 1} · 指标卡`,
    order,
  };
}

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return { ok, status, statusText: '', json: async () => body } as unknown as Response;
}

function makePage(): PageDocument {
  return {
    id: 'account-claim',
    title: '账号归属与分摊',
    breadcrumb: [],
    activeVariantId: 'v-a',
    variants: [{ id: 'v-a', name: '方案 A', blocks: [] }],
    updatedAt: '2026-12-02T00:00:00.000Z',
  };
}

const snapshot: SnapshotMeta = {
  id: 'snap-1',
  pageId: 'account-claim',
  name: '合入前快照 · 首页数据概览区探索',
  note: '自动快照',
  createdAt: '2026-12-02T11:00:00.000Z',
};

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  useExploreStore.setState({
    batches: [],
    activeBatchId: null,
    picks: [],
    targetPageId: '',
    insertMode: 'append',
    targetContainerId: '',
    fetchStatus: 'idle',
    error: null,
    mergeStatus: 'idle',
    mergeError: null,
    lastMerge: null,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('探索标签工具', () => {
  it('按序号生成方案字母与模块徽章', () => {
    expect(variantLetter(0)).toBe('A');
    expect(variantLetter(2)).toBe('C');
    expect(variantLetter(25)).toBe('Z');
    expect(variantLetter(26)).toBe('A');
    expect(moduleBadgeText(0, 1)).toBe('方案 A · 模块 2');
    expect(moduleBadgeText(2, 0)).toBe('方案 C · 模块 1');
  });

  it('占位方案按期望数量生成独立可勾选的空 variant', () => {
    const variants = createPlaceholderVariants(4);
    expect(variants).toHaveLength(4);
    expect(variants.map((variant) => variant.variantId)).toEqual(['v1', 'v2', 'v3', 'v4']);
    expect(variants[0]!.label).toBe('方案 A · 待生成');
    expect(variants.every((variant) => variant.blocks.length === 0)).toBe(true);
  });
});

describe('exploreStore 批次管理', () => {
  it('fetchBatches 拉取列表并默认激活第一个批次', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([makeBatch()]));

    const ok = await useExploreStore.getState().fetchBatches();

    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      API_ROUTES.explorations,
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    );
    const state = useExploreStore.getState();
    expect(state.fetchStatus).toBe('ready');
    expect(state.batches).toHaveLength(1);
    expect(state.activeBatchId).toBe('exp-1');
    expect(state.targetPageId).toBe('account-claim');
  });

  it('fetchBatches 刷新时保留当前批次与已有勾选', async () => {
    useExploreStore.setState({
      batches: [makeBatch(), makeBatch({ id: 'exp-2', title: '第二批次', targetPageId: 'account-control' })],
      activeBatchId: 'exp-2',
      targetPageId: 'account-control',
      picks: [makePick('v1', 'v1-kpi', 0)],
    });
    fetchMock.mockResolvedValueOnce(
      jsonResponse([makeBatch(), makeBatch({ id: 'exp-2', title: '第二批次', targetPageId: 'account-control' })]),
    );

    await useExploreStore.getState().fetchBatches();

    const state = useExploreStore.getState();
    expect(state.activeBatchId).toBe('exp-2');
    expect(state.picks).toHaveLength(1);
    expect(state.targetPageId).toBe('account-control');
  });

  it('createBatch 组装占位 variants 并激活新批次', async () => {
    const batch: ExplorationBatchSchema = {
      id: 'exp-new',
      title: '新探索',
      prompt: '想法',
      targetPageId: 'account-claim',
      variants: createPlaceholderVariants(4),
      createdAt: '2026-12-02T12:00:00.000Z',
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(batch, true, 201));

    const result = await useExploreStore.getState().createBatch({
      id: 'exp-new',
      title: '新探索',
      prompt: '想法',
      targetPageId: 'account-claim',
      variantCount: 4,
    });

    expect(result).toEqual(batch);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(API_ROUTES.explorations);
    expect(init.method).toBe('POST');
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.id).toBe('exp-new');
    expect(body.variants).toHaveLength(4);
    const state = useExploreStore.getState();
    expect(state.activeBatchId).toBe('exp-new');
    expect(state.targetPageId).toBe('account-claim');
    expect(state.batches[0]!.variantCount).toBe(4);
  });

  it('deleteBatch 删除激活批次后回落到剩余第一个批次并清空勾选', async () => {
    useExploreStore.setState({
      batches: [
        makeBatch(),
        makeBatch({ id: 'exp-2', title: '第二批次', targetPageId: 'account-control' }),
      ],
      activeBatchId: 'exp-1',
      targetPageId: 'account-claim',
      picks: [makePick('v1', 'v1-kpi', 0)],
    });
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true, id: 'exp-1' }));

    const ok = await useExploreStore.getState().deleteBatch('exp-1');

    expect(ok).toBe(true);
    expect(fetchMock.mock.calls[0]![0]).toBe(API_ROUTES.exploration('exp-1'));
    const state = useExploreStore.getState();
    expect(state.batches.map((batch) => batch.id)).toEqual(['exp-2']);
    expect(state.activeBatchId).toBe('exp-2');
    expect(state.targetPageId).toBe('account-control');
    expect(state.picks).toEqual([]);
  });
});

describe('exploreStore 跨方案勾选与排序', () => {
  beforeEach(() => {
    useExploreStore.setState({
      batches: [makeBatch()],
      activeBatchId: 'exp-1',
      targetPageId: 'account-claim',
    });
  });

  it('togglePickBlock 支持跨方案勾选并记录标签与顺序', () => {
    const store = useExploreStore.getState();
    store.togglePickBlock('v1', 'v1-kpi');
    store.togglePickBlock('v3', 'v3-table');

    const picks = useExploreStore.getState().picks;
    expect(picks).toHaveLength(2);
    expect(picks[0]).toEqual({
      variantId: 'v1',
      variantLabel: '方案 A · 紧凑数据流',
      blockId: 'v1-kpi',
      blockLabel: '模块 1 · 指标卡',
      order: 0,
    });
    expect(picks[1]).toMatchObject({
      variantId: 'v3',
      blockLabel: '模块 2 · 指标卡',
      order: 1,
    });
  });

  it('再次勾选同一模块会移除并重排 order', () => {
    const store = useExploreStore.getState();
    store.togglePickBlock('v1', 'v1-kpi');
    store.togglePickBlock('v1', 'v1-tabs');
    store.togglePickBlock('v3', 'v3-kpi');
    store.togglePickBlock('v1', 'v1-kpi');

    const picks = useExploreStore.getState().picks;
    expect(picks.map((pick) => pick.blockId)).toEqual(['v1-tabs', 'v3-kpi']);
    expect(picks.map((pick) => pick.order)).toEqual([0, 1]);
  });

  it('未知方案或模块的勾选会被忽略', () => {
    const store = useExploreStore.getState();
    store.togglePickBlock('v9', 'v1-kpi');
    store.togglePickBlock('v1', 'missing');
    expect(useExploreStore.getState().picks).toEqual([]);
  });

  it('reorderPicks 调整顺序并重排 order，越界不生效', () => {
    useExploreStore.setState({
      picks: [makePick('v1', 'a', 0), makePick('v2', 'b', 1), makePick('v3', 'c', 2)],
    });
    const store = useExploreStore.getState();

    store.reorderPicks(0, 2);
    let picks = useExploreStore.getState().picks;
    expect(picks.map((pick) => pick.blockId)).toEqual(['b', 'c', 'a']);
    expect(picks.map((pick) => pick.order)).toEqual([0, 1, 2]);

    store.reorderPicks(1, 0);
    picks = useExploreStore.getState().picks;
    expect(picks.map((pick) => pick.blockId)).toEqual(['c', 'b', 'a']);

    store.reorderPicks(-1, 0);
    store.reorderPicks(0, 9);
    expect(useExploreStore.getState().picks.map((pick) => pick.blockId)).toEqual(['c', 'b', 'a']);

    store.clearPicks();
    expect(useExploreStore.getState().picks).toEqual([]);
  });

  it('assembleCherryPickRequest 按 order 排序并重新编号，过滤空容器', () => {
    const request = assembleCherryPickRequest({
      batchId: 'exp-1',
      targetPageId: ' account-claim ',
      insertMode: 'replace-slot',
      targetContainerId: ' slot-1 ',
      picks: [
        makePick('v3', 'v3-table', 2),
        makePick('v1', 'v1-kpi', 0),
        makePick('v2', 'v2-kpi', 1),
      ],
    });

    expect(request).toEqual({
      batchId: 'exp-1',
      targetPageId: 'account-claim',
      insertMode: 'replace-slot',
      targetContainerId: 'slot-1',
      picks: [
        { variantId: 'v1', blockId: 'v1-kpi', order: 0 },
        { variantId: 'v2', blockId: 'v2-kpi', order: 1 },
        { variantId: 'v3', blockId: 'v3-table', order: 2 },
      ],
    });

    const withoutContainer = assembleCherryPickRequest({
      batchId: 'exp-1',
      targetPageId: 'account-claim',
      insertMode: 'append',
      targetContainerId: '   ',
      picks: [makePick('v1', 'v1-kpi', 0)],
    });
    expect('targetContainerId' in withoutContainer).toBe(false);
  });
});

describe('exploreStore 一键拼装合入', () => {
  beforeEach(() => {
    useExploreStore.setState({
      batches: [makeBatch()],
      activeBatchId: 'exp-1',
      targetPageId: 'account-claim',
      picks: [makePick('v1', 'v1-kpi', 0), makePick('v3', 'v3-table', 1)],
    });
  });

  it('executeCherryPickMerge 组装请求、调用 merge 接口并记录快照结果', async () => {
    const response: CherryPickMergeResponse = {
      batchId: 'exp-1',
      page: makePage(),
      snapshot,
      mergedBlockCount: 2,
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(response));

    const result = await useExploreStore.getState().executeCherryPickMerge();

    expect(result).toEqual(response);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(API_ROUTES.explorationMerge('exp-1'));
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({
      batchId: 'exp-1',
      targetPageId: 'account-claim',
      insertMode: 'append',
      picks: [
        { variantId: 'v1', blockId: 'v1-kpi', order: 0 },
        { variantId: 'v3', blockId: 'v3-table', order: 1 },
      ],
    });
    const state = useExploreStore.getState();
    expect(state.mergeStatus).toBe('success');
    expect(state.lastMerge).toMatchObject({
      mergedBlockCount: 2,
      targetPageId: 'account-claim',
      snapshot,
    });
  });

  it('接口失败时记录错误并返回 null', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: '目标容器不存在：slot-9' }, false, 404));

    const result = await useExploreStore.getState().executeCherryPickMerge();

    expect(result).toBeNull();
    const state = useExploreStore.getState();
    expect(state.mergeStatus).toBe('error');
    expect(state.mergeError).toBe('目标容器不存在：slot-9');
  });

  it('缺少勾选或 replace-slot 缺槽位时本地拦截', async () => {
    useExploreStore.setState({ picks: [] });
    expect(await useExploreStore.getState().executeCherryPickMerge()).toBeNull();
    expect(useExploreStore.getState().mergeError).toContain('至少 1 个模块');

    useExploreStore.setState({
      picks: [makePick('v1', 'v1-kpi', 0)],
      insertMode: 'replace-slot',
      targetContainerId: '  ',
    });
    expect(await useExploreStore.getState().executeCherryPickMerge()).toBeNull();
    expect(useExploreStore.getState().mergeError).toContain('目标槽位');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
