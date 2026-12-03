import { createDefaultAppShell } from '@fk/shared';
import type { AppShellSchema, NavItem } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../shellApi', () => ({
  fetchAppShell: vi.fn(),
  putAppShell: vi.fn(),
}));

import { fetchAppShell, putAppShell } from '../shellApi';
import {
  SHELL_SAVE_DELAY_MS,
  defaultContentSlotSize,
  flushShellSave,
  hasPendingShellSave,
  resolveActiveNavId,
  resolveHeaderTitle,
  useShellStore,
} from '../../store/shellStore';

function shellWithNav(): AppShellSchema {
  const shell = createDefaultAppShell();
  shell.header.title = '原型工作台';
  shell.sidebar.items = [
    { id: 'nav-a', label: '账号归属与分摊', pageId: 'page-a' },
    {
      id: 'nav-b',
      label: '费用规则',
      pageId: 'page-b',
      children: [{ id: 'nav-b1', label: '分摊规则', pageId: 'page-b' }],
    },
  ];
  shell.pageOverrides = { 'page-a': { headerTitle: '账号归属 · 11 月', activeNavId: 'nav-a' } };
  return shell;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.clearAllTimers();
  vi.mocked(fetchAppShell).mockReset();
  vi.mocked(putAppShell).mockReset().mockImplementation(async (shell) => shell);
  useShellStore.setState({
    appShell: createDefaultAppShell(),
    activePageId: '',
    loading: false,
    loadError: null,
    saveStatus: 'idle',
  });
  await flushShellSave();
  vi.mocked(putAppShell).mockClear();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('shellStore 侧边栏与视口', () => {
  it('折叠/展开侧边栏，且不可折叠时忽略操作', () => {
    useShellStore.setState({ appShell: shellWithNav() });
    expect(useShellStore.getState().appShell.sidebar.collapsed).toBe(false);

    useShellStore.getState().toggleSidebar();
    expect(useShellStore.getState().appShell.sidebar.collapsed).toBe(true);

    useShellStore.getState().toggleSidebar();
    expect(useShellStore.getState().appShell.sidebar.collapsed).toBe(false);

    const fixed = shellWithNav();
    fixed.sidebar.collapsible = false;
    useShellStore.setState({ appShell: fixed });
    useShellStore.getState().toggleSidebar();
    expect(useShellStore.getState().appShell.sidebar.collapsed).toBe(false);
  });

  it('切换视口预设与自定义尺寸', () => {
    useShellStore.getState().setViewportPreset('1280x800');
    expect(useShellStore.getState().appShell.viewport).toEqual({
      preset: '1280x800',
      width: 1280,
      height: 800,
    });

    useShellStore.getState().setViewportPreset('custom', { width: 1024, height: 768 });
    expect(useShellStore.getState().appShell.viewport).toEqual({
      preset: 'custom',
      width: 1024,
      height: 768,
    });
  });
});

describe('shellStore 页面微调与菜单', () => {
  it('覆盖页面顶栏标题与高亮菜单项', () => {
    useShellStore.setState({ appShell: shellWithNav(), activePageId: 'page-a' });
    expect(resolveHeaderTitle(useShellStore.getState().appShell, 'page-a')).toBe('账号归属 · 11 月');
    expect(resolveActiveNavId(useShellStore.getState().appShell, 'page-a')).toBe('nav-a');

    useShellStore.getState().updatePageOverride('page-a', { headerTitle: '账号归属与分摊 · 12 月' });
    expect(resolveHeaderTitle(useShellStore.getState().appShell, 'page-a')).toBe('账号归属与分摊 · 12 月');

    useShellStore.getState().updatePageOverride('page-a', { headerTitle: undefined });
    expect(resolveHeaderTitle(useShellStore.getState().appShell, 'page-a')).toBe('原型工作台');

    expect(resolveActiveNavId(useShellStore.getState().appShell, 'page-b')).toBe('nav-b');
    useShellStore.getState().updatePageOverride('page-b', { activeNavId: 'nav-b1' });
    expect(resolveActiveNavId(useShellStore.getState().appShell, 'page-b')).toBe('nav-b1');
  });

  it('增删改菜单项并支持嵌套', () => {
    useShellStore.setState({ appShell: shellWithNav() });
    const add = (item: NavItem, parentId?: string) => useShellStore.getState().addNavItem(item, parentId);

    add({ id: 'nav-new', label: '新增页面', pageId: 'page-c' });
    add({ id: 'nav-new-child', label: '子页面', pageId: 'page-c' }, 'nav-new');
    add({ id: 'nav-orphan', label: '孤儿', pageId: 'page-c' }, 'missing');

    let items = useShellStore.getState().appShell.sidebar.items;
    expect(items.some((item) => item.id === 'nav-orphan')).toBe(false);
    const added = items.find((item) => item.id === 'nav-new');
    expect(added?.children?.map((child) => child.id)).toEqual(['nav-new-child']);

    useShellStore.getState().updateNavItem('nav-new-child', { label: '子页面改', pageId: 'page-d' });
    const child = useShellStore
      .getState()
      .appShell.sidebar.items.find((item) => item.id === 'nav-new')
      ?.children?.find((node) => node.id === 'nav-new-child');
    expect(child).toMatchObject({ label: '子页面改', pageId: 'page-d' });

    useShellStore.getState().removeNavItem('nav-new');
    items = useShellStore.getState().appShell.sidebar.items;
    expect(items.some((item) => item.id === 'nav-new')).toBe(false);
  });
});

describe('shellStore 子容器', () => {
  it('撑满与自定义尺寸之间切换，重置时清除宽高', () => {
    const shell = shellWithNav();
    useShellStore.setState({ appShell: shell });
    expect(useShellStore.getState().appShell.contentSlot.mode).toBe('fill');

    const expected = defaultContentSlotSize(shell);
    useShellStore.getState().setContentSlotMode('custom');
    expect(useShellStore.getState().appShell.contentSlot).toEqual({
      mode: 'custom',
      width: expected.width,
      height: expected.height,
      padding: 24,
    });
    expect(expected).toEqual({ width: 1152, height: 796 });

    useShellStore.getState().setContentSlotMode('custom', { width: 900, height: 600 });
    expect(useShellStore.getState().appShell.contentSlot.width).toBe(900);
    expect(useShellStore.getState().appShell.contentSlot.height).toBe(600);

    useShellStore.getState().setContentSlotMode('fill');
    const fill = useShellStore.getState().appShell.contentSlot;
    expect(fill.mode).toBe('fill');
    expect(fill.width).toBeUndefined();
    expect(fill.height).toBeUndefined();
  });
});

describe('shellStore 持久化', () => {
  it('多次改动防抖合并为一次 PUT，flush 立即落盘', async () => {
    useShellStore.setState({ appShell: shellWithNav() });
    useShellStore.getState().toggleSidebar();
    useShellStore.getState().setHeaderTitle('改了标题');
    useShellStore.getState().setContentSlotMode('custom', { width: 800, height: 500 });
    expect(putAppShell).not.toHaveBeenCalled();
    expect(hasPendingShellSave()).toBe(true);

    vi.advanceTimersByTime(SHELL_SAVE_DELAY_MS);
    await settle();

    expect(putAppShell).toHaveBeenCalledTimes(1);
    const sent = vi.mocked(putAppShell).mock.calls[0]![0];
    expect(sent.sidebar.collapsed).toBe(true);
    expect(sent.header.title).toBe('改了标题');
    expect(sent.contentSlot).toMatchObject({ mode: 'custom', width: 800, height: 500 });
    expect(useShellStore.getState().saveStatus).toBe('saved');
    expect(hasPendingShellSave()).toBe(false);
    expect(await useShellStore.getState().flushAppShellSave()).toBe(true);
    expect(putAppShell).toHaveBeenCalledTimes(1);
  });

  it('BUG-018 applyShellSnapshot 用模板快照覆盖壳层并立即落盘，未提供的部分保留', async () => {
    useShellStore.setState({ appShell: shellWithNav() });
    const header = { ...shellWithNav().header, title: '模板壳层标题' };
    const viewport = { preset: '1280x800' as const, width: 1280, height: 800 };

    expect(await useShellStore.getState().applyShellSnapshot({ header, viewport })).toBe(true);
    expect(putAppShell).toHaveBeenCalledTimes(1);
    const sent = vi.mocked(putAppShell).mock.calls[0]![0];
    expect(sent.header.title).toBe('模板壳层标题');
    expect(sent.viewport).toEqual(viewport);
    // 未提供 sidebar：沿用当前菜单
    expect(sent.sidebar.items.map((item) => item.id)).toEqual(['nav-a', 'nav-b']);
    expect(useShellStore.getState().appShell.header.title).toBe('模板壳层标题');
    expect(hasPendingShellSave()).toBe(false);

    vi.mocked(putAppShell).mockRejectedValueOnce(new Error('server down'));
    expect(await useShellStore.getState().applyShellSnapshot({ header })).toBe(false);
    expect(hasPendingShellSave()).toBe(true);
  });

  it('保存失败保留待落盘状态并可重试', async () => {
    vi.mocked(putAppShell).mockRejectedValueOnce(new Error('server down'));
    useShellStore.getState().setHeaderTitle('保存失败标题');

    vi.advanceTimersByTime(SHELL_SAVE_DELAY_MS);
    await settle();
    expect(useShellStore.getState().saveStatus).toBe('error');
    expect(hasPendingShellSave()).toBe(true);

    expect(await useShellStore.getState().flushAppShellSave()).toBe(true);
    expect(useShellStore.getState().saveStatus).toBe('saved');
    expect(hasPendingShellSave()).toBe(false);
    expect(putAppShell).toHaveBeenCalledTimes(2);
  });

  it('loadAppShell 拉取壳层并回填首个菜单 pageId', async () => {
    vi.mocked(fetchAppShell).mockResolvedValue(shellWithNav());
    await useShellStore.getState().loadAppShell();

    expect(fetchAppShell).toHaveBeenCalledTimes(1);
    expect(useShellStore.getState().loading).toBe(false);
    expect(useShellStore.getState().loadError).toBeNull();
    expect(useShellStore.getState().appShell.header.title).toBe('原型工作台');
    expect(useShellStore.getState().activePageId).toBe('page-a');
  });

  it('loadAppShell 失败时保留默认壳层并记录错误', async () => {
    vi.mocked(fetchAppShell).mockRejectedValue(new Error('boom'));
    await useShellStore.getState().loadAppShell();

    expect(useShellStore.getState().loading).toBe(false);
    expect(useShellStore.getState().loadError).toContain('boom');
    expect(useShellStore.getState().appShell.sidebar.items).toEqual([]);
  });

  it('切换 activePageId 属于视图状态，不触发落盘', async () => {
    useShellStore.setState({ appShell: shellWithNav() });
    useShellStore.getState().setActivePage('page-b');
    expect(useShellStore.getState().activePageId).toBe('page-b');

    vi.advanceTimersByTime(SHELL_SAVE_DELAY_MS);
    await settle();
    expect(putAppShell).not.toHaveBeenCalled();
  });
});
