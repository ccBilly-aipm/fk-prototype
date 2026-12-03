import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultAppShell } from '@fk/shared';
import type { BlockNode, PageDocument, SiteTreeSchema } from '@fk/shared';
import { FullscreenPreview } from '../features/preview/FullscreenPreview';
import { changedPreviewPages, usePreviewStore } from '../store/previewStore';
import { useSiteTreeStore } from '../store/siteTreeStore';
import { useEditorStore } from '../store/editorStore';
import { resolveInteractionRule } from './previewActions';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const blocks: BlockNode[] = [
  { id: 'header', type: 'PageHeader', props: {
    title: 'Accounts', breadcrumb: [], actions: [
      { id: 'open', label: 'Add account', binding: { action: 'open-drawer', payload: { drawerBlockId: 'drawer' } } },
      { id: 'confirm', label: 'Confirm only', binding: { action: 'open-modal', payload: { modalBlockId: 'confirm-modal' } } },
      { id: 'other-page', label: 'Open other page', binding: { action: 'navigate-page', payload: { pageId: 'other' } } },
    ],
  } },
  { id: 'tabs', type: 'StatusTabs', props: {
    activeTabId: 'tab-all', tabs: [
      { id: 'tab-all', label: 'All', count: 100 },
      { id: 'tab-pending', label: 'Pending' },
      { id: 'tab-done', label: 'Done' },
    ], actions: [{ id: 'sync', label: 'Sync accounts' }],
  } },
  { id: 'filter', type: 'FilterBar', props: {
    items: [
      { id: 'f-keyword', label: 'Search', placeholder: 'Keyword', controlType: 'input' },
      { id: 'department', label: 'Department', columnKey: 'org', controlType: 'select',
        options: [{ value: 'ny', label: 'New York' }, { value: 'hk', label: 'Hong Kong' }] },
    ],
  } },
  { id: 'table', type: 'DataTable', props: {
    columns: [
      { id: 'c1', key: 'name', title: 'Name', type: 'text' },
      { id: 'c2', key: 'org', title: 'Department', type: 'text' },
      { id: 'c3', key: 'status', title: 'Status', type: 'status' },
      { id: 'c4', key: 'actions', title: 'Actions', type: 'action', actions: ['Edit', 'Inspect'] },
    ],
    rows: [
      { id: 'row-a', cells: { name: 'Alice', org: 'New York', status: 'pending' } },
      { id: 'row-b', cells: { name: 'Bob', org: 'Hong Kong', status: 'done' } },
    ],
    total: 100,
  } },
  { id: 'drawer', type: 'modal-drawer', hidden: true, props: {
    mode: 'drawer', title: 'Edit account', triggerLabel: 'Edit form',
    fields: [{ id: 'field-name', label: 'Full name', required: true, controlType: 'input' }],
    submit: { kind: 'write-row', tableId: 'table', fieldMap: { 'field-name': 'name' }, message: 'Account updated' },
  } },
  { id: 'confirm-modal', type: 'modal-drawer', hidden: true, props: {
    mode: 'modal', title: 'Confirm', triggerLabel: 'Confirm',
    submit: { kind: 'toast', message: 'Confirmed without an update' },
  } },
];

const tree: SiteTreeSchema = {
  nodes: [
    { id: 'shell-export', kind: 'block', refId: 'export-legacy', label: 'Export' },
    { id: 'page', kind: 'page', refId: 'accounts', label: 'Accounts', children: [
      { id: 'grid', kind: 'block', refId: 'table', label: 'Table' },
      { id: 'tab', kind: 'tab', refId: 'tab-pending', label: 'Pending' },
      { id: 'edit-drawer', kind: 'overlay', refId: 'drawer', label: 'Drawer' },
    ] },
  ],
  interactions: [
    { id: 'rule-download', sourceNodeId: 'shell-export', trigger: 'click', action: 'download-excel',
      payload: { templateAssetPath: 'assets/excel/list.csv', fileName: 'Report.xlsx' } },
    { id: 'rule-edit', sourceNodeId: 'grid', trigger: 'click', action: 'open-drawer', targetNodeId: 'edit-drawer',
      payload: { sourceActionId: 'Edit' } },
    { id: 'rule-tab', sourceNodeId: 'tab', trigger: 'click', action: 'switch-tab', targetNodeId: 'tab' },
  ],
};

