import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { createDefaultAppShell } from '@fk/shared';
import type { AppShellSchema } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../shellApi', () => ({
  fetchAppShell: vi.fn(),
  putAppShell: vi.fn(async (shell: unknown) => shell),
}));

import { flushShellSave, useShellStore } from '../../store/shellStore';
import { ShellConfigPanel } from '../ShellConfigPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function fixture(): AppShellSchema {
  const shell = createDefaultAppShell();
  shell.header.title = '原型工作台';
  shell.sidebar.items = [{ id: 'nav-a', label: '账号归属与分摊', pageId: 'page-a' }];
  return shell;
}

const PAGES = [
  { id: 'page-a', title: '账号归属与分摊' },
  { id: 'page-b', title: '费用规则' },
];

let container: HTMLDivElement;
let root: Root;

async function click(element: Element | null | undefined) {
  if (!element) throw new Error('element not found');
  await act(async () => {
    (element as HTMLElement).click();
  });
}

async function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  await act(async () => {
    input.focus();
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function blur(input: HTMLElement) {
  await act(async () => {
    input.blur();
  });
}

async function selectOption(select: HTMLSelectElement, value: string) {
  await act(async () => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

beforeEach(async () => {
  useShellStore.setState({
    appShell: fixture(),
    activePageId: 'page-a',
    loading: false,
    loadError: null,
    saveStatus: 'idle',
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root.render(<ShellConfigPanel pages={PAGES} />);
  });
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  await flushShellSave();
  container.remove();
  document.body.innerHTML = '';
});

describe('ShellConfigPanel 顶栏配置', () => {
  it('切换顶栏显隐并修改全局标题', async () => {
    const checkbox = container.querySelector('[data-testid="shell-header-visible"]') as HTMLInputElement | null;
    expect(checkbox?.checked).toBe(true);
    await click(checkbox);
    expect(useShellStore.getState().appShell.header.visible).toBe(false);

    const titleInput = container.querySelector('[data-testid="shell-header-title-input"]') as HTMLInputElement | null;
    if (!titleInput) throw new Error('title input not found');
    await typeInto(titleInput, '费用管理原型');
    await blur(titleInput);
    expect(useShellStore.getState().appShell.header.title).toBe('费用管理原型');
  });
});

describe('ShellConfigPanel 侧边栏菜单', () => {
  it('新增菜单项默认绑定首个页面，可改名并切换绑定 pageId', async () => {
    await click(container.querySelector('[data-testid="shell-nav-add"]'));
    const items = useShellStore.getState().appShell.sidebar.items;
    expect(items).toHaveLength(2);
    const added = items[1]!;
    expect(added.pageId).toBe('page-a');

    const labelInput = container.querySelector(
      `[data-testid="shell-nav-label-${added.id}"]`,
    ) as HTMLInputElement | null;
    if (!labelInput) throw new Error('label input not found');
    await typeInto(labelInput, '费用明细');
    await blur(labelInput);
    expect(useShellStore.getState().appShell.sidebar.items[1]!.label).toBe('费用明细');

    const pageSelect = container.querySelector(
      `[data-testid="shell-nav-page-${added.id}"]`,
    ) as HTMLSelectElement | null;
    if (!pageSelect) throw new Error('page select not found');
    await selectOption(pageSelect, 'page-b');
    expect(useShellStore.getState().appShell.sidebar.items[1]!.pageId).toBe('page-b');
  });

  it('删除菜单项后从侧边栏移除', async () => {
    await click(container.querySelector('[data-testid="shell-nav-remove-nav-a"]'));
    expect(useShellStore.getState().appShell.sidebar.items).toHaveLength(0);
  });
});

describe('ShellConfigPanel 子页面容器', () => {
  it('切换自定义尺寸、修改宽高并可重置为撑满', async () => {
    await click(container.querySelector('[data-testid="shell-slot-mode-custom"]'));
    expect(useShellStore.getState().appShell.contentSlot.mode).toBe('custom');
    const initialWidth = useShellStore.getState().appShell.contentSlot.width;
    expect(initialWidth).toBe(1152);

    const widthInput = container.querySelector('[data-testid="shell-slot-width"]') as HTMLInputElement | null;
    if (!widthInput) throw new Error('width input not found');
    await typeInto(widthInput, '1000');
    await blur(widthInput);
    expect(useShellStore.getState().appShell.contentSlot.width).toBe(1000);

    const heightInput = container.querySelector('[data-testid="shell-slot-height"]') as HTMLInputElement | null;
    if (!heightInput) throw new Error('height input not found');
    await typeInto(heightInput, '640');
    await blur(heightInput);
    expect(useShellStore.getState().appShell.contentSlot.height).toBe(640);

    await click(container.querySelector('[data-testid="shell-slot-mode-fill"]'));
    const slot = useShellStore.getState().appShell.contentSlot;
    expect(slot.mode).toBe('fill');
    expect(slot.width).toBeUndefined();
    expect(slot.height).toBeUndefined();
  });
});
