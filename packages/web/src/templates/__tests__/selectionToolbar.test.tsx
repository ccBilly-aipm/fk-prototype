import type { BlockNode, PageDocument } from '@fk/shared';
import { act } from 'react';
import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEditorStore } from '../../store/editorStore';
import { initialTemplateStoreData, useTemplateStore } from '../../store/templateStore';
import { SelectionToolbar } from '../SelectionToolbar';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = '2026-12-02T10:00:00.000Z';

function makeBlock(id: string): BlockNode {
  return { id, type: 'PageHeader', props: { breadcrumb: [], title: id, actions: [] } };
}

function makePage(blockIds: string[]): PageDocument {
  return {
    id: 'page-1',
    title: '客户列表',
    breadcrumb: [],
    activeVariantId: 'v-a',
    variants: [{ id: 'v-a', name: '方案 A', blocks: blockIds.map(makeBlock) }],
    updatedAt: NOW,
  };
}

let container: HTMLDivElement;
let root: Root;

async function flush(times = 4) {
  for (let index = 0; index < times; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function render(ui: ReactElement) {
  await act(async () => {
    root.render(ui);
  });
  await flush();
}

function findButton(text: string): HTMLButtonElement {
  const button = [...container.querySelectorAll('button')].find((item) => item.textContent?.includes(text));
  if (!button) throw new Error(`button not found: ${text}`);
  return button;
}

async function clickButton(text: string) {
  await act(async () => {
    findButton(text).click();
  });
  await flush();
}

beforeEach(() => {
  useEditorStore.setState({
    currentPage: makePage(['b1', 'b2', 'b3']),
    activeVariantId: 'v-a',
  });
  useTemplateStore.setState({ ...initialTemplateStoreData, selectMode: true, selectedBlockIds: ['b1', 'b2'] });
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
  useEditorStore.setState({ currentPage: null, activeVariantId: null });
  useTemplateStore.setState({ ...initialTemplateStoreData });
  vi.restoreAllMocks();
});

describe('SelectionToolbar', () => {
  it('非多选模式不渲染', async () => {
    useTemplateStore.setState({ selectMode: false });

    await render(<SelectionToolbar />);

    expect(container.textContent).toBe('');
  });

  it('展示已选数量并支持全选、清空与存为模板', async () => {
    const onSaveAsTemplate = vi.fn();

    await render(<SelectionToolbar onSaveAsTemplate={onSaveAsTemplate} />);

    expect(container.textContent).toContain('已选 2 / 3 个模块');

    await clickButton('存为模板');
    expect(onSaveAsTemplate).toHaveBeenCalledTimes(1);

    await clickButton('全选');
    expect(useTemplateStore.getState().selectedBlockIds).toEqual(['b1', 'b2', 'b3']);
    expect(findButton('全选').disabled).toBe(true);
    expect(container.textContent).toContain('已选 3 / 3 个模块');

    await clickButton('清空');
    expect(useTemplateStore.getState().selectedBlockIds).toEqual([]);
    expect(findButton('存为模板').disabled).toBe(true);
  });

  it('退出框选后关闭多选模式并隐藏操作条', async () => {
    const onExitSelection = vi.fn();

    await render(<SelectionToolbar onExitSelection={onExitSelection} />);
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="退出框选"]')!.click();
    });
    await flush();

    expect(useTemplateStore.getState().selectMode).toBe(false);
    expect(useTemplateStore.getState().selectedBlockIds).toEqual([]);
    expect(onExitSelection).toHaveBeenCalledTimes(1);
    expect(container.textContent).toBe('');
  });
});
