import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSiteTree } from '@fk/shared';
import type { BlockNode, PageDocument, SnapshotMeta } from '@fk/shared';
import { shouldExitPreviewOnEscape, subscribeWorkspaceRealtimeEvents } from '../../App';
import { useEditorStore } from '../../store/editorStore';
import { handleRealtimeEvent, subscribeRealtimeEvents } from '../../store/editorStore';
import { useExploreStore } from '../../store/exploreStore';
import { flushShellSave, hasPendingShellSave, useShellStore } from '../../store/shellStore';
import { useSiteTreeStore } from '../../store/siteTreeStore';
import { useTemplateStore } from '../../store/templateStore';
import { useUiStore } from '../../store/uiStore';
import { WorkspaceToolbar } from '../WorkspaceToolbar';

function kpi(id: string, label: string): BlockNode {
  return { id, type: 'KpiGroup', props: { columns: 2, items: [{ id: `${id}-item`, label, value: '1' }] } } as BlockNode;
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 });
}

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

async function click(element: Element | null | undefined) {
  if (!element) throw new Error('element not found');
  await act(async () => {
    (element as HTMLElement).click();
  });
}

function byTestId(id: string): HTMLElement | null {
  return container.querySelector(`[data-testid="${id}"]`);
}

function resetUi() {
  useUiStore.setState({
    mainView: 'canvas',
    compareMode: false,
    shellEnabled: false,
    shellConfigOpen: false,
    templateLibraryOpen: false,
    saveTemplateOpen: false,
    previewMode: false,
  });
  useTemplateStore.setState({ selectMode: false, selectedBlockIds: [] });
}

beforeEach(async () => {
  resetUi();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root.render(<WorkspaceToolbar />);
  });
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  resetUi();
});

describe('uiStore 阶段 3 新增状态与互斥规则', () => {
  it('默认保持画布首屏：不开启壳层与配置', () => {
    const s = useUiStore.getState();
    expect(s.mainView).toBe('canvas');
    expect(s.shellEnabled).toBe(false);
    expect(s.shellConfigOpen).toBe(false);
    expect(s.templateLibraryOpen).toBe(false);
    expect(s.saveTemplateOpen).toBe(false);
  });

  it('切到页面树/方案探索时退出对比模式并关闭壳层配置，可关闭模板多选', () => {
    useUiStore.setState({ compareMode: true, shellConfigOpen: true, shellEnabled: true });
    useTemplateStore.getState().setSelectMode(true);
    useUiStore.getState().setMainView('sitemap');
    let s = useUiStore.getState();
    expect(s.mainView).toBe('sitemap');
    expect(s.compareMode).toBe(false);
    expect(s.shellConfigOpen).toBe(false);
    useUiStore.getState().setMainView('explore');
    expect(useUiStore.getState().mainView).toBe('explore');
  });

  it('开启对比模式自动回到画布并关闭壳层配置', () => {
    useUiStore.setState({ mainView: 'explore', shellConfigOpen: true, shellEnabled: true });
    useUiStore.getState().toggleCompareMode();
    let s = useUiStore.getState();
    expect(s.compareMode).toBe(true);
    expect(s.mainView).toBe('canvas');
    expect(s.shellConfigOpen).toBe(false);
    useUiStore.getState().setCompareMode(false);
    expect(useUiStore.getState().compareMode).toBe(false);
  });

  it('关闭壳层同步关闭壳层配置；打开壳层配置自动回画布、开壳层、退对比', () => {
    useUiStore.getState().setShellEnabled(true);
    useUiStore.getState().setShellConfigOpen(true);
    expect(useUiStore.getState().shellConfigOpen).toBe(true);
    useUiStore.getState().setShellEnabled(false);
    let s = useUiStore.getState();
    expect(s.shellEnabled).toBe(false);
    expect(s.shellConfigOpen).toBe(false);

    useUiStore.setState({ mainView: 'sitemap', compareMode: true });
    useUiStore.getState().toggleShellConfigOpen();
    s = useUiStore.getState();
    expect(s.shellConfigOpen).toBe(true);
    expect(s.mainView).toBe('canvas');
    expect(s.compareMode).toBe(false);
    expect(s.shellEnabled).toBe(true);
    useUiStore.getState().toggleShellConfigOpen();
    expect(useUiStore.getState().shellConfigOpen).toBe(false);
  });

  it('模板库与存为模板弹窗开关', () => {
    useUiStore.getState().setTemplateLibraryOpen(true);
    useUiStore.getState().setSaveTemplateOpen(true);
    let s = useUiStore.getState();
    expect(s.templateLibraryOpen).toBe(true);
    expect(s.saveTemplateOpen).toBe(true);
    useUiStore.getState().setTemplateLibraryOpen(false);
    useUiStore.getState().setSaveTemplateOpen(false);
    s = useUiStore.getState();
    expect(s.templateLibraryOpen).toBe(false);
    expect(s.saveTemplateOpen).toBe(false);
  });
});

