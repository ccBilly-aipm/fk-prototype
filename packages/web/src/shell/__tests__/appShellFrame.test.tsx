import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { createDefaultAppShell } from '@fk/shared';
import type { AppShellHeaderAction, AppShellSchema } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

vi.mock('../shellApi', () => ({
  fetchAppShell: vi.fn(),
  putAppShell: vi.fn(async (shell: unknown) => shell),
}));

import { flushShellSave, useShellStore } from '../../store/shellStore';
import { AppShellFrame } from '../AppShellFrame';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function fixture(): AppShellSchema {
  const shell = createDefaultAppShell();
  shell.viewport = { preset: '1440x900', width: 1440, height: 900 };
  shell.header = {
    visible: true,
    height: 56,
    title: '原型工作台',
    actions: [
      { id: 'act-back', label: '返回工作台' },
      { id: 'act-export', label: '导出 Excel' },
    ],
    allowPageOverride: true,
  };
  shell.sidebar = {
    visible: true,
    width: 240,
    collapsedWidth: 64,
    collapsed: false,
    collapsible: true,
    items: [
      { id: 'nav-a', label: '账号归属与分摊', pageId: 'page-a', icon: 'badge-check' },
      {
        id: 'nav-b',
        label: '费用规则',
        pageId: 'page-b',
        children: [{ id: 'nav-b1', label: '分摊规则', pageId: 'page-b' }],
      },
    ],
  };
  shell.contentSlot = { mode: 'fill', padding: 24 };
  shell.pageOverrides = { 'page-a': { headerTitle: '账号归属 · 11 月', activeNavId: 'nav-a' } };
  return shell;
}

let container: HTMLDivElement;
let root: Root;
let onSelectPage: Mock<(pageId: string) => void>;
let onHeaderAction: Mock<(action: AppShellHeaderAction) => void>;

async function click(element: Element | null | undefined) {
  if (!element) throw new Error('element not found');
  await act(async () => {
    (element as HTMLElement).click();
  });
}

function sidebar(): HTMLElement {
  return container.querySelector('[data-testid="shell-sidebar"]') as HTMLElement;
}

function slot(): HTMLElement {
  return container.querySelector('[data-testid="shell-content-slot"]') as HTMLElement;
}

function headerTitle(): string | null {
  return container.querySelector('[data-testid="shell-header-title"]')?.textContent ?? null;
}

