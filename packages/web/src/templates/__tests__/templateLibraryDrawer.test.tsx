import { createDefaultAppShell } from '@fk/shared';
import type {
  ApplyTemplateRequest,
  ApplyTemplateResponse,
  BlockNode,
  PageDocument,
  TemplateListItem,
  TemplateSchema,
  UpdateTemplateRequest,
} from '@fk/shared';
import { act } from 'react';
import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { putAppShell } from '../../shell/shellApi';
import { useShellStore } from '../../store/shellStore';
import { useEditorStore } from '../../store/editorStore';
import {
  initialTemplateStoreData,
  setTemplatesFetcher,
  useTemplateStore,
} from '../../store/templateStore';
import type { TemplatesFetcher } from '../../store/templateStore';
import { TemplateLibraryDrawer } from '../TemplateLibraryDrawer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../../shell/shellApi', () => ({
  fetchAppShell: vi.fn(),
  putAppShell: vi.fn(),
}));

const NOW = '2026-12-02T10:00:00.000Z';

function makeBlock(id: string): BlockNode {
  return { id, type: 'PageHeader', props: { breadcrumb: [], title: id, actions: [] } };
}

function makePage(blockIds: string[] = ['p1']): PageDocument {
  return {
    id: 'page-1',
    title: '客户列表',
    breadcrumb: ['客户管理', '客户列表'],
    activeVariantId: 'v-a',
    variants: [{ id: 'v-a', name: '方案 A', blocks: blockIds.map(makeBlock) }],
    updatedAt: NOW,
  };
}