describe('WorkspaceToolbar 第二行工具条', () => {
  it('渲染左侧 3 个视图按钮与右侧 4 个辅助按钮，文案逐字一致', () => {
    expect(byTestId('nav-view-canvas')?.textContent).toBe('画布');
    expect(byTestId('nav-view-sitemap')?.textContent).toBe('页面树');
    expect(byTestId('nav-view-explore')?.textContent).toBe('方案探索');
    expect(byTestId('toggle-shell')?.textContent).toBe('壳层');
    expect(byTestId('toggle-shell-config')?.textContent).toBe('壳层配置');
    expect(byTestId('open-template-library')?.textContent).toBe('模板库');
    expect(byTestId('toggle-select-mode')?.textContent).toBe('多选');
    expect(byTestId('nav-view-canvas')?.getAttribute('aria-pressed')).toBe('true');
    expect(byTestId('nav-view-sitemap')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('点击页面树切换 mainView，并自动退出对比与多选', async () => {
    useUiStore.setState({ compareMode: true });
    useTemplateStore.getState().setSelectMode(true);
    await click(byTestId('nav-view-sitemap'));
    expect(useUiStore.getState().mainView).toBe('sitemap');
    expect(useUiStore.getState().compareMode).toBe(false);
    expect(useTemplateStore.getState().selectMode).toBe(false);
    expect(byTestId('nav-view-sitemap')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('点击方案探索切换视图，再点画布回到画布', async () => {
    await click(byTestId('nav-view-explore'));
    expect(useUiStore.getState().mainView).toBe('explore');
    await click(byTestId('nav-view-canvas'));
    expect(useUiStore.getState().mainView).toBe('canvas');
  });

  it('壳层按钮切换 shellEnabled；非画布视图下开启壳层自动回到画布', async () => {
    await click(byTestId('nav-view-explore'));
    await click(byTestId('toggle-shell'));
    let s = useUiStore.getState();
    expect(s.shellEnabled).toBe(true);
    expect(s.mainView).toBe('canvas');
    expect(byTestId('toggle-shell')?.getAttribute('aria-pressed')).toBe('true');
    await click(byTestId('toggle-shell'));
    expect(useUiStore.getState().shellEnabled).toBe(false);
  });

  it('壳层配置按钮打开配置面板并自动开启壳层', async () => {
    await click(byTestId('nav-view-explore'));
    await click(byTestId('toggle-shell-config'));
    let s = useUiStore.getState();
    expect(s.shellConfigOpen).toBe(true);
    expect(s.shellEnabled).toBe(true);
    expect(s.mainView).toBe('canvas');
    expect(byTestId('toggle-shell-config')?.getAttribute('aria-pressed')).toBe('true');
    await click(byTestId('toggle-shell-config'));
    expect(useUiStore.getState().shellConfigOpen).toBe(false);
  });

  it('模板库按钮打开模板库抽屉', async () => {
    await click(byTestId('open-template-library'));
    expect(useUiStore.getState().templateLibraryOpen).toBe(true);
  });

  it('多选按钮切换模板多选模式，开启时回到画布并退出对比', async () => {
    useUiStore.setState({ mainView: 'explore', compareMode: true });
    await click(byTestId('toggle-select-mode'));
    expect(useTemplateStore.getState().selectMode).toBe(true);
    let s = useUiStore.getState();
    expect(s.mainView).toBe('canvas');
    expect(s.compareMode).toBe(false);
    expect(byTestId('toggle-select-mode')?.getAttribute('aria-pressed')).toBe('true');
    await click(byTestId('toggle-select-mode'));
    expect(useTemplateStore.getState().selectMode).toBe(false);
  });
});

describe('4 个新增 WebSocket 热刷新事件订阅', () => {
  it('subscribeRealtimeEvents 把全部 WS 事件转发给订阅者，取消后不再收到', async () => {
    const received: string[] = [];
    const unsubscribe = subscribeRealtimeEvents((event) => {
      received.push(event.type);
    });
    await handleRealtimeEvent({ type: 'app-shell:updated', timestamp: 1 });
    await handleRealtimeEvent({ type: 'page:changed', pageId: 'p-x', timestamp: 1 });
    expect(received).toEqual(['app-shell:updated', 'page:changed']);
    unsubscribe();
    await handleRealtimeEvent({ type: 'templates:updated', timestamp: 2 });
    expect(received).toHaveLength(2);
  });

  it('app-shell:updated 在无挂起保存时重新加载壳层，有挂起保存时跳过', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({}), { status: 200 })));
    const loadAppShell = useShellStore.getState().loadAppShell;
    const loadSpy = vi.fn(async () => undefined);
    useShellStore.setState({ loadAppShell: loadSpy });
    const unsubscribe = subscribeWorkspaceRealtimeEvents();
    try {
      await handleRealtimeEvent({ type: 'app-shell:updated', timestamp: 1 });
      expect(loadSpy).toHaveBeenCalledTimes(1);

      // 本地有未落盘改动：跳过热刷新，避免被磁盘旧内容覆盖
      useShellStore.getState().addNavItem({ id: 'nav-x', label: '新菜单', pageId: '' });
      expect(hasPendingShellSave()).toBe(true);
      await handleRealtimeEvent({ type: 'app-shell:updated', timestamp: 2 });
      expect(loadSpy).toHaveBeenCalledTimes(1);
    } finally {
      useShellStore.setState({ loadAppShell });
      unsubscribe();
      await flushShellSave();
      vi.unstubAllGlobals();
    }
  });

  it('site-tree:updated / templates:updated / explorations:updated 触发各自刷新', async () => {
    const fetchTemplates = vi.fn(async () => undefined);
    const fetchBatches = vi.fn(async () => true);
    useTemplateStore.setState({ fetchTemplates });
    useExploreStore.setState({ fetchBatches });
    const remoteTree = {
      ...createDefaultSiteTree(),
      nodes: [{ id: 'node-remote', kind: 'page', label: '远端节点', children: [] }],
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.includes('site-tree') ? remoteTree : [];
      return new Response(JSON.stringify(body), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const unsubscribe = subscribeWorkspaceRealtimeEvents();
    try {
      await handleRealtimeEvent({ type: 'templates:updated', timestamp: 1 });
      await handleRealtimeEvent({ type: 'explorations:updated', timestamp: 2 });
      await handleRealtimeEvent({ type: 'site-tree:updated', timestamp: 3 });
      expect(fetchTemplates).toHaveBeenCalledTimes(1);
      expect(fetchBatches).toHaveBeenCalledTimes(1);
      await vi.waitFor(() => {
        expect(useSiteTreeStore.getState().siteTree.nodes.map((node) => node.id)).toContain('node-remote');
      });
    } finally {
      unsubscribe();
      vi.unstubAllGlobals();
    }
  });

  it('取消订阅后不再响应 4 个新事件', async () => {
    const fetchTemplates = vi.fn(async () => undefined);
    useTemplateStore.setState({ fetchTemplates });
    const unsubscribe = subscribeWorkspaceRealtimeEvents();
    unsubscribe();
    await handleRealtimeEvent({ type: 'templates:updated', timestamp: 1 });
    expect(fetchTemplates).not.toHaveBeenCalled();
  });
});

describe('BUG-017 预览态 Esc 判定', () => {
  it('没有覆盖层时 Esc 退出预览，其他按键不退出', () => {
    expect(shouldExitPreviewOnEscape(new KeyboardEvent('keydown', { key: 'Escape' }))).toBe(true);
    expect(shouldExitPreviewOnEscape(new KeyboardEvent('keydown', { key: 'a' }))).toBe(false);
  });

  it('弹窗/抽屉覆盖层打开时 Esc 不退出预览，关闭后恢复', () => {
    const overlay = document.createElement('div');
    overlay.setAttribute('data-enhanced-overlay', 'modal');
    document.body.append(overlay);
    try {
      expect(shouldExitPreviewOnEscape(new KeyboardEvent('keydown', { key: 'Escape' }))).toBe(false);
    } finally {
      overlay.remove();
    }
    expect(shouldExitPreviewOnEscape(new KeyboardEvent('keydown', { key: 'Escape' }))).toBe(true);
  });

  it('已被覆盖层 preventDefault 的 Esc 不退出预览', () => {
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    event.preventDefault();
    expect(shouldExitPreviewOnEscape(event)).toBe(false);
  });
});

describe('探索拼装合入后同步当前页画布', () => {
  const snapshot: SnapshotMeta = {
    id: 'snap-1',
    pageId: 'account-claim',
    name: '合入前',
    createdAt: '2026-12-02T10:00:00.000Z',
  };
  const mergedPage: PageDocument = {
    id: 'account-claim',
    title: '账号归属',
    breadcrumb: [],
    activeVariantId: 'v-a',
    variants: [{ id: 'v-a', name: '方案 A', blocks: [kpi('kpi-new', '合入模块')] }],
    updatedAt: '2026-12-02T11:00:00.000Z',
  };
  const stalePage: PageDocument = { ...mergedPage, updatedAt: '2026-12-02T09:00:00.000Z', variants: [{ id: 'v-a', name: '方案 A', blocks: [] }] };

  beforeEach(() => {
    useExploreStore.setState({
      batches: [
        {
          id: 'exp-1',
          title: '合入测试',
          prompt: 'p',
          targetPageId: 'account-claim',
          variants: [],
          variantCount: 0,
          blockCount: 0,
          createdAt: '2026-12-02T10:00:00.000Z',
        },
      ],
      activeBatchId: 'exp-1',
      targetPageId: 'account-claim',
      picks: [{ variantId: 'v1', variantLabel: '方案 A', blockId: 'v1-kpi', blockLabel: '模块 1', order: 0 }],
    });
    useEditorStore.setState({ currentPage: stalePage, activeVariantId: 'v-a' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ batchId: 'exp-1', page: mergedPage, snapshot, mergedBlockCount: 1 })),
    );
  });

  afterEach(() => {
    useEditorStore.setState({ currentPage: null, activeVariantId: null });
    vi.unstubAllGlobals();
  });

  it('合入目标页正是当前页时，立即把合并结果写入 editorStore', async () => {
    await useExploreStore.getState().executeCherryPickMerge();
    const blocks = useEditorStore.getState().currentPage?.variants[0]?.blocks ?? [];
    expect(blocks.map((block) => block.id)).toEqual(['kpi-new']);
  });

  it('合入目标页不是当前页时，不改动当前打开的页面', async () => {
    useEditorStore.setState({ currentPage: { ...stalePage, id: 'other-page' } });
    await useExploreStore.getState().executeCherryPickMerge();
    expect(useEditorStore.getState().currentPage?.id).toBe('other-page');
    expect(useEditorStore.getState().currentPage?.variants[0]?.blocks).toHaveLength(0);
  });
});
