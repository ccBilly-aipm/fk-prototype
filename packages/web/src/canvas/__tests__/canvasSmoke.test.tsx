import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { activeVariantOf, findBlock } from '@fk/shared';
import type { BlockNode, PageDocument } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useEditorStore } from '../../store/editorStore';
import { CanvasWorkspace } from '../CanvasWorkspace';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeBlocks(): BlockNode[] {
  return [
    {
      id: 'b-header',
      type: 'PageHeader',
      props: {
        breadcrumb: ['书车调度'],
        title: '车辆与线路',
        description: '',
        actions: [{ id: 'act-add', label: '新增车辆', variant: 'primary' }],
      },
    },
    {
      id: 'b-table',
      type: 'DataTable',
      props: {
        columns: [{ id: 'col-name', key: 'name', title: '班次名称', type: 'text' }],
        rows: [{ id: 'row-1', cells: { name: '河岸分站服务车' } }],
        showPagination: true,
        pageSize: 10,
      },
    },
  ];
}

function makePage(): PageDocument {
  return {
    id: 'p-account',
    title: '车辆与线路',
    breadcrumb: ['书车调度', '车辆与线路'],
    activeVariantId: 'v-a',
    variants: [{ id: 'v-a', name: '方案 A', blocks: makeBlocks() }],
    updatedAt: '2026-12-02T00:00:00.000Z',
  };
}

function currentBlocks(): BlockNode[] {
  const { currentPage, activeVariantId } = useEditorStore.getState();
  return (currentPage && activeVariantOf(currentPage, activeVariantId)?.blocks) || [];
}

function currentTableColumns() {
  const table = findBlock(currentBlocks(), 'b-table');
  return table && table.type === 'DataTable' ? table.props.columns : [];
}

let container: HTMLDivElement;
let root: Root;

async function click(element: Element | null | undefined) {
  if (!element) throw new Error('element not found');
  await act(async () => {
    (element as HTMLElement).click();
  });
}

function paletteButton(label: string): HTMLButtonElement | undefined {
  const palette = container.querySelectorAll('aside')[0];
  return Array.from(palette?.querySelectorAll('button') ?? []).find(
    (button) => button.textContent?.trim() === label,
  );
}

function panelButton(label: string): HTMLButtonElement | undefined {
  const panel = container.querySelectorAll('aside')[1];
  return Array.from(panel?.querySelectorAll('button') ?? []).find(
    (button) => button.textContent?.trim() === label,
  );
}

beforeEach(async () => {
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
  document.body.innerHTML = '';
});

describe('canvas 积木画布核心', () => {
  it('渲染页面列表、积木库与画布中的全部积木', () => {
    expect(container.textContent).toContain('积木库');
    expect(container.textContent).toContain('车辆与线路');
    expect(container.querySelector('[data-block-id="b-header"]')).not.toBeNull();
    expect(container.querySelector('[data-block-id="b-table"]')).not.toBeNull();
  });

  it('点击积木选中后展示通用属性与专属编辑器', async () => {
    await click(container.querySelector('[data-block-id="b-table"]'));
    expect(useEditorStore.getState().selectedBlockId).toBe('b-table');
    expect(container.textContent).toContain('通用属性');
    expect(container.textContent).toContain('表格列');
    expect(container.textContent).toContain('数据行');
  });

  it('属性面板加列写入 editorStore，可被 Ctrl+Z 撤销', async () => {
    await click(container.querySelector('[data-block-id="b-table"]'));
    expect(currentTableColumns()).toHaveLength(1);
    await click(panelButton('加一列'));
    expect(currentTableColumns()).toHaveLength(2);

    await act(async () => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    });
    expect(currentTableColumns()).toHaveLength(1);
  });

  it('点击左侧积木库追加到画布末尾并自动选中', async () => {
    await click(paletteButton('数据表格'));
    const blocks = currentBlocks();
    expect(blocks).toHaveLength(3);
    expect(blocks[2]?.type).toBe('DataTable');
    expect(useEditorStore.getState().selectedBlockId).toBe(blocks[2]?.id);
  });

  it('悬浮工具条删除选中积木并清空选中', async () => {
    await click(container.querySelector('[data-block-id="b-header"]'));
    const deleteButton = container.querySelector('button[title="删除积木"]');
    await click(deleteButton);
    expect(currentBlocks().map((block) => block.id)).toEqual(['b-table']);
    expect(useEditorStore.getState().selectedBlockId).toBeNull();
  });
});
