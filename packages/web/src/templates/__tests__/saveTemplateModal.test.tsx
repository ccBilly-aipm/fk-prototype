import type { BlockNode, CreateTemplateRequest, TemplateSchema, TemplateShellSnapshot } from '@fk/shared';
import { act } from 'react';
import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  initialTemplateStoreData,
  setTemplatesFetcher,
  useTemplateStore,
} from '../../store/templateStore';
import type { TemplatesFetcher } from '../../store/templateStore';
import { SaveTemplateModal } from '../SaveTemplateModal';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = '2026-12-02T10:00:00.000Z';

function makeBlock(id: string): BlockNode {
  return { id, type: 'PageHeader', props: { breadcrumb: [], title: id, actions: [] } };
}

function makeSchema(overrides: Partial<TemplateSchema> = {}): TemplateSchema {
  return {
    id: 'tpl-new',
    name: '新模板',
    category: 'module-group',
    tags: [],
    blocks: [makeBlock('b1')],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeFetcher(): TemplatesFetcher {
  return {
    listTemplates: vi.fn(async () => []),
    createTemplate: vi.fn(async (input: CreateTemplateRequest) =>
      makeSchema({
        name: input.name,
        category: input.category,
        tags: input.tags ?? [],
        blocks: input.blocks,
        ...(input.shellSnapshot ? { shellSnapshot: input.shellSnapshot } : {}),
        ...(input.slots ? { slots: input.slots } : {}),
      }),
    ),
    updateTemplate: vi.fn(async () => makeSchema()),
    deleteTemplate: vi.fn(async () => undefined),
    applyTemplate: vi.fn(),
  };
}

const shellSnapshot: TemplateShellSnapshot = {
  viewport: { preset: '1440x900', width: 1440, height: 900 },
};

let container: HTMLDivElement;
let root: Root;

async function flush(times = 4) {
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
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 80));
  });
}

function findButton(text: string): HTMLButtonElement {
  const button = [...container.querySelectorAll('button')].find((item) =>
    item.textContent?.includes(text),
  );
  if (!button) throw new Error(`button not found: ${text}`);
  return button;
}

async function clickButton(text: string) {
  await act(async () => {
    findButton(text).click();
  });
  await flush();
}

async function setValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto =
    element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    setter?.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await flush();
}

function query<T extends Element>(selector: string): T {
  const element = container.querySelector<T>(selector);
  if (!element) throw new Error(`element not found: ${selector}`);
  return element;
}

beforeEach(() => {
  useTemplateStore.setState({ ...initialTemplateStoreData });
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
  setTemplatesFetcher(null);
  vi.restoreAllMocks();
});

describe('SaveTemplateModal', () => {
  it('填写名称、切换粒度后保存并透传已选模块', async () => {
    const fetcher = makeFetcher();
    setTemplatesFetcher(fetcher);
    const onClose = vi.fn();
    const onSaved = vi.fn();

    await render(
      <SaveTemplateModal
        open
        onClose={onClose}
        onSaved={onSaved}
        selectedBlocks={[makeBlock('b1'), makeBlock('b2')]}
        shellSnapshot={shellSnapshot}
      />,
    );

    await setValue(query<HTMLInputElement>('#template-name'), '筛选 + 表格组合');
    await clickButton('整页骨架');
    await clickButton('保存模板');

    expect(fetcher.createTemplate).toHaveBeenCalledTimes(1);
    const payload = vi.mocked(fetcher.createTemplate).mock.calls[0]![0];
    expect(payload.name).toBe('筛选 + 表格组合');
    expect(payload.category).toBe('page-skeleton');
    expect(payload.blocks.map((block) => block.id)).toEqual(['b1', 'b2']);
    expect(payload.shellSnapshot).toBeUndefined();
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('勾选包含公共壳层后透传壳层快照', async () => {
    const fetcher = makeFetcher();
    setTemplatesFetcher(fetcher);

    await render(
      <SaveTemplateModal
        open
        onClose={() => undefined}
        selectedBlocks={[makeBlock('b1')]}
        shellSnapshot={shellSnapshot}
      />,
    );

    await setValue(query<HTMLInputElement>('#template-name'), '带壳层模板');
    await act(async () => {
      query<HTMLInputElement>('#template-include-shell').click();
    });
    await flush();
    await clickButton('保存模板');

    const payload = vi.mocked(fetcher.createTemplate).mock.calls[0]![0];
    expect(payload.shellSnapshot).toEqual(shellSnapshot);
  });

  it('名称为空时拦截保存并提示', async () => {
    const fetcher = makeFetcher();
    setTemplatesFetcher(fetcher);

    await render(
      <SaveTemplateModal open onClose={() => undefined} selectedBlocks={[makeBlock('b1')]} />,
    );

    await clickButton('保存模板');

    expect(fetcher.createTemplate).not.toHaveBeenCalled();
    expect(container.textContent).toContain('请填写模板名称');
  });

  it('可添加留白槽位并随模板提交', async () => {
    const fetcher = makeFetcher();
    setTemplatesFetcher(fetcher);

    await render(
      <SaveTemplateModal open onClose={() => undefined} selectedBlocks={[makeBlock('b1')]} />,
    );

    await setValue(query<HTMLInputElement>('#template-name'), '带槽位骨架');
    await clickButton('添加槽位');
    await setValue(query<HTMLInputElement>('[aria-label="槽位 1 名称"]'), '顶部概览指标区');
    await clickButton('保存模板');

    const payload = vi.mocked(fetcher.createTemplate).mock.calls[0]![0];
    expect(payload.slots).toEqual([{ id: 'slot-1', label: '顶部概览指标区', insertIndex: 1 }]);
  });
});
