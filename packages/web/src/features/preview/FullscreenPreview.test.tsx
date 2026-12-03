import { createBlock, createDefaultAppShell } from '@fk/shared';
import type { PageDocument } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock, MockInstance } from 'vitest';
import { api } from '../../api/client';
import { act, commitInput, findButton, mount, setInputValue, unmountAll } from '../../blocks/enhanced/__tests__/testUtils';
import { AUTOSAVE_DELAY_MS, hasPendingSave, useEditorStore } from '../../store/editorStore';
import { changedPreviewPages, usePreviewStore } from '../../store/previewStore';
import { FullscreenPreview } from './FullscreenPreview';

function makePage(id = 'p1'): PageDocument {
  return {
    id, title: id, breadcrumb: [], activeVariantId: 'v-a', updatedAt: '2026-12-03T00:00:00.000Z',
    variants: [{
      id: 'v-a', name: '方案 A',
      blocks: [
        createBlock('StatusTabs', { tabs: [{ id: 'all', label: '全部' }, { id: 'pending', label: '待处理' }], activeTabId: 'all' }),
        createBlock('FilterBar', { items: [{ id: 'keyword', label: '关键字', controlType: 'input', placeholder: '输入关键字' }] }),
        createBlock('FormSection', { fields: [{ id: 'note', label: '备注', controlType: 'input', placeholder: '填写备注' }] }),
        createBlock('dropdown-select', { options: [{ label: '选项乙', value: 'b' }], value: '' }),
        createBlock('modal-drawer', { mode: 'modal', title: '确认信息', triggerLabel: '打开验证弹窗' }),
      ],
    }],
  };
}

function press(key: string, options: KeyboardEventInit = {}) {
  act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true, ...options })));
}

