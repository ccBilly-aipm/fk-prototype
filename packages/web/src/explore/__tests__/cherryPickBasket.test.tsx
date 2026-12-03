import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type {
  BlockNode,
  CherryPickMergeResponse,
  ExplorationListItem,
  PageDocument,
  SnapshotMeta,
} from '@fk/shared';
import { API_ROUTES } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEditorStore } from '../../store/editorStore';
import { useExploreStore } from '../../store/exploreStore';
import { CherryPickBasket } from '../CherryPickBasket';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function kpi(id: string, label: string): BlockNode {
  return {
    id,
    type: 'KpiGroup',
    props: { columns: 2, items: [{ id: `${id}-item`, label, value: '1' }] },
  } as BlockNode;
}

function makeBatch(): ExplorationListItem {
  return {
    id: 'exp-1',
    title: '首页数据概览区探索',
    prompt: '想法',
    targetPageId: 'account-claim',
    variants: [
      { variantId: 'v1', label: '方案 A · 紧凑数据流', blocks: [kpi('v1-kpi', '总量')] },
      { variantId: 'v2', label: '方案 B · 卡片看板', blocks: [kpi('v2-kpi', '卡片')] },
      { variantId: 'v3', label: '方案 C · 任务驱动', blocks: [kpi('v3-kpi', '待办'), kpi('v3-table', '明细')] },
    ],
    variantCount: 3,
    blockCount: 4,
    createdAt: '2026-12-02T10:00:00.000Z',
  };
}

const page: PageDocument = {
  id: 'account-claim',
  title: '账号归属与分摊',
  breadcrumb: [],
  activeVariantId: 'v-a',
  variants: [{ id: 'v-a', name: '方案 A', blocks: [] }],
  updatedAt: '2026-12-02T00:00:00.000Z',
};

const snapshot: SnapshotMeta = {
  id: 'snap-1',
  pageId: 'account-claim',
  name: '合入前快照 · 首页数据概览区探索',
  createdAt: '2026-12-02T11:00:00.000Z',
};

let container: HTMLDivElement;
let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return { ok, status, statusText: '', json: async () => body } as unknown as Response;
}

async function flush(times = 4) {
  for (let index = 0; index < times; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function renderBasket() {
  await act(async () => {
    root.render(<CherryPickBasket />);
  });
  await flush();
}

function basketRows(): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('[data-testid^="basket-pick-"]')];
}

function findButton(text: string): HTMLButtonElement {
  const button = [...container.querySelectorAll('button')].find((item) => item.textContent?.includes(text));
  if (!button) throw new Error(`button not found: ${text}`);
  return button;
}

