import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { createBlock } from '@fk/shared';
import type { DataTableProps, FormSectionProps } from '@fk/shared';
import { BLOCK_REGISTRY } from '../registry';
import { DataTableBlock } from '../DataTableBlock';
import { FormSectionBlock } from '../FormSectionBlock';
import { StatusTabsBlock } from '../StatusTabsBlock';
import { FreeHtmlBlock } from '../FreeHtmlBlock';
import { PreviewContext } from '../../features/preview/previewContext';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const realFetch = globalThis.fetch;
const roots: { root: Root; container: HTMLElement }[] = [];

function mount(element: ReactElement): HTMLElement {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(element);
  });
  roots.push({ root, container });
  return container;
}

function findButton(container: HTMLElement, text: string): HTMLButtonElement {
  const button = [...container.querySelectorAll('button')].find((item) => item.textContent?.includes(text));
  if (!button) throw new Error(`button containing "${text}" not found`);
  return button;
}

function findLastPatchWith(calls: Record<string, unknown>[], key: string): Record<string, unknown> {
  const patch = [...calls].reverse().find((item) => key in item);
  if (!patch) throw new Error(`no patch containing "${key}"`);
  return patch;
}

afterEach(() => {
  globalThis.fetch = realFetch;
  while (roots.length > 0) {
    const entry = roots.pop();
    if (!entry) break;
    act(() => entry.root.unmount());
    entry.container.remove();
  }
});

describe('DataTable inline quick editing', () => {
  it('adds a column and a row through the visible quick actions', () => {
    const calls: Record<string, unknown>[] = [];
    const props: DataTableProps = JSON.parse(JSON.stringify(BLOCK_REGISTRY.DataTable.defaultProps));
    const block = { id: 'table-1', type: 'DataTable' as const, props };
    const container = mount(
      <DataTableBlock
        block={block}
        isSelected
        onUpdateProps={(patch) => calls.push(patch as Record<string, unknown>)}
        previewMode={false}
      />,
    );

    act(() => findButton(container, '加一列').click());
    const columnPatch = findLastPatchWith(calls, 'columns');
    expect(columnPatch.columns).toHaveLength(props.columns.length + 1);

    act(() => findButton(container, '加一行').click());
    const rowPatch = findLastPatchWith(calls, 'rows');
    expect(rowPatch.rows).toHaveLength(props.rows.length + 1);
  });

  it('keeps each row add/remove as one undoable patch with a single onUpdateProps call', () => {
    const calls: Record<string, unknown>[] = [];
    const props: DataTableProps = JSON.parse(JSON.stringify(BLOCK_REGISTRY.DataTable.defaultProps));
    const block = { id: 'table-undo', type: 'DataTable' as const, props };
    const container = mount(
      <DataTableBlock
        block={block}
        isSelected
        onUpdateProps={(patch) => calls.push(patch as Record<string, unknown>)}
        previewMode={false}
      />,
    );

    act(() => findButton(container, '加一行').click());
    expect(calls).toHaveLength(1);
    const addPatch = calls[0] as { rows: unknown[]; total?: number };
    expect(addPatch.rows).toHaveLength(props.rows.length + 1);
    expect(addPatch.total).toBe((props.total ?? 0) + 1);

    const removeButton = container.querySelector<HTMLButtonElement>('button[title="删除此行"]');
    expect(removeButton).not.toBeNull();
    act(() => removeButton?.click());
    expect(calls).toHaveLength(2);
    const removePatch = calls[1] as { rows: unknown[]; total?: number };
    expect(removePatch.rows).toHaveLength(props.rows.length - 1);
    expect(removePatch.total).toBe((props.total ?? 1) - 1);
  });

  it('omits total from the row patch when the table has no explicit total', () => {
    const calls: Record<string, unknown>[] = [];
    const props: DataTableProps = JSON.parse(JSON.stringify(BLOCK_REGISTRY.DataTable.defaultProps));
    props.total = undefined;
    const block = { id: 'table-no-total', type: 'DataTable' as const, props };
    const container = mount(
      <DataTableBlock
        block={block}
        isSelected
        onUpdateProps={(patch) => calls.push(patch as Record<string, unknown>)}
        previewMode={false}
      />,
    );

    act(() => findButton(container, '加一行').click());
    expect(calls).toHaveLength(1);
    expect('total' in calls[0]!).toBe(false);
  });

  it('hides column quick actions unless the block is selected outside preview', () => {
    const props: DataTableProps = JSON.parse(JSON.stringify(BLOCK_REGISTRY.DataTable.defaultProps));
    const block = { id: 'table-2', type: 'DataTable' as const, props };
    const container = mount(
      <DataTableBlock
        block={block}
        isSelected={false}
        onUpdateProps={() => undefined}
        previewMode={false}
      />,
    );
    expect(() => findButton(container, '加一列')).toThrow();
    expect(container.querySelectorAll('button[title="左移一列"]')).toHaveLength(0);
  });

  it('moves and removes columns, and commits double-clicked cell text', () => {
    const calls: Record<string, unknown>[] = [];
    const props: DataTableProps = JSON.parse(JSON.stringify(BLOCK_REGISTRY.DataTable.defaultProps));
    const block = { id: 'table-3', type: 'DataTable' as const, props };
    const container = mount(
      <DataTableBlock
        block={block}
        isSelected
        onUpdateProps={(patch) => calls.push(patch as Record<string, unknown>)}
        previewMode={false}
      />,
    );

    const moveButtons = container.querySelectorAll<HTMLButtonElement>('button[title="左移一列"]');
    expect(moveButtons.length).toBe(props.columns.length);
    act(() => moveButtons[1]?.click());
    const moved = findLastPatchWith(calls, 'columns').columns as { id: string }[];
    expect(moved[0]?.id).toBe(props.columns[1]?.id);

    const deleteButtons = container.querySelectorAll<HTMLButtonElement>('button[title="删除此列"]');
    act(() => deleteButtons[0]?.click());
    const removed = findLastPatchWith(calls, 'columns').columns as { id: string }[];
    expect(removed.length).toBe(props.columns.length - 1);

    const cell = [...container.querySelectorAll('td')].find((node) =>
      node.textContent?.includes('总馆物资补给车'),
    );
    expect(cell).toBeTruthy();
    if (!cell) return;
    act(() => {
      cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    const input = cell.querySelector('input');
    expect(input).toBeTruthy();
    if (!input) return;

    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
      setValue?.call(input, '总馆东线补给车');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });

    const rowsPatch = findLastPatchWith(calls, 'rows').rows as { cells: Record<string, unknown> }[];
    expect(rowsPatch.some((row) => row.cells.name === '总馆东线补给车')).toBe(true);
  });
});

