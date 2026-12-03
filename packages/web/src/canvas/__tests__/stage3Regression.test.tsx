import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { activeVariantOf, findBlock } from '@fk/shared';
import type { BlockNode, PageDocument } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getDefaultBlockProps } from '../../blocks/registry';
import { useEditorStore } from '../../store/editorStore';
import { useTemplateStore } from '../../store/templateStore';
import { useUiStore } from '../../store/uiStore';
import { CanvasWorkspace } from '../CanvasWorkspace';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makePage(): PageDocument {
  return {
    id: 'p-stage3',
    title: '阶段三回归页',
    breadcrumb: [],
    activeVariantId: 'v-a',
    variants: [
      {
        id: 'v-a',
        name: '方案 A',
        blocks: [
          { id: 'b-header', type: 'PageHeader', props: { breadcrumb: [], title: '标题', actions: [] } },
          {
            id: 'b-grid',
            type: 'GridContainer',
            props: { layout: 'two-col', gap: 12 },
            children: [],
          },
          {
            id: 'b-modal',
            type: 'modal-drawer',
            props: getDefaultBlockProps('modal-drawer'),
            children: [
              { id: 'child-title', type: 'PageHeader', props: { breadcrumb: [], title: '弹窗内子积木', actions: [] } },
            ],
          },
        ],
      },
    ],
    updatedAt: '2026-12-02T00:00:00.000Z',
  };
}

function currentBlocks(): BlockNode[] {
  const { currentPage, activeVariantId } = useEditorStore.getState();
  return (currentPage && activeVariantOf(currentPage, activeVariantId)?.blocks) || [];
}

let container: HTMLDivElement;
let root: Root;

async function click(element: Element | null | undefined) {
  if (!element) throw new Error('element not found');
  await act(async () => {
    (element as HTMLElement).click();
  });
}

function panelButton(label: string): HTMLButtonElement | undefined {
  const panel = container.querySelectorAll('aside')[1];
  return Array.from(panel?.querySelectorAll('button') ?? []).find(
    (button) => button.textContent?.trim() === label,
  );
}

beforeEach(async () => {
  useUiStore.setState({ previewMode: false });
  useTemplateStore.setState({ selectMode: false, selectedBlockIds: [] });
  useEditorStore.setState({
    currentPage: makePage(),
    activeVariantId: 'v-a',
    selectedBlockId: null,
    past: [],
    future: [],
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root.render(<CanvasWorkspace />);
  });
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  useUiStore.setState({ previewMode: false });
  useTemplateStore.setState({ selectMode: false, selectedBlockIds: [] });
});

describe('阶段 3 画布集成与迭代一 Bug 回归', () => {
  it('BUG-012：栅格容器添加子积木带完整默认属性（DataTable 9 列 7 行）', async () => {
    await click(container.querySelector('[data-block-id="b-grid"]'));
    await click(panelButton('添加子积木'));
    const grid = findBlock(currentBlocks(), 'b-grid');
    const children = grid?.children ?? [];
    expect(children).toHaveLength(1);
    const child = children[0];
    expect(child?.type).toBe('DataTable');
    if (child?.type !== 'DataTable') throw new Error('child is not DataTable');
    expect(child.props.columns).toHaveLength(9);
    expect(child.props.rows).toHaveLength(7);
    expect(child.props).toEqual(getDefaultBlockProps('DataTable'));
  });

  it('BUG-013：选中积木操作条贴左上角，改版角标避让到右上角', async () => {
    await click(container.querySelector('[data-block-id="b-header"]'));
    const deleteButton = container.querySelector('button[title="删除积木"]');
    const toolbar = deleteButton?.parentElement;
    expect(toolbar?.className).toContain('left-2');
    expect(toolbar?.className).not.toContain('right-2');

    await act(async () => {
      useEditorStore.getState().updateBlockMeta('b-header', { marked: true });
    });
    const badge = Array.from(container.querySelectorAll('span')).find((span) => span.textContent === '改版');
    expect(badge?.className).toContain('right-2');
    expect(badge?.className).not.toContain('left-2');
  });

  it('BUG-014：切页后画布滚动条回到顶部', async () => {
    const scroller = container.querySelector('[data-block-id="b-header"]')?.closest('.overflow-auto');
    if (!scroller) throw new Error('scroll container not found');
    (scroller as HTMLElement).scrollTop = 320;
    (scroller as HTMLElement).scrollLeft = 120;

    await act(async () => {
      useEditorStore.setState({ currentPage: { ...makePage(), id: 'p-other' }, selectedBlockId: null });
    });

    expect((scroller as HTMLElement).scrollTop).toBe(0);
    expect((scroller as HTMLElement).scrollLeft).toBe(0);
  });

  it('增强积木弹窗内的子积木能递归渲染，且属性面板可改自适应布局', async () => {
    expect(container.querySelector('[data-testid="enhanced-modal-edit"]')).not.toBeNull();
    await click(
      Array.from(container.querySelectorAll('button')).find((button) => button.textContent?.includes('展开内容预览')),
    );
    expect(container.querySelector('[data-testid="enhanced-inline-preview"]')?.textContent).toContain('弹窗内子积木');

    await click(container.querySelector('[data-block-id="b-modal"]'));
    expect(container.textContent).toContain('自适应布局');
    await click(container.querySelector('button[role="switch"][aria-label="宽度自适应"]'));
    const modal = findBlock(currentBlocks(), 'b-modal');
    expect(modal?.layout?.responsive).toBe(true);
  });

  it('多选模式：点击积木切换勾选，显示勾选框并隐藏单块操作条', async () => {
    await act(async () => {
      useTemplateStore.setState({ selectMode: true, selectedBlockIds: [] });
    });
    await click(container.querySelector('[data-block-id="b-header"]'));
    expect(useTemplateStore.getState().selectedBlockIds).toEqual(['b-header']);
    expect(useEditorStore.getState().selectedBlockId).toBeNull();

    const checkbox = container.querySelector('[data-testid="block-select-checkbox"]');
    expect(checkbox?.getAttribute('data-block-selected')).toBe('true');
    expect(container.querySelector('button[title="删除积木"]')).toBeNull();

    await click(container.querySelector('[data-block-id="b-header"]'));
    expect(useTemplateStore.getState().selectedBlockIds).toEqual([]);
  });
});