function selectValue(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  setter?.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

function inputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  useEditorStore.setState({
    project: {
      name: '费用管理原型',
      pages: [
        { id: 'account-claim', title: '账号归属与分摊', path: '/account-claim' },
        { id: 'account-control', title: '账号管控', path: '/account-control' },
      ],
      menu: [],
      updatedAt: '2026-12-02T00:00:00.000Z',
    },
  });
  useExploreStore.setState({
    batches: [makeBatch()],
    activeBatchId: 'exp-1',
    targetPageId: 'account-claim',
    insertMode: 'append',
    targetContainerId: '',
    picks: [
      { variantId: 'v1', variantLabel: '方案 A · 紧凑数据流', blockId: 'v1-kpi', blockLabel: '模块 1 · 指标卡', order: 0 },
      { variantId: 'v2', variantLabel: '方案 B · 卡片看板', blockId: 'v2-kpi', blockLabel: '模块 1 · 指标卡', order: 1 },
      { variantId: 'v3', variantLabel: '方案 C · 任务驱动', blockId: 'v3-table', blockLabel: '模块 2 · 指标卡', order: 2 },
    ],
    mergeStatus: 'idle',
    mergeError: null,
    lastMerge: null,
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  document.body.innerHTML = '';
  useEditorStore.setState({ project: null });
  useExploreStore.setState({ batches: [], activeBatchId: null, picks: [] });
  vi.unstubAllGlobals();
});

describe('CherryPickBasket 跨方案拼装篮', () => {
  it('按 order 展示跨方案模块，并支持上移/下移调序与移除', async () => {
    await renderBasket();

    let rows = basketRows();
    expect(rows).toHaveLength(3);
    expect(rows[0]!.textContent).toContain('方案 A · 紧凑数据流');
    expect(rows[0]!.textContent).toContain('模块 1 · 指标卡');
    expect(rows[2]!.textContent).toContain('方案 C · 任务驱动');

    const down = rows[0]!.querySelector<HTMLButtonElement>('button[title="下移"]');
    expect(down).not.toBeNull();
    await act(async () => {
      down!.click();
    });
    expect(useExploreStore.getState().picks.map((pick) => pick.blockId)).toEqual(['v2-kpi', 'v1-kpi', 'v3-table']);
    expect(useExploreStore.getState().picks.map((pick) => pick.order)).toEqual([0, 1, 2]);
    rows = basketRows();
    expect(rows[0]!.textContent).toContain('方案 B · 卡片看板');

    const up = rows[2]!.querySelector<HTMLButtonElement>('button[title="上移"]');
    await act(async () => {
      up!.click();
    });
    expect(useExploreStore.getState().picks.map((pick) => pick.blockId)).toEqual(['v2-kpi', 'v3-table', 'v1-kpi']);

    rows = basketRows();
    const remove = rows[1]!.querySelector<HTMLButtonElement>('button[title="移除"]');
    await act(async () => {
      remove!.click();
    });
    expect(useExploreStore.getState().picks.map((pick) => pick.blockId)).toEqual(['v2-kpi', 'v1-kpi']);
    expect(basketRows()).toHaveLength(2);

    await act(async () => {
      findButton('清空').click();
    });
    expect(useExploreStore.getState().picks).toEqual([]);
    expect(container.textContent).toContain('跨方案组合进拼装篮');
  });

  it('选择目标页面、合入模式与槽位后一键合入，并提示快照可撤回', async () => {
    const response: CherryPickMergeResponse = {
      batchId: 'exp-1',
      page,
      snapshot,
      mergedBlockCount: 3,
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(response));
    await renderBasket();

    const pageSelect = container.querySelector<HTMLSelectElement>('select[aria-label="目标页面"]');
    expect(pageSelect).not.toBeNull();
    await act(async () => {
      selectValue(pageSelect!, 'account-control');
    });
    expect(useExploreStore.getState().targetPageId).toBe('account-control');

    const modeSelect = container.querySelector<HTMLSelectElement>('select[aria-label="合入模式"]');
    await act(async () => {
      selectValue(modeSelect!, 'replace-slot');
    });
    expect(useExploreStore.getState().insertMode).toBe('replace-slot');

    const containerInput = container.querySelector<HTMLInputElement>('input[aria-label="目标容器或槽位 ID"]');
    expect(containerInput).not.toBeNull();
    await act(async () => {
      inputValue(containerInput!, 'slot-9');
    });
    expect(useExploreStore.getState().targetContainerId).toBe('slot-9');

    await act(async () => {
      findButton('一键拼装合入目标页').click();
    });
    await flush();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(API_ROUTES.explorationMerge('exp-1'));
    expect(JSON.parse(String(init.body))).toEqual({
      batchId: 'exp-1',
      targetPageId: 'account-control',
      insertMode: 'replace-slot',
      targetContainerId: 'slot-9',
      picks: [
        { variantId: 'v1', blockId: 'v1-kpi', order: 0 },
        { variantId: 'v2', blockId: 'v2-kpi', order: 1 },
        { variantId: 'v3', blockId: 'v3-table', order: 2 },
      ],
    });

    const status = container.querySelector('[data-testid="merge-status"]');
    expect(status?.textContent).toContain('已合入 3 个模块到「账号管控」');
    expect(status?.textContent).toContain('自动保存快照');
    expect(status?.textContent).toContain('一键撤回');
  });

  it('未勾选模块时合入按钮禁用并提示跨方案组合', async () => {
    useExploreStore.setState({ picks: [] });
    await renderBasket();

    expect(findButton('一键拼装合入目标页').disabled).toBe(true);
    expect(container.textContent).toContain('方案 A · 模块 2 + 方案 C · 模块 1');
  });
});