describe('FormSection inline quick editing', () => {
  it('adds and deletes fields when selected', () => {
    const calls: Record<string, unknown>[] = [];
    const props: FormSectionProps = JSON.parse(JSON.stringify(BLOCK_REGISTRY.FormSection.defaultProps));
    const block = { id: 'form-1', type: 'FormSection' as const, props };
    const container = mount(
      <FormSectionBlock
        block={block}
        isSelected
        onUpdateProps={(patch) => calls.push(patch as Record<string, unknown>)}
        previewMode={false}
      />,
    );

    act(() => findButton(container, '+ 加字段').click());
    const added = findLastPatchWith(calls, 'fields').fields as unknown[];
    expect(added).toHaveLength(props.fields.length + 1);

    const deletes = container.querySelectorAll<HTMLButtonElement>('button[title="删除字段"]');
    expect(deletes.length).toBe(props.fields.length);
    act(() => deletes[0]?.click());
    const removed = findLastPatchWith(calls, 'fields').fields as unknown[];
    expect(removed).toHaveLength(props.fields.length - 1);
  });

  it('keeps field management hidden while in preview mode', () => {
    const props: FormSectionProps = JSON.parse(JSON.stringify(BLOCK_REGISTRY.FormSection.defaultProps));
    const block = { id: 'form-2', type: 'FormSection' as const, props };
    const container = mount(
      <FormSectionBlock
        block={block}
        isSelected
        onUpdateProps={() => undefined}
        previewMode
      />,
    );
    expect(container.querySelectorAll('button[title="删除字段"]')).toHaveLength(0);
    expect(() => findButton(container, '+ 加字段')).toThrow();
  });
});

describe('StatusTabs switching', () => {
  it('leaves the configured tab unchanged when clicking it on the editing canvas', () => {
    const calls: Record<string, unknown>[] = [];
    const block = {
      id: 'tabs-1',
      type: 'StatusTabs' as const,
      props: JSON.parse(JSON.stringify(BLOCK_REGISTRY.StatusTabs.defaultProps)),
    };
    const container = mount(
      <StatusTabsBlock
        block={block}
        isSelected={false}
        onUpdateProps={(patch) => calls.push(patch as Record<string, unknown>)}
        previewMode={false}
      />,
    );
    act(() => findButton(container, '已确认班次').click());
    expect(calls).toEqual([]);
  });
});

