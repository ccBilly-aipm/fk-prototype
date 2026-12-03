import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { BlockNode, PageDocument, PageVariant } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useEditorStore } from '../../store/editorStore';
import { useUiStore } from '../../store/uiStore';
import { CompareView } from '../CompareView';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makePage(variants: PageVariant[]): PageDocument {
  return {
    id: 'account-claim',
    title: '账号归属与分摊',
    breadcrumb: ['费用管理', '账号归属与分摊'],
    activeVariantId: variants[0]!.id,
    variants,
    updatedAt: '2026-12-02T00:00:00.000Z',
  };
}

function kpi(id: string, label: string, extra: Partial<BlockNode> = {}): BlockNode {
  return {
    id,
    type: 'KpiGroup',
    props: { columns: 2, items: [{ id: `${id}-item`, label, value: '1' }] },
    ...extra,
  } as BlockNode;
}

let container: HTMLDivElement;
let root: Root;

async function renderCompare(page: PageDocument) {
  useEditorStore.setState({ currentPage: page, activeVariantId: page.variants[0]!.id, selectedBlockId: null });
  await act(async () => {
    root.render(<CompareView />);
  });
}

beforeEach(() => {
  useEditorStore.setState({ past: [], future: [], saveStatus: 'idle' });
  useUiStore.setState({ compareMode: true, previewMode: false, showMarks: true, viewportWidth: 1440 });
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
  useUiStore.setState({ compareMode: false, previewMode: false, showMarks: true, viewportWidth: 1440 });
});

describe('CompareView 方案与子积木', () => {
  it('仅剩一个方案时禁用删除按钮', async () => {
    await renderCompare(makePage([{ id: 'v-a', name: '方案 A', blocks: [] }]));
    const button = container.querySelector<HTMLButtonElement>('button[title="至少保留一个方案"]');
    expect(button).not.toBeNull();
    expect(button!.disabled).toBe(true);
    expect(button!.textContent).toContain('删除');
  });

  it('存在多个方案时删除按钮可用', async () => {
    await renderCompare(
      makePage([
        { id: 'v-a', name: '方案 A', blocks: [] },
        { id: 'v-b', name: '方案 B', blocks: [] },
      ]),
    );
    const button = container.querySelector<HTMLButtonElement>('button[title="删除「方案 A」"]');
    expect(button).not.toBeNull();
    expect(button!.disabled).toBe(false);
  });

  it('容器子积木过滤 hidden 并给 marked 子积木包裹改版标注', async () => {
    await renderCompare(
      makePage([
        {
          id: 'v-a',
          name: '方案 A',
          blocks: [
            {
              id: 'grid',
              type: 'GridContainer',
              props: { layout: 'two-col', gap: 12 },
              children: [
                kpi('child-hidden', '隐藏子积木', { hidden: true }),
                kpi('child-marked', '标注子积木', { marked: true }),
                kpi('child-plain', '普通子积木'),
              ],
            },
          ],
        },
      ]),
    );

    expect(container.textContent).not.toContain('隐藏子积木');
    expect(container.textContent).toContain('标注子积木');
    expect(container.textContent).toContain('普通子积木');

    const outlined = [...container.querySelectorAll<HTMLElement>('div')].filter((element) =>
      element.style.outline.includes('dashed'),
    );
    expect(outlined).toHaveLength(1);
    expect(outlined[0]!.textContent).toContain('标注子积木');
    expect(outlined[0]!.textContent).toContain('改版');
  });
});
