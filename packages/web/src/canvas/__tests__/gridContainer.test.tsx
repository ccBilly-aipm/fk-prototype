import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { activeVariantOf, findBlock } from '@fk/shared';
import type { BlockNode, PageDocument } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useEditorStore } from '../../store/editorStore';
import { useUiStore } from '../../store/uiStore';
import { CanvasWorkspace } from '../CanvasWorkspace';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeChildTable(id: string, hidden = false): BlockNode {
  return {
    id,
    type: 'DataTable',
    props: {
      columns: [{ id: 'col-name', key: 'name', title: '子表列', type: 'text' }],
      rows: [],
    },
    ...(hidden ? { hidden: true } : {}),
  };
}

function makePage(): PageDocument {
  return {
    id: 'p-grid',
    title: '多栏容器测试页',
    breadcrumb: [],
    activeVariantId: 'v-a',
    variants: [
      {
        id: 'v-a',
        name: '方案 A',
        blocks: [
          {
            id: 'b-grid',
            type: 'GridContainer',
            props: { layout: 'three-col', gap: 12 },
            children: [
              makeChildTable('child-table'),
              {
                id: 'child-hidden',
                type: 'PageHeader',
                props: { breadcrumb: [], title: '隐藏页头', actions: [] },
                hidden: true,
              },
            ],
          },
          {
            id: 'b-hidden',
            type: 'PageHeader',
            props: { breadcrumb: [], title: '页面级隐藏', actions: [] },
            hidden: true,
          },
        ],
      },
    ],
    updatedAt: '2026-12-02T00:00:00.000Z',
  };
}

function gridChildren(): BlockNode[] {
  const { currentPage, activeVariantId } = useEditorStore.getState();
  const blocks = currentPage
    ? (activeVariantOf(currentPage, activeVariantId)?.blocks ?? [])
    : [];
  const grid = findBlock(blocks, 'b-grid');
  return grid?.children ?? [];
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
  useUiStore.setState({ previewMode: false });
  container.remove();
  document.body.innerHTML = '';
});

describe('GridContainer 多栏容器', () => {
  it('编辑态渲染容器内子积木（含隐藏子积木）', () => {
    expect(container.querySelector('[data-block-id="b-grid"]')).not.toBeNull();
    expect(container.querySelector('[data-child-block-id="child-table"]')).not.toBeNull();
    expect(container.querySelector('[data-child-block-id="child-hidden"]')).not.toBeNull();
    expect(container.textContent).toContain('已隐藏');
  });

  it('点击容器内子积木可选中并在属性面板编辑', async () => {
    await click(container.querySelector('[data-child-block-id="child-table"]'));
    expect(useEditorStore.getState().selectedBlockId).toBe('child-table');
    expect(container.textContent).toContain('表格列');
  });

  it('属性面板可添加、选中与移除容器子积木', async () => {
    await click(container.querySelector('[data-block-id="b-grid"]'));
    expect(container.textContent).toContain('子积木（2）');

    await click(panelButton('添加子积木'));
    expect(gridChildren()).toHaveLength(3);
    const added = gridChildren()[2];
    expect(added?.type).toBe('DataTable');
    expect(useEditorStore.getState().selectedBlockId).toBe(added?.id);

    await click(container.querySelector('[data-block-id="b-grid"]'));
    const panel = container.querySelectorAll('aside')[1];
    const removeButtons = Array.from(
      panel?.querySelectorAll('button[title="删除"]') ?? [],
    );
    expect(removeButtons.length).toBe(3);
    await click(removeButtons[0]);
    expect(gridChildren()).toHaveLength(2);
  });

  it('预览模式过滤页面级与容器内隐藏积木', async () => {
    await act(async () => {
      useUiStore.setState({ previewMode: true });
    });
    expect(container.querySelector('[data-block-id="b-hidden"]')).toBeNull();
    expect(container.querySelector('[data-child-block-id="child-hidden"]')).toBeNull();
    expect(container.querySelector('[data-block-id="b-grid"]')).not.toBeNull();
    expect(container.querySelector('[data-child-block-id="child-table"]')).not.toBeNull();
    expect(container.querySelector('button[title="删除积木"]')).toBeNull();
  });
});