function makeSchema(overrides: Partial<TemplateSchema> = {}): TemplateSchema {
  return {
    id: 'tpl-1',
    name: '模板一',
    category: 'module-group',
    tags: [],
    blocks: [makeBlock('b1')],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeListItem(overrides: Partial<TemplateListItem> = {}): TemplateListItem {
  return {
    ...makeSchema(),
    blockCount: 1,
    slotCount: 0,
    ...overrides,
  };
}

const shellItem = makeListItem({
  id: 'tpl-shell',
  name: '顶栏壳层',
  description: '仅沉淀公共壳层',
  category: 'shell',
  tags: ['壳层'],
  blocks: [makeBlock('h1')],
});

const moduleItem = makeListItem({
  id: 'tpl-mod',
  name: '筛选+表格组合',
  description: '列表页常用组合',
  category: 'module-group',
  tags: ['列表'],
  blocks: [makeBlock('f1'), makeBlock('t1')],
  blockCount: 2,
  slotCount: 1,
  slots: [{ id: 'slot-1', label: '顶部概览区', insertIndex: 0 }],
});

function makeFetcher(overrides: Partial<TemplatesFetcher> = {}): TemplatesFetcher {
  return {
    listTemplates: vi.fn(async () => [shellItem, moduleItem]),
    createTemplate: vi.fn(async () => makeSchema()),
    updateTemplate: vi.fn(async (templateId: string, patch: UpdateTemplateRequest) =>
      makeSchema({ id: templateId, name: patch.name ?? '模板一' }),
    ),
    deleteTemplate: vi.fn(async () => undefined),
    applyTemplate: vi.fn(
      async (templateId: string, _request: ApplyTemplateRequest): Promise<ApplyTemplateResponse> => ({
        templateId,
        page: makePage(['p1', 'new-1', 'new-2']),
        insertedBlockCount: 2,
      }),
    ),
    ...overrides,
  };
}

let container: HTMLDivElement;
let root: Root;
const originalSaveNow = useEditorStore.getState().saveNow;

async function flush(times = 6) {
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

function findButton(text: string, scope: ParentNode = container): HTMLButtonElement {
  const button = [...scope.querySelectorAll('button')].find((item) => item.textContent?.includes(text));
  if (!button) throw new Error(`button not found: ${text}`);
  return button;
}

function card(templateId: string): HTMLElement {
  const element = container.querySelector<HTMLElement>(`[data-template-id="${templateId}"]`);
  if (!element) throw new Error(`template card not found: ${templateId}`);
  return element;
}

async function clickButton(text: string, scope: ParentNode = container) {
  await act(async () => {
    findButton(text, scope).click();
  });
  await flush();
}

async function setValue(element: HTMLInputElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await flush();
}

beforeEach(() => {
  useTemplateStore.setState({ ...initialTemplateStoreData });
  useEditorStore.setState({
    currentPage: makePage(),
    activeVariantId: 'v-a',
    saveNow: vi.fn(async () => true),
  });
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
  useEditorStore.setState({ currentPage: null, activeVariantId: null, saveNow: originalSaveNow });
  setTemplatesFetcher(null);
  vi.restoreAllMocks();
});

describe('TemplateLibraryDrawer', () => {
  it('打开时拉取模板并展示模块数、槽位数与标签', async () => {
    setTemplatesFetcher(makeFetcher());

    await render(<TemplateLibraryDrawer open onClose={() => undefined} />);

    expect(container.textContent).toContain('顶栏壳层');
    expect(container.textContent).toContain('筛选+表格组合');
    expect(card('tpl-mod').textContent).toContain('2 个模块');
    expect(card('tpl-mod').textContent).toContain('1 个留白槽位');
    expect(card('tpl-mod').textContent).toContain('列表');
  });

  it('分类 Tab 与关键词搜索共同筛选模板', async () => {
    setTemplatesFetcher(makeFetcher());

    await render(<TemplateLibraryDrawer open onClose={() => undefined} />);

    await clickButton('模块组合');
    expect(container.querySelector('[data-template-id="tpl-shell"]')).toBeNull();
    expect(container.querySelector('[data-template-id="tpl-mod"]')).not.toBeNull();

    await clickButton('全部');
    await setValue(container.querySelector<HTMLInputElement>('#template-search')!, '顶栏');
    expect(container.querySelector('[data-template-id="tpl-shell"]')).not.toBeNull();
    expect(container.querySelector('[data-template-id="tpl-mod"]')).toBeNull();
  });

  it('结构预览展示模块清单与留白槽位', async () => {
    setTemplatesFetcher(makeFetcher());

    await render(<TemplateLibraryDrawer open onClose={() => undefined} />);

    await clickButton('结构预览', card('tpl-mod'));

    expect(card('tpl-mod').textContent).toContain('留白：顶部概览区');
    expect(card('tpl-mod').textContent).toContain('最前');
  });

  it('追加套用会先保存本地编辑，再调用套用接口并同步页面', async () => {
    const fetcher = makeFetcher();
    setTemplatesFetcher(fetcher);
    const saveNow = vi.fn(async () => true);
    useEditorStore.setState({ saveNow });

    await render(<TemplateLibraryDrawer open onClose={() => undefined} />);
    await clickButton('追加到当前页', card('tpl-mod'));

    expect(saveNow).toHaveBeenCalledTimes(1);
    expect(fetcher.applyTemplate).toHaveBeenCalledWith('tpl-mod', {
      pageId: 'page-1',
      mode: 'append',
      targetVariantId: 'v-a',
    });
    expect(saveNow.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(fetcher.applyTemplate).mock.invocationCallOrder[0]!,
    );
    expect(
      useEditorStore.getState().currentPage?.variants[0]?.blocks.map((block) => block.id),
    ).toEqual(['p1', 'new-1', 'new-2']);
    expect(container.textContent).toContain('已追加套用');
  });

  it('替换套用使用 replace 模式', async () => {
    const fetcher = makeFetcher();
    setTemplatesFetcher(fetcher);

    await render(<TemplateLibraryDrawer open onClose={() => undefined} />);
    await clickButton('替换当前页', card('tpl-mod'));

    expect(fetcher.applyTemplate).toHaveBeenCalledWith('tpl-mod', {
      pageId: 'page-1',
      mode: 'replace',
      targetVariantId: 'v-a',
    });
    expect(container.textContent).toContain('已替换套用');
  });

  it('本地保存失败时中止套用', async () => {
    const fetcher = makeFetcher();
    setTemplatesFetcher(fetcher);
    useEditorStore.setState({ saveNow: vi.fn(async () => false) });

    await render(<TemplateLibraryDrawer open onClose={() => undefined} />);
    await clickButton('追加到当前页', card('tpl-mod'));

    expect(fetcher.applyTemplate).not.toHaveBeenCalled();
    expect(container.textContent).toContain('当前编辑内容保存失败，已中止套用');
  });

  it('BUG-018 套用含壳层模板时同步写回 app-shell，不含壳层的模板不动壳层', async () => {
    const header = { ...createDefaultAppShell().header, title: '模板里的顶栏' };
    const withShell = makeListItem({
      id: 'tpl-with-shell',
      name: '含壳层模板',
      shellSnapshot: { header, viewport: { preset: '1280x800', width: 1280, height: 800 } },
    });
    const fetcher = makeFetcher({
      listTemplates: vi.fn(async () => [withShell, moduleItem]),
      applyTemplate: vi.fn(async (templateId: string): Promise<ApplyTemplateResponse> => ({
        templateId,
        page: makePage(['p1', 'new-1']),
        insertedBlockCount: 1,
      })),
    });
    setTemplatesFetcher(fetcher);
    vi.mocked(putAppShell).mockReset().mockImplementation(async (shell) => shell);
    useShellStore.setState({ appShell: createDefaultAppShell(), saveStatus: 'idle' });

    await render(<TemplateLibraryDrawer open onClose={() => undefined} />);
    await clickButton('追加到当前页', card('tpl-with-shell'));

    expect(putAppShell).toHaveBeenCalledTimes(1);
    const sent = vi.mocked(putAppShell).mock.calls[0]![0];
    expect(sent.header.title).toBe('模板里的顶栏');
    expect(sent.viewport.width).toBe(1280);
    expect(useShellStore.getState().appShell.header.title).toBe('模板里的顶栏');
    expect(container.textContent).toContain('已同步公共壳层');

    await clickButton('追加到当前页', card('tpl-mod'));
    expect(putAppShell).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('已追加套用「筛选+表格组合」');
    expect(container.textContent).not.toContain('同步公共壳层');
  });

  it('套用含壳层模板但壳层落盘失败时如实提示', async () => {
    const withShell = makeListItem({
      id: 'tpl-with-shell',
      name: '含壳层模板',
      shellSnapshot: { header: { ...createDefaultAppShell().header, title: '模板里的顶栏' } },
    });
    setTemplatesFetcher(makeFetcher({ listTemplates: vi.fn(async () => [withShell]) }));
    vi.mocked(putAppShell).mockReset().mockRejectedValue(new Error('server down'));
    useShellStore.setState({ appShell: createDefaultAppShell(), saveStatus: 'idle' });

    await render(<TemplateLibraryDrawer open onClose={() => undefined} />);
    await clickButton('追加到当前页', card('tpl-with-shell'));

    expect(container.textContent).toContain('公共壳层保存失败');
    // 恢复可用后端并清掉待落盘状态，避免污染后续用例
    vi.mocked(putAppShell).mockReset().mockImplementation(async (shell) => shell);
    expect(await useShellStore.getState().flushAppShellSave()).toBe(true);
  });

  it('重命名模板', async () => {
    const fetcher = makeFetcher();
    setTemplatesFetcher(fetcher);

    await render(<TemplateLibraryDrawer open onClose={() => undefined} />);
    await clickButton('重命名', card('tpl-mod'));
    await setValue(card('tpl-mod').querySelector<HTMLInputElement>('[aria-label="模板名称"]')!, '列表组合新版');
    await clickButton('保存', card('tpl-mod'));

    expect(fetcher.updateTemplate).toHaveBeenCalledWith('tpl-mod', { name: '列表组合新版' });
    expect(card('tpl-mod').textContent).toContain('列表组合新版');
  });

  it('删除模板需要二次确认', async () => {
    const fetcher = makeFetcher();
    setTemplatesFetcher(fetcher);

    await render(<TemplateLibraryDrawer open onClose={() => undefined} />);
    await clickButton('删除', card('tpl-shell'));
    expect(fetcher.deleteTemplate).not.toHaveBeenCalled();
    await clickButton('确认删除', card('tpl-shell'));

    expect(fetcher.deleteTemplate).toHaveBeenCalledWith('tpl-shell');
    expect(container.querySelector('[data-template-id="tpl-shell"]')).toBeNull();
  });
});
