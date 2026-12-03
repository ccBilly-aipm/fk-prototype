import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { BlockNode, PageDocument } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEditorStore } from '../../store/editorStore';
import { useUiStore } from '../../store/uiStore';
import { CanvasWorkspace } from '../CanvasWorkspace';

const probe = vi.hoisted(() => ({ refreshKeys: [] as Array<number | undefined> }));

vi.mock('../blockBridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../blockBridge')>();
  const FreeHtmlProbe = (props: { block: { id: string }; refreshKey?: number }) => {
    probe.refreshKeys.push(props.refreshKey);
    return <div data-probe="free-html">{props.block.id}</div>;
  };
  return {
    ...actual,
    BLOCK_SPECS: {
      ...actual.BLOCK_SPECS,
      FreeHtmlBlock: { ...actual.BLOCK_SPECS.FreeHtmlBlock, renderer: FreeHtmlProbe },
    },
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makePage(): PageDocument {
  const children: BlockNode[] = [
    {
      id: 'child-free',
      type: 'FreeHtmlBlock',
      props: { mode: 'file', filename: 'custom-banner.html' },
    },
  ];
  return {
    id: 'p-refresh',
    title: '容器刷新测试页',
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
            props: { layout: 'two-col', gap: 8 },
            children,
          },
        ],
      },
    ],
    updatedAt: '2026-12-02T00:00:00.000Z',
  };
}

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  probe.refreshKeys.length = 0;
  useUiStore.setState({ previewMode: false });
  useEditorStore.setState({
    currentPage: makePage(),
    activeVariantId: 'v-a',
    selectedBlockId: null,
    past: [],
    future: [],
    htmlBlockVersion: { 'custom-banner.html': 7 },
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

describe('容器内 FreeHtmlBlock', () => {
  it('按文件名透传 htmlBlockVersion 作为 refreshKey', async () => {
    expect(container.querySelector('[data-probe="free-html"]')).not.toBeNull();
    expect(probe.refreshKeys).toContain(7);

    await act(async () => {
      useEditorStore.setState((state) => ({
        htmlBlockVersion: { ...state.htmlBlockVersion, 'custom-banner.html': 8 },
      }));
    });
    expect(probe.refreshKeys).toContain(8);
  });
});