const doc: PageDocument = {
  id: 'accounts', title: 'Accounts', breadcrumb: [], activeVariantId: 'v1', updatedAt: '2026-12-03',
  variants: [{ id: 'v1', name: 'Default', blocks }],
};

let host: HTMLDivElement;
let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;

function button(label: string) {
  const match = [...document.querySelectorAll('button')].find((node) => node.textContent?.trim() === label);
  if (!match) throw new Error(`Missing button ${label}`);
  return match;
}

function rows() {
  return [...host.querySelectorAll('tbody tr')].filter((row) => row.children.length > 1)
    .map((row) => row.firstElementChild?.textContent);
}

function type(selector: string, value: string) {
  const input = document.querySelector<HTMLInputElement>(selector)!;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setValue.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function click(label: string) {
  act(() => button(label).click());
}

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  const shell = createDefaultAppShell();
  shell.header.actions = [
    { id: 'header-btn-7', actionId: 'export-legacy', label: 'Export' },
    { id: 'share', label: 'Share' },
  ];
  useSiteTreeStore.setState({ siteTree: tree });
  useEditorStore.setState({ currentPage: doc });
  usePreviewStore.getState().start(doc, doc.activeVariantId, { shell, tree });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<FullscreenPreview initialWidth={1280} onExit={() => undefined} />));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  usePreviewStore.getState().close();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('R26 prototype actions', () => {
  it('matches a legacy alias and a direct rule ID, and scopes block rules to page, trigger and button', () => {
    expect(resolveInteractionRule(tree, 'accounts', { control: { id: 'header-btn-7', actionId: 'export-legacy', label: '' } })?.id)
      .toBe('rule-download');
    expect(resolveInteractionRule(tree, 'accounts', { control: { id: 'new', actionId: 'rule-download', label: '' } })?.id)
      .toBe('rule-download');
    const event = { control: { id: 'edit', label: 'Edit' }, blockId: 'table' };
    expect(resolveInteractionRule(tree, 'accounts', event)?.id).toBe('rule-edit');
    expect(resolveInteractionRule(tree, 'other', event)).toBeUndefined();
    expect(resolveInteractionRule(tree, 'accounts', { ...event, trigger: 'hover' })).toBeUndefined();
  });

  it('applies keyword and dropdown on query, synchronizes tab totals, and resets to all rows', () => {
    expect(rows()).toEqual(['Alice', 'Bob']);
    expect(host.textContent).toContain('共 2 条');
    type('[placeholder=Keyword]', 'ali');
    expect(rows()).toEqual(['Alice', 'Bob']);
    click('查询');
    expect(rows()).toEqual(['Alice']);
    expect(host.textContent).toContain('All（1）');
    expect(host.textContent).toContain('Done（0）');
    const select = host.querySelector<HTMLSelectElement>('main select')!;
    act(() => {
      select.value = 'hk';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    click('查询');
    expect(rows()).toEqual([]);
    click('重置');
    expect(rows()).toEqual(['Alice', 'Bob']);
    click('Pending（1）');
    expect(rows()).toEqual(['Alice']);
    expect(button('Pending（1）').getAttribute('aria-selected')).toBe('true');
    expect(host.textContent).toContain('共 1 条');
    expect(host.textContent).toContain('All（2）');
    click('重置');
    expect(rows()).toEqual(['Alice', 'Bob']);
    expect(host.textContent).toContain('共 2 条');
    expect(button('All（2）').getAttribute('aria-selected')).toBe('true');
  });

  it('resets to the configured tab when the group has no All tab', () => {
    const custom = structuredClone(doc);
    const tabs = custom.variants[0]!.blocks.find((block) => block.type === 'StatusTabs')!;
    tabs.props.tabs = tabs.props.tabs.filter(({ id }) => id !== 'tab-all');
    tabs.props.activeTabId = 'tab-pending';
    act(() => {
      usePreviewStore.getState().close();
      usePreviewStore.getState().start(custom, custom.activeVariantId, { shell: createDefaultAppShell(), tree });
    });
    click('Done（1）');
    expect(button('Done（1）').getAttribute('aria-selected')).toBe('true');
    click('重置');
    expect(button('Pending（1）').getAttribute('aria-selected')).toBe('true');
    expect(button('Done（1）').getAttribute('aria-selected')).toBe('false');
  });

  it('shows popup feedback, saves edited and new rows in memory, and leaves the page JSON clean', async () => {
    const original = JSON.stringify(doc);
    click('Inspect');
    expect(document.querySelector('[role=status]')?.textContent).toContain('Inspect');
    click('Edit');
    expect(document.querySelector<HTMLInputElement>('[aria-label="Full name"]')?.value).toBe('Alice');
    type('[aria-label="Full name"]', '');
    click('确定');
    expect(document.querySelector('[role=dialog]')).not.toBeNull();
    expect(document.querySelector('[role=alert]')?.textContent).toContain('Full name');
    type('[aria-label="Full name"]', 'Alicia');
    click('确定');
    expect(rows()).toEqual(['Alicia', 'Bob']);
    expect(document.querySelector('[role=status]')?.textContent).toBe('Account updated');
    click('Add account');
    type('[aria-label="Full name"]', 'Chris');
    click('确定');
    expect(rows()).toEqual(['Alicia', 'Bob', 'Chris']);
    click('Confirm only');
    click('确定');
    expect(document.querySelector('[role=status]')?.textContent).toBe('Confirmed without an update');
    click('Done（1）');
    const session = usePreviewStore.getState().session!;
    expect(changedPreviewPages(session)).toHaveLength(1);
    expect(JSON.stringify(session.pages.get('accounts')?.draft.doc)).toEqual(original);
    expect(JSON.stringify(useEditorStore.getState().currentPage)).toEqual(original);
    expect(fetchMock).not.toHaveBeenCalled();
    act(() => usePreviewStore.getState().reset());
    expect(rows()).toEqual(['Alice', 'Bob']);
  });

  it('shows a default top bar toast and handles an actionId-bound download', async () => {
    click('Share');
    expect(document.querySelector('[role=status]')?.textContent).toContain('Share');
    const blob = new Blob(['header']);
    fetchMock.mockResolvedValue({ ok: true, blob: async () => blob });
    const objectUrl = vi.fn(() => 'blob:test');
    const createObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: objectUrl });
    const anchor = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      await act(async () => button('Export').click());
      expect(fetchMock).toHaveBeenCalledWith('/api/workspace/assets/excel/list.csv');
      expect(objectUrl).toHaveBeenCalledWith(blob);
      expect((anchor.mock.contexts[0] as HTMLAnchorElement | undefined)?.download).toBe('Report.csv');
      expect(document.querySelector('[role=status]')?.textContent).toContain('Report.csv');
    } finally {
      if (createObjectURL) Object.defineProperty(URL, 'createObjectURL', createObjectURL);
      else Reflect.deleteProperty(URL, 'createObjectURL');
    }
  });

  it('navigates from the page header within the preview session', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ...doc, id: 'other', title: 'Other' }) });
    await act(async () => button('Open other page').click());
    expect(usePreviewStore.getState().session?.pageId).toBe('other');
    expect(useEditorStore.getState().currentPage?.id).toBe('accounts');
  });
});
