import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { BlockNode, ExplorationListItem } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useExploreStore } from '../../store/exploreStore';
import { VariantGallery } from '../VariantGallery';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function kpi(id: string, label: string): BlockNode {
  return {
    id,
    type: 'KpiGroup',
    props: { columns: 2, items: [{ id: `${id}-item`, label, value: '1', unit: '个' }] },
  } as BlockNode;
}

function makeBatch(): ExplorationListItem {
  const variants = [
    {
      variantId: 'v1',
      label: '方案 A · 紧凑数据流',
      summary: '信息密度最高',
      blocks: [kpi('v1-kpi', '纳管账号总数'), kpi('v1-tabs', '待归属确认')],
    },
    {
      variantId: 'v2',
      label: '方案 B · 卡片看板',
      blocks: [kpi('v2-kpi', '本月节省金额')],
    },
    {
      variantId: 'v3',
      label: '方案 C · 任务驱动',
      blocks: [kpi('v3-kpi', '今日待办'), kpi('v3-table', '异常账号')],
    },
  ];
  return {
    id: 'exp-1',
    title: '首页数据概览区探索',
    prompt: '想法',
    targetPageId: 'account-claim',
    variants,
    variantCount: variants.length,
    blockCount: 5,
    createdAt: '2026-12-02T10:00:00.000Z',
  };
}

let container: HTMLDivElement;
let root: Root;

async function flush(times = 3) {
  for (let index = 0; index < times; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function renderGallery(batch = makeBatch()) {
  await act(async () => {
    root.render(<VariantGallery batch={batch} />);
  });
  await flush();
}

function checkbox(label: string): HTMLInputElement {
  const input = container.querySelector<HTMLInputElement>(`input[aria-label="选择 ${label}"]`);
  if (!input) throw new Error(`checkbox not found: ${label}`);
  return input;
}

beforeEach(() => {
  useExploreStore.setState({
    batches: [makeBatch()],
    activeBatchId: 'exp-1',
    picks: [],
    targetPageId: 'account-claim',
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
  useExploreStore.setState({ batches: [], activeBatchId: null, picks: [] });
});

describe('VariantGallery 多方案并排画廊', () => {
  it('横向渲染多套方案，并为每个模块叠加编号徽章与勾选框', async () => {
    await renderGallery();

    expect(container.querySelectorAll('section[data-testid^="variant-"]')).toHaveLength(3);
    expect(container.textContent).toContain('方案 A · 紧凑数据流');
    expect(container.textContent).toContain('方案 A · 模块 1');
    expect(container.textContent).toContain('方案 A · 模块 2');
    expect(container.textContent).toContain('方案 B · 模块 1');
    expect(container.textContent).toContain('方案 C · 模块 2');
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(5);
    expect(container.textContent).toContain('纳管账号总数');
  });

  it('跨方案勾选后高亮模块边框，再次勾选取消', async () => {
    await renderGallery();

    await act(async () => {
      checkbox('方案 A · 模块 1').click();
    });
    expect(useExploreStore.getState().picks).toHaveLength(1);
    const picked = container.querySelector('[data-testid="explore-module-v1-v1-kpi"]');
    expect(picked?.getAttribute('data-picked')).toBe('true');
    expect(picked?.className).toContain('bg-brand-softer');
    expect(picked?.className).toContain('ring-2');

    await act(async () => {
      checkbox('方案 C · 模块 2').click();
    });
    const picks = useExploreStore.getState().picks;
    expect(picks.map((pick) => pick.blockId)).toEqual(['v1-kpi', 'v3-table']);
    expect(picks.map((pick) => pick.variantLabel)).toEqual(['方案 A · 紧凑数据流', '方案 C · 任务驱动']);
    expect(checkbox('方案 C · 模块 2').checked).toBe(true);

    await act(async () => {
      checkbox('方案 A · 模块 1').click();
    });
    expect(useExploreStore.getState().picks.map((pick) => pick.blockId)).toEqual(['v3-table']);
    const unpicked = container.querySelector('[data-testid="explore-module-v1-v1-kpi"]');
    expect(unpicked?.getAttribute('data-picked')).toBe('false');
  });

  it('空方案展示等待 Agent 写入的占位提示', async () => {
    const emptyBatch: ExplorationListItem = {
      ...makeBatch(),
      variantCount: 1,
      blockCount: 0,
      variants: [{ variantId: 'v1', label: '方案 A · 待生成', summary: '', blocks: [] }],
    };
    await renderGallery(emptyBatch);

    expect(container.textContent).toContain('等待 Agent 写入候选方案');
    expect(container.textContent).toContain('0 个模块');
  });
});