describe('R27 全屏预览沙箱', () => {
  let official: PageDocument;
  let savePage: MockInstance<typeof api.savePage>;
  let exit: Mock<() => void>;

  beforeEach(() => {
    vi.useFakeTimers();
    official = makePage();
    savePage = vi.spyOn(api, 'savePage').mockImplementation(async (_, page) => page);
    vi.spyOn(api, 'getPage').mockImplementation(async (id) => id === official.id ? official : makePage(id));
    useEditorStore.setState({ currentPage: official, activeVariantId: 'v-a', past: [], future: [] });
    usePreviewStore.getState().start(official, 'v-a');
    exit = vi.fn(() => usePreviewStore.getState().close());
  });

  afterEach(() => {
    unmountAll();
    usePreviewStore.getState().close();
    useEditorStore.setState({ currentPage: null, activeVariantId: null, past: [], future: [] });
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const render = () => mount(<FullscreenPreview initialWidth={1440} onExit={exit} />);
  const note = (scope: ParentNode) => scope.querySelector<HTMLInputElement>('input[placeholder="填写备注"]')!;
  const search = (scope: ParentNode) => scope.querySelector<HTMLInputElement>('input[placeholder="输入关键字"]')!;
  const tab = (scope: ParentNode) => findButton(scope, '待处理');

  it('隔离四种积木改动，撤回和回档恢复页面、筛选和下拉初值', async () => {
    const view = render();
    const initial = structuredClone(official);
    act(() => tab(view).click());
    setInputValue(search(view), '项目 A');
    act(() => findButton(view, '查询').click());
    commitInput(note(view), '未保存的备注');
    act(() => view.querySelector<HTMLElement>('[data-testid="dropdown-trigger"]')!.click());
    act(() => view.querySelector<HTMLButtonElement>('[data-option-value="b"]')!.click());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS * 3);
      await useEditorStore.getState().saveNow();
    });
    expect(savePage).not.toHaveBeenCalled();
    expect(official).toEqual(initial);
    expect(useEditorStore.getState().currentPage).toBe(official);
    expect(hasPendingSave()).toBe(false);
    expect(changedPreviewPages(usePreviewStore.getState().session)).toHaveLength(1);

    press('p', { code: 'KeyP', altKey: true });
    act(() => findButton(view, '撤回上一步').click());
    expect(view.querySelector('[data-testid="dropdown-trigger"]')?.textContent).not.toContain('选项乙');
    expect(note(view).value).toBe('未保存的备注');
    act(() => findButton(view, '一键回档').click());
    expect(tab(view).getAttribute('aria-selected')).toBe('false');
    expect([search(view).value, note(view).value]).toEqual(['', '']);
    expect(findButton(view, '保存改动到正式稿').disabled).toBe(true);
    expect(savePage).not.toHaveBeenCalled();
  });

  it('确认后通过编辑器保存修改过的页面，失败的页保留在沙箱供重试', async () => {
    const second = makePage('p2');
    vi.mocked(api.getPage).mockImplementation(async (id) => id === 'p1' ? official : second);
    savePage.mockImplementationOnce(async (_, page) => page).mockRejectedValueOnce(new Error('模拟写入失败'));
    const view = render();
    commitInput(note(view), '第一页改动');
    await act(async () => usePreviewStore.getState().navigate('p2'));
    commitInput(note(view), '第二页改动');
    press('p', { code: 'KeyP', altKey: true });
    act(() => findButton(view, '保存改动到正式稿').click());
    expect(savePage).not.toHaveBeenCalled();
    await act(async () => findButton(view, '确认保存').click());
    expect(savePage.mock.calls.map(([id]) => id)).toEqual(['p1', 'p2']);
    expect(JSON.stringify(useEditorStore.getState().currentPage)).toContain('第一页改动');
    expect(view.querySelector('[role="alert"]')?.textContent).toContain('p2');
    expect(hasPendingSave()).toBe(false);
    await act(async () => findButton(view, '确认保存').click());
    expect(savePage.mock.calls.map(([id]) => id)).toEqual(['p1', 'p2', 'p2']);
    expect(JSON.stringify(savePage.mock.lastCall?.[1])).toContain('第二页改动');
    expect(changedPreviewPages(usePreviewStore.getState().session)).toHaveLength(0);
    expect(view.querySelector('[role="dialog"]')).toBeNull();
  });

  it('显式回写页签、筛选、表单和下拉的当前值', async () => {
    const view = render();
    act(() => tab(view).click());
    setInputValue(search(view), '财务');
    commitInput(note(view), '已核对');
    act(() => view.querySelector<HTMLElement>('[data-testid="dropdown-trigger"]')!.click());
    act(() => view.querySelector<HTMLButtonElement>('[data-option-value="b"]')!.click());
    press('p', { code: 'KeyP', altKey: true });
    act(() => findButton(view, '保存改动到正式稿').click());
    expect(savePage).not.toHaveBeenCalled();
    await act(async () => findButton(view, '确认保存').click());
    const props = savePage.mock.lastCall?.[1].variants[0]?.blocks.map((block) => block.props);
    expect(props?.slice(0, 4)).toMatchObject([
      { activeTabId: 'pending' }, { items: [{ value: '财务' }] },
      { fields: [{ value: '已核对' }] }, { value: 'b' },
    ]);
  });

  it('正式文件变更时保留草稿并拒绝覆盖', async () => {
    const view = render();
    commitInput(note(view), '预览草稿');
    vi.mocked(api.getPage).mockResolvedValue({ ...official, title: '外部改动' });
    await act(async () => {
      expect(await usePreviewStore.getState().save()).toBe(false);
    });
    expect(savePage).not.toHaveBeenCalled();
    expect(usePreviewStore.getState().error).toContain('已更新');
    expect(note(view).value).toBe('预览草稿');
  });

  it('第一页正式稿冲突后继续保存第二页，并将第一页草稿留在沙箱', async () => {
    const second = makePage('p2');
    vi.mocked(api.getPage).mockImplementation(async (id) => id === 'p1' ? official : second);
    const view = render();
    commitInput(note(view), '第一页草稿');
    await act(async () => usePreviewStore.getState().navigate('p2'));
    commitInput(note(view), '第二页草稿');
    vi.mocked(api.getPage).mockImplementation(async (id) => id === 'p1' ? { ...official, title: '外部改动' } : second);
    press('p', { code: 'KeyP', altKey: true });
    act(() => findButton(view, '保存改动到正式稿').click());
    await act(async () => findButton(view, '确认保存').click());
    expect(savePage.mock.calls.map(([id]) => id)).toEqual(['p2']);
    expect(JSON.stringify(savePage.mock.lastCall?.[1])).toContain('第二页草稿');
    expect(view.querySelector('[role="alert"]')?.textContent).toContain('已保存 1 页，1 页因正式稿已更新未保存');
    const pending = changedPreviewPages(usePreviewStore.getState().session);
    expect(pending.map(({ draft }) => draft.doc.id)).toEqual(['p1']);
    expect(JSON.stringify(pending[0]?.draft.doc)).toContain('第一页草稿');
  });

  it('Esc 优先关闭积木弹窗，再提示丢弃或保存', () => {
    const view = render();
    commitInput(note(view), '预览草稿');
    act(() => findButton(view, '打开验证弹窗').click());
    expect(document.querySelector('[data-enhanced-overlay]')).not.toBeNull();
    press('Escape');
    expect(document.querySelector('[data-enhanced-overlay]')).toBeNull();
    expect(view.querySelector('[role="dialog"]')).toBeNull();
    expect(exit).not.toHaveBeenCalled();
    press('Escape');
    expect(view.querySelector('[role="dialog"]')?.textContent).toContain('退出预览？');
    act(() => findButton(view, '丢弃并退出').click());
    expect(exit).toHaveBeenCalledTimes(1);
    expect(savePage).not.toHaveBeenCalled();
  });

  it('浏览器先退出原生全屏时，先关闭弹窗并保留铺满窗口的预览', () => {
    const view = render();
    act(() => findButton(view, '打开验证弹窗').click());
    act(() => document.dispatchEvent(new Event('fullscreenchange')));
    expect(document.querySelector('[data-enhanced-overlay]')).toBeNull();
    expect(view.querySelector('[data-testid="fullscreen-preview"]')).not.toBeNull();
    expect(exit).not.toHaveBeenCalled();
  });

  it('悬浮条默认收起，可通过鼠标和键盘召回并切换视口', () => {
    const view = render();
    const toolbar = view.querySelector<HTMLElement>('[role="toolbar"]')!;
    const edge = view.querySelector<HTMLButtonElement>('[aria-keyshortcuts="Alt+P"]')!;
    expect(toolbar.hidden).toBe(true);
    act(() => edge.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })));
    expect(toolbar.hidden).toBe(false);
    act(() => edge.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })));
    expect(toolbar.hidden).toBe(true);
    press('p', { code: 'KeyP', altKey: true });
    expect(toolbar.hidden).toBe(false);
    act(() => findButton(toolbar, '600').click());
    expect(view.querySelector<HTMLElement>('[data-testid="preview-viewport"]')?.style.width).toBe('600px');
    press('p', { code: 'KeyP', altKey: true });
    expect(toolbar.hidden).toBe(true);
  });

  it('切页和侧栏折叠使用预览壳层，回档回到入口页', async () => {
    usePreviewStore.getState().close();
    const shell = createDefaultAppShell();
    shell.sidebar.items = [{ id: 'second', label: '第二页', pageId: 'p2' }];
    usePreviewStore.getState().start(official, 'v-a', { shell });
    const view = render();
    await act(async () => findButton(view, '第二页').click());
    expect(usePreviewStore.getState().session?.pageId).toBe('p2');
    expect(useEditorStore.getState().currentPage).toBe(official);
    act(() => view.querySelector<HTMLButtonElement>('[data-testid="shell-sidebar-toggle"]')!.click());
    expect(shell.sidebar.collapsed).toBe(false);
    act(() => usePreviewStore.getState().reset());
    expect(usePreviewStore.getState().session?.pageId).toBe('p1');
    expect(view.querySelector('[data-testid="shell-sidebar"]')?.getAttribute('data-collapsed')).toBe('false');
    expect(savePage).not.toHaveBeenCalled();
  });
});