beforeEach(async () => {
  useShellStore.setState({
    appShell: fixture(),
    activePageId: '',
    loading: false,
    loadError: null,
    saveStatus: 'idle',
  });
  onSelectPage = vi.fn<(pageId: string) => void>();
  onHeaderAction = vi.fn<(action: AppShellHeaderAction) => void>();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      <AppShellFrame onSelectPage={onSelectPage} onHeaderAction={onHeaderAction}>
        <div data-testid="page-content">页面内容</div>
      </AppShellFrame>,
    );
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

describe('AppShellFrame 固定顶栏', () => {
  it('渲染全局标题、操作按钮与视口容器，切页后顶栏仍在', async () => {
    expect(headerTitle()).toBe('原型工作台');
    expect(container.querySelectorAll('[data-action-id]')).toHaveLength(2);
    expect((container.querySelector('[data-testid="shell-stage"]') as HTMLElement).style.width).toBe('1440px');
    expect(container.querySelector('[data-testid="shell-content-body"]')?.textContent).toContain('页面内容');

    await act(async () => {
      useShellStore.setState({ activePageId: 'page-a' });
    });
    expect(headerTitle()).toBe('账号归属 · 11 月');
    expect(container.querySelector('[data-testid="shell-header"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="page-content"]')).not.toBeNull();
  });

  it('关闭页面覆盖后始终展示全局标题', async () => {
    const shell = fixture();
    shell.header.allowPageOverride = false;
    await act(async () => {
      useShellStore.setState({ appShell: shell, activePageId: 'page-a' });
    });
    expect(headerTitle()).toBe('原型工作台');
  });

  it('点击全局操作按钮触发回调', async () => {
    await click(container.querySelector('[data-action-id="act-export"]'));
    expect(onHeaderAction).toHaveBeenCalledWith({ id: 'act-export', label: '导出 Excel' });
  });

  it('编辑态点击未绑定的顶栏按钮时显示演示提示', async () => {
    await act(async () => root.render(<AppShellFrame><div /></AppShellFrame>));
    await click(container.querySelector('[data-action-id="act-export"]'));
    expect(container.querySelector('[data-testid="shell-notice"]')?.textContent)
      .toBe('「导出 Excel」为原型演示动作，未绑定行为');
  });
});

describe('AppShellFrame 侧边栏', () => {
  it('一键收起/展开侧边栏，收起时只保留图标', async () => {
    expect(sidebar().style.width).toBe('240px');
    expect(sidebar().getAttribute('data-collapsed')).toBe('false');
    expect(container.textContent).toContain('费用规则');

    await click(container.querySelector('[data-testid="shell-sidebar-toggle"]'));
    expect(sidebar().style.width).toBe('64px');
    expect(sidebar().getAttribute('data-collapsed')).toBe('true');
    expect(container.textContent).not.toContain('费用规则');

    await click(container.querySelector('[data-testid="shell-sidebar-toggle"]'));
    expect(sidebar().style.width).toBe('240px');
    expect(container.textContent).toContain('费用规则');
  });

  it('不可折叠时不展示收起按钮', async () => {
    const shell = fixture();
    shell.sidebar.collapsible = false;
    await act(async () => {
      useShellStore.setState({ appShell: shell });
    });
    expect(container.querySelector('[data-testid="shell-sidebar-toggle"]')).toBeNull();
  });

  it('点击菜单切页、高亮当前项并触发 onSelectPage', async () => {
    await click(container.querySelector('[data-nav-id="nav-b"]'));
    expect(onSelectPage).toHaveBeenCalledWith('page-b');
    expect(useShellStore.getState().activePageId).toBe('page-b');
    expect(container.querySelector('[data-nav-id="nav-b"]')?.getAttribute('data-active')).toBe('true');
    expect(container.querySelector('[data-nav-id="nav-a"]')?.getAttribute('data-active')).toBe('false');

    await click(container.querySelector('[data-nav-id="nav-b1"]'));
    expect(onSelectPage).toHaveBeenLastCalledWith('page-b');
    expect(container.querySelector('[data-nav-id="nav-b1"]')?.getAttribute('data-active')).toBe('true');
    expect(container.querySelector('[data-nav-id="nav-b"]')?.getAttribute('data-active')).toBe('false');
  });

  it('页面微调指定 activeNavId 时优先高亮该菜单', async () => {
    await act(async () => {
      useShellStore.setState({ activePageId: 'page-b' });
      useShellStore.getState().updatePageOverride('page-b', { activeNavId: 'nav-b1' });
    });
    expect(container.querySelector('[data-nav-id="nav-b1"]')?.getAttribute('data-active')).toBe('true');
    expect(container.querySelector('[data-nav-id="nav-b"]')?.getAttribute('data-active')).toBe('false');
  });
});

describe('AppShellFrame 子页面容器', () => {
  it('默认撑满剩余并承接子页面内容', () => {
    expect(slot().getAttribute('data-slot-mode')).toBe('fill');
    expect(slot().style.width).toBe('');
    expect(slot().style.height).toBe('');
    expect(container.querySelector('[data-testid="shell-slot-fill"]')).toBeNull();
    expect(container.querySelector('[data-testid="shell-content-body"]')?.textContent).toContain('页面内容');
  });

  it('切换自定义尺寸后可拖拽入口存在，并能一键重置为撑满', async () => {
    await act(async () => {
      useShellStore.getState().setContentSlotMode('custom', { width: 900, height: 600 });
    });
    expect(slot().getAttribute('data-slot-mode')).toBe('custom');
    expect(slot().style.width).toBe('900px');
    expect(slot().style.height).toBe('600px');
    expect(container.querySelector('[data-testid="shell-slot-resize"]')).not.toBeNull();

    await click(container.querySelector('[data-testid="shell-slot-fill"]'));
    expect(slot().getAttribute('data-slot-mode')).toBe('fill');
    expect(slot().style.width).toBe('');
    expect(container.querySelector('[data-testid="page-content"]')).not.toBeNull();
  });

  it('BUG-015 滚动容器不居中，舞台靠 margin auto 居中，避免左侧负溢出不可达', () => {
    const scroller = container.querySelector('[data-testid="shell-stage"]')?.parentElement as HTMLElement;
    expect(scroller.className).toContain('overflow-auto');
    expect(scroller.className).not.toContain('justify-center');
    const stage = container.querySelector('[data-testid="shell-stage"]') as HTMLElement;
    expect(stage.classList.contains('mx-auto')).toBe(true);
    expect(scroller.firstElementChild).toBe(stage);
  });
});
