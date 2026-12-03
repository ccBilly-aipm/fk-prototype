import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { BlockNode, ExplorationBatchSchema, ExplorationListItem } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEditorStore } from '../../store/editorStore';
import { useExploreStore } from '../../store/exploreStore';
import { ExploreWorkspace } from '../ExploreWorkspace';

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
    prompt: '想在首页加一块数据概览区',
    targetPageId: 'account-claim',
    variants: [
      { variantId: 'v1', label: '方案 A · 紧凑数据流', blocks: [kpi('v1-kpi', '总量')] },
      { variantId: 'v2', label: '方案 B · 卡片看板', blocks: [kpi('v2-kpi', '卡片')] },
      { variantId: 'v3', label: '方案 C · 任务驱动', blocks: [kpi('v3-kpi', '待办')] },
    ],
    variantCount: 3,
    blockCount: 3,
    createdAt: '2026-12-02T10:00:00.000Z',
  };
}

let container: HTMLDivElement;
let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;
let writeText: ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return { ok, status, statusText: '', json: async () => body } as unknown as Response;
}

async function flush(times = 5) {
  for (let index = 0; index < times; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function renderWorkspace() {
  await act(async () => {
    root.render(<ExploreWorkspace />);
  });
  await flush();
}

function findButton(text: string): HTMLButtonElement {
  const button = [...container.querySelectorAll('button')].find((item) => item.textContent?.includes(text));
  if (!button) throw new Error(`button not found: ${text}`);
  return button;
}

function setTextValue(
  element: HTMLInputElement | HTMLTextAreaElement,
  value: string,
) {
  const prototype =
    element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  setter?.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  writeText = vi.fn(async () => undefined);
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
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
  Reflect.deleteProperty(navigator, 'clipboard');
  vi.unstubAllGlobals();
});

describe('ExploreWorkspace 探索工作区', () => {
  it('加载批次后展示切换器与多方案画廊', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([makeBatch()]));
    await renderWorkspace();

    const switcher = container.querySelector<HTMLSelectElement>('select[aria-label="探索批次"]');
    expect(switcher).not.toBeNull();
    expect(switcher!.value).toBe('exp-1');
    expect(container.textContent).toContain('首页数据概览区探索');
    expect(container.querySelector('[data-testid="variant-gallery"]')).not.toBeNull();
    expect(container.textContent).toContain('方案 A · 紧凑数据流');
    expect(container.textContent).toContain('跨方案拼装篮');
  });

  it('BUG-019 批次下拉的模块数按画廊顶层可勾选模块统计，不含子块', async () => {
    const nested = {
      id: 'v1-grid',
      type: 'GridContainer',
      props: { layout: 'two-col' },
      children: [kpi('v1-a', 'A'), kpi('v1-b', 'B')],
    } as BlockNode;
    const batch = makeBatch();
    batch.variants[2]!.blocks = [nested];
    // 旧口径把子块也算进去：3 + 3 = 6，而画廊里实际只有 3 个可勾选模块
    batch.blockCount = 6;
    fetchMock.mockResolvedValueOnce(jsonResponse([batch]));
    await renderWorkspace();

    const switcher = container.querySelector<HTMLSelectElement>('select[aria-label="探索批次"]');
    expect(switcher?.textContent).toContain('3 套 · 3 模块');
    expect(switcher?.textContent).not.toContain('6 模块');
    expect(container.querySelectorAll('[data-testid^="explore-module-"] input[type="checkbox"]')).toHaveLength(3);
  });

  it('输入模糊想法后可生成/复制 Agent 指令，并创建空批次', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([makeBatch()]));
    let posted: Record<string, unknown> | null = null;
    await renderWorkspace();

    await act(async () => {
      findButton('新建探索').click();
    });
    await flush();

    const idea = '想做账号总览区并支持下钻';
    const ideaInput = container.querySelector<HTMLTextAreaElement>('textarea[aria-label="模糊想法"]');
    const titleInput = container.querySelector<HTMLInputElement>('input[aria-label="探索主题"]');
    const pageSelect = container.querySelector<HTMLSelectElement>('select[aria-label="探索目标页面"]');
    expect(ideaInput).not.toBeNull();
    expect(titleInput).not.toBeNull();
    expect(pageSelect).not.toBeNull();
    expect(pageSelect!.value).toBe('account-claim');

    await act(async () => {
      setTextValue(ideaInput!, idea);
      setTextValue(titleInput!, '账号总览探索');
    });

    await act(async () => {
      findButton('生成 Agent 探索指令').click();
    });
    const preview = container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Agent 探索指令"]');
    expect(preview).not.toBeNull();
    expect(preview!.value).toContain('【探索主题】账号总览探索');
    expect(preview!.value).toContain('【目标页面】account-claim');
    expect(preview!.value).toContain('恰好产出 3 套候选方案');
    expect(preview!.value).toContain(`${window.location.origin}/api/health`);
    expect(preview!.value).toContain('该工作区的 explorations/exp-');
    const previewText = preview!.value;

    await act(async () => {
      findButton('复制指令').click();
    });
    await flush();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0]![0]).toContain('【模糊想法】想做账号总览区并支持下钻');
    expect(container.textContent).toContain('Agent 探索指令已复制');

    fetchMock.mockImplementationOnce(async (_url: string, init: RequestInit) => {
      posted = JSON.parse(String(init.body)) as Record<string, unknown>;
      const batch: ExplorationBatchSchema = {
        id: String(posted.id),
        title: String(posted.title),
        prompt: String(posted.prompt),
        targetPageId: String(posted.targetPageId),
        variants: posted.variants as ExplorationBatchSchema['variants'],
        createdAt: '2026-12-02T12:00:00.000Z',
      };
      return jsonResponse(batch, true, 201);
    });

    await act(async () => {
      findButton('创建空批次').click();
    });
    await flush();

    expect(posted).not.toBeNull();
    expect(posted!.title).toBe('账号总览探索');
    expect(posted!.prompt).toBe(idea);
    expect(posted!.targetPageId).toBe('account-claim');
    expect(((posted!.variants as unknown[]).length)).toBe(3);
    expect(String(posted!.id)).toMatch(/^exp-/);
    expect(previewText).toContain(`explorations/${String(posted!.id)}.json`);

    const state = useExploreStore.getState();
    expect(state.batches).toHaveLength(2);
    expect(state.batches[0]!.id).toBe(posted!.id);
    expect(state.activeBatchId).toBe(posted!.id);
    expect(container.textContent).toContain('已创建空批次');
    await act(async () => {
      findButton('复制当前批次指令').click();
    });
    expect(writeText).toHaveBeenLastCalledWith(previewText);
  });
});