describe('FreeHtmlBlock file mode', () => {
  it('fetches the html block through the API and refetches when refreshKey changes', async () => {
    const calls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      return {
        ok: true,
        status: 200,
        text: async () => `<div class="banner">HTML 片段 ${url.includes("v=2") ? "已更新" : "初始"}</div>`,
      } as unknown as Response;
    }) as unknown as typeof fetch;

    const block = createBlock('FreeHtmlBlock', { mode: 'file', filename: 'custom-banner.html' });
    const container = mount(
      <FreeHtmlBlock
        block={block}
        isSelected={false}
        onUpdateProps={() => undefined}
        previewMode={false}
        refreshKey={1}
      />,
    );
    const host = container.firstElementChild as HTMLElement;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(calls[0]).toContain('/api/html-blocks/custom-banner.html');
    expect(calls[0]).toContain('v=1');
    expect(host.shadowRoot?.textContent).toContain('HTML 片段 初始');

    const entry = roots.at(-1);
    await act(async () => {
      entry?.root.render(
        <FreeHtmlBlock
          block={block}
          isSelected={false}
          onUpdateProps={() => undefined}
          previewMode={false}
          refreshKey={2}
        />,
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain('v=2');
    expect(host.shadowRoot?.textContent).toContain('HTML 片段 已更新');
  });

  it('renders inline html inside an isolated shadow root', () => {
    const block = {
      id: 'free-inline',
      type: 'FreeHtmlBlock' as const,
      props: JSON.parse(JSON.stringify(BLOCK_REGISTRY.FreeHtmlBlock.defaultProps)),
    };
    const container = mount(
      <FreeHtmlBlock block={block} isSelected={false} onUpdateProps={() => undefined} previewMode={false} />,
    );
    const host = container.firstElementChild as HTMLElement;
    expect(host.shadowRoot).not.toBeNull();
    expect(host.shadowRoot?.textContent).toContain('周末班次调整');
  });

  it('RV-05 全屏预览里非沙箱积木放开脚本，沙箱积木保持全禁', () => {
    const base = JSON.parse(JSON.stringify(BLOCK_REGISTRY.FreeHtmlBlock.defaultProps)) as Record<string, unknown>;
    const html = '<button onclick="this.textContent=\'已点击\'">点我</button>';
    const render = (sandboxed: boolean) => {
      const container = mount(
        <PreviewContext.Provider value={{ sessionId: Symbol('preview'), pageId: 'p', draft: {} as never, blocks: [], editCopy: false }}>
          <FreeHtmlBlock
            block={{ id: sandboxed ? 'free-safe' : 'free-own', type: 'FreeHtmlBlock' as const, props: { ...base, mode: 'inline', html, sandboxed } }}
            isSelected={false}
            onUpdateProps={() => undefined}
            previewMode
          />
        </PreviewContext.Provider>,
      );
      return container.firstElementChild?.shadowRoot?.querySelector('iframe') as HTMLIFrameElement;
    };
    const own = render(false);
    expect(own.getAttribute('sandbox')).toBe('allow-scripts');
    expect(own.srcdoc).toContain("script-src 'unsafe-inline'");
    expect(own.srcdoc).toContain(html);
    expect(own.srcdoc).toContain("source:'fk-free-html'");

    const safe = render(true);
    expect(safe.getAttribute('sandbox')).toBe('');
    expect(safe.srcdoc).not.toContain('script-src');
  });

  it('BUG-016 空白内联 HTML 在编辑态渲染虚线占位卡片，预览态不渲染', () => {
    const base = JSON.parse(JSON.stringify(BLOCK_REGISTRY.FreeHtmlBlock.defaultProps)) as Record<string, unknown>;
    const editContainer = mount(
      <FreeHtmlBlock
        block={{ id: 'free-empty', type: 'FreeHtmlBlock' as const, props: { ...base, mode: 'inline', html: '  \n ' } }}
        isSelected={false}
        onUpdateProps={() => undefined}
        previewMode={false}
      />,
    );
    const placeholder = editContainer.querySelector<HTMLElement>('[data-testid="free-html-empty"]');
    expect(placeholder).not.toBeNull();
    expect(placeholder?.className).toContain('border-dashed');
    expect(placeholder?.textContent).toContain('HTML');
    expect(editContainer.firstElementChild?.shadowRoot ?? null).toBeNull();

    const previewContainer = mount(
      <FreeHtmlBlock
        block={{ id: 'free-empty', type: 'FreeHtmlBlock' as const, props: { ...base, mode: 'inline', html: '' } }}
        isSelected={false}
        onUpdateProps={() => undefined}
        previewMode
      />,
    );
    expect(previewContainer.firstElementChild).toBeNull();
  });
});
