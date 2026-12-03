import type {
  ApplyTemplateResponse,
  BlockNode,
  CreateTemplateRequest,
  PageDocument,
  TemplateListItem,
  TemplateSchema,
  UpdateTemplateRequest,
} from '@fk/shared';
import { describe, expect, it, vi } from 'vitest';
import { createTemplateStore } from '../../store/templateStore';
import type { TemplatesFetcher } from '../../store/templateStore';

const NOW = '2026-12-02T10:00:00.000Z';

function makeBlock(id: string, children?: BlockNode[]): BlockNode {
  return {
    id,
    type: 'PageHeader',
    props: { breadcrumb: [], title: id, actions: [] },
    ...(children ? { children } : {}),
  };
}

function makePage(): PageDocument {
  return {
    id: 'page-1',
    title: '客户列表',
    breadcrumb: ['客户管理', '客户列表'],
    activeVariantId: 'v-a',
    variants: [{ id: 'v-a', name: '方案 A', blocks: [makeBlock('p1')] }],
    updatedAt: NOW,
  };
}

function makeSchema(overrides: Partial<TemplateSchema> = {}): TemplateSchema {
  return {
    id: 'tpl-1',
    name: '模板一',
    description: '测试模板',
    category: 'module-group',
    tags: ['列表'],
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

function makeFetcher(overrides: Partial<TemplatesFetcher> = {}): TemplatesFetcher {
  return {
    listTemplates: vi.fn(async () => []),
    createTemplate: vi.fn(async (input: CreateTemplateRequest) =>
      makeSchema({
        id: 'tpl-new',
        name: input.name,
        description: input.description,
        category: input.category,
        tags: input.tags ?? [],
        blocks: input.blocks,
        ...(input.shellSnapshot ? { shellSnapshot: input.shellSnapshot } : {}),
        ...(input.slots ? { slots: input.slots } : {}),
      }),
    ),
    updateTemplate: vi.fn(async (templateId: string, patch: UpdateTemplateRequest) =>
      makeSchema({ id: templateId, ...patch }),
    ),
    deleteTemplate: vi.fn(async () => undefined),
    applyTemplate: vi.fn(
      async (templateId: string): Promise<ApplyTemplateResponse> => ({
        templateId,
        page: makePage(),
        insertedBlockCount: 1,
      }),
    ),
    ...overrides,
  };
}

describe('templateStore 列表加载', () => {
  it('fetchTemplates 拉取成功后写入列表并结束加载态', async () => {
    const item = makeListItem();
    const fetcher = makeFetcher({ listTemplates: vi.fn(async () => [item]) });
    const store = createTemplateStore(() => fetcher);

    await store.getState().fetchTemplates();

    expect(fetcher.listTemplates).toHaveBeenCalledTimes(1);
    expect(store.getState().templates).toEqual([item]);
    expect(store.getState().loading).toBe(false);
    expect(store.getState().error).toBeNull();
  });

  it('fetchTemplates 失败时记录错误并结束加载态', async () => {
    const fetcher = makeFetcher({
      listTemplates: vi.fn(async () => {
        throw new Error('网络断开');
      }),
    });
    const store = createTemplateStore(() => fetcher);

    await store.getState().fetchTemplates();

    expect(store.getState().templates).toEqual([]);
    expect(store.getState().loading).toBe(false);
    expect(store.getState().error).toContain('模板列表加载失败');
    expect(store.getState().error).toContain('网络断开');
  });

  it('设置分类筛选与关键词', () => {
    const store = createTemplateStore(() => makeFetcher());

    store.getState().setCategoryFilter('page-skeleton');
    store.getState().setKeyword('CRM');

    expect(store.getState().categoryFilter).toBe('page-skeleton');
    expect(store.getState().keyword).toBe('CRM');
  });
});

describe('templateStore 画布多选状态', () => {
  it('进入多选清空选择，支持反选、全选与退出', () => {
    const store = createTemplateStore(() => makeFetcher());

    store.getState().setSelectMode(true);
    expect(store.getState().selectMode).toBe(true);

    store.getState().toggleBlockSelected('b1');
    store.getState().toggleBlockSelected('b2');
    expect(store.getState().selectedBlockIds).toEqual(['b1', 'b2']);

    store.getState().toggleBlockSelected('b1');
    expect(store.getState().selectedBlockIds).toEqual(['b2']);

    store.getState().selectBlocks(['b3', 'b2', 'b3', '']);
    expect(store.getState().selectedBlockIds).toEqual(['b3', 'b2']);

    store.getState().clearSelection();
    expect(store.getState().selectedBlockIds).toEqual([]);

    store.getState().toggleBlockSelected('b1');
    store.getState().setSelectMode(false);
    expect(store.getState().selectMode).toBe(false);
    expect(store.getState().selectedBlockIds).toEqual([]);
  });

  it('切换 includeShell 开关', () => {
    const store = createTemplateStore(() => makeFetcher());

    store.getState().setIncludeShell(true);
    expect(store.getState().includeShell).toBe(true);
  });
});

describe('templateStore saveSelectionAsTemplate', () => {
  it('名称为空时拒绝保存', async () => {
    const fetcher = makeFetcher();
    const store = createTemplateStore(() => fetcher);

    const created = await store.getState().saveSelectionAsTemplate({
      name: '   ',
      category: 'module-group',
      blocks: [makeBlock('b1')],
    });

    expect(created).toBeNull();
    expect(fetcher.createTemplate).not.toHaveBeenCalled();
    expect(store.getState().error).toBe('请填写模板名称');
  });

  it('没有已选模块时拒绝保存', async () => {
    const fetcher = makeFetcher();
    const store = createTemplateStore(() => fetcher);

    const created = await store.getState().saveSelectionAsTemplate({
      name: '空模板',
      category: 'module-group',
      blocks: [],
    });

    expect(created).toBeNull();
    expect(fetcher.createTemplate).not.toHaveBeenCalled();
    expect(store.getState().error).toContain('请先勾选');
  });

  it('includeShell 为 true 时透传壳层快照', async () => {
    const fetcher = makeFetcher();
    const store = createTemplateStore(() => fetcher);
    const shellSnapshot = { viewport: { preset: '1440x900' as const, width: 1440, height: 900 } };

    await store.getState().saveSelectionAsTemplate({
      name: '整页骨架',
      category: 'page-skeleton',
      blocks: [makeBlock('b1')],
      shellSnapshot,
      includeShell: true,
    });

    const payload = vi.mocked(fetcher.createTemplate).mock.calls[0]![0];
    expect(payload.shellSnapshot).toEqual(shellSnapshot);
  });

  it('includeShell 为 false 时不透传壳层快照', async () => {
    const fetcher = makeFetcher();
    const store = createTemplateStore(() => fetcher);
    const shellSnapshot = { viewport: { preset: '1440x900' as const, width: 1440, height: 900 } };

    await store.getState().saveSelectionAsTemplate({
      name: '模块组合',
      category: 'module-group',
      blocks: [makeBlock('b1')],
      shellSnapshot,
      includeShell: false,
    });

    const payload = vi.mocked(fetcher.createTemplate).mock.calls[0]![0];
    expect(payload.shellSnapshot).toBeUndefined();
  });

  it('保存成功后写入列表、退出多选并清空选择', async () => {
    const fetcher = makeFetcher();
    const store = createTemplateStore(() => fetcher);
    store.setState({ selectMode: true, selectedBlockIds: ['b1', 'b2'], templates: [makeListItem({ id: 'old' })] });

    const created = await store.getState().saveSelectionAsTemplate({
      name: '  筛选组合  ',
      description: '  适合列表页  ',
      category: 'module-group',
      tags: [' 列表 ', ''],
      blocks: [makeBlock('b1', [makeBlock('b1-child')])],
      slots: [
        { id: 'slot-1', label: '  顶部概览  ', insertIndex: 1 },
        { id: 'slot-2', label: '   ', insertIndex: 0 },
      ],
      includeShell: false,
    });

    expect(created).not.toBeNull();
    const payload = vi.mocked(fetcher.createTemplate).mock.calls[0]![0];
    expect(payload.name).toBe('筛选组合');
    expect(payload.description).toBe('适合列表页');
    expect(payload.tags).toEqual(['列表']);
    expect(payload.slots).toEqual([{ id: 'slot-1', label: '顶部概览', insertIndex: 1 }]);

    const state = store.getState();
    expect(state.templates[0]!.name).toBe('筛选组合');
    expect(state.templates[0]!.blockCount).toBe(2);
    expect(state.templates[0]!.slotCount).toBe(1);
    expect(state.templates.some((template) => template.id === 'old')).toBe(true);
    expect(state.selectMode).toBe(false);
    expect(state.selectedBlockIds).toEqual([]);
  });

  it('保存失败时返回 null 并记录错误', async () => {
    const fetcher = makeFetcher({
      createTemplate: vi.fn(async () => {
        throw new Error('磁盘只读');
      }),
    });
    const store = createTemplateStore(() => fetcher);

    const created = await store.getState().saveSelectionAsTemplate({
      name: '失败模板',
      category: 'module-group',
      blocks: [makeBlock('b1')],
    });

    expect(created).toBeNull();
    expect(store.getState().error).toContain('保存模板失败');
    expect(store.getState().error).toContain('磁盘只读');
  });
});

describe('templateStore renameTemplate / deleteTemplate', () => {
  it('重命名会去掉首尾空格并更新列表', async () => {
    const fetcher = makeFetcher();
    const store = createTemplateStore(() => fetcher);
    store.setState({ templates: [makeListItem()] });

    const ok = await store.getState().renameTemplate('tpl-1', '  新名字  ');

    expect(ok).toBe(true);
    expect(fetcher.updateTemplate).toHaveBeenCalledWith('tpl-1', { name: '新名字' });
    expect(store.getState().templates[0]!.name).toBe('新名字');
  });

  it('重命名空名称时拒绝', async () => {
    const fetcher = makeFetcher();
    const store = createTemplateStore(() => fetcher);

    const ok = await store.getState().renameTemplate('tpl-1', '   ');

    expect(ok).toBe(false);
    expect(fetcher.updateTemplate).not.toHaveBeenCalled();
    expect(store.getState().error).toBe('模板名称不能为空');
  });

  it('删除成功后从列表移除', async () => {
    const fetcher = makeFetcher();
    const store = createTemplateStore(() => fetcher);
    store.setState({ templates: [makeListItem(), makeListItem({ id: 'tpl-2', name: '模板二' })] });

    const ok = await store.getState().deleteTemplate('tpl-1');

    expect(ok).toBe(true);
    expect(fetcher.deleteTemplate).toHaveBeenCalledWith('tpl-1');
    expect(store.getState().templates.map((template) => template.id)).toEqual(['tpl-2']);
    expect(store.getState().deletingTemplateId).toBeNull();
  });

  it('删除失败时保留模板并提示', async () => {
    const fetcher = makeFetcher({
      deleteTemplate: vi.fn(async () => {
        throw new Error('文件被占用');
      }),
    });
    const store = createTemplateStore(() => fetcher);
    store.setState({ templates: [makeListItem()] });

    const ok = await store.getState().deleteTemplate('tpl-1');

    expect(ok).toBe(false);
    expect(store.getState().templates).toHaveLength(1);
    expect(store.getState().deletingTemplateId).toBeNull();
    expect(store.getState().error).toContain('删除模板失败');
    expect(store.getState().error).toContain('文件被占用');
  });
});

describe('templateStore applyTemplateToPage', () => {
  it('组装追加请求并记录套用结果', async () => {
    const response: ApplyTemplateResponse = {
      templateId: 'tpl-1',
      page: makePage(),
      insertedBlockCount: 2,
    };
    const fetcher = makeFetcher({ applyTemplate: vi.fn(async () => response) });
    const store = createTemplateStore(() => fetcher);

    const result = await store.getState().applyTemplateToPage({
      templateId: 'tpl-1',
      pageId: 'page-1',
      mode: 'append',
      targetVariantId: 'v-a',
      insertIndex: 1,
    });

    expect(result).toEqual(response);
    expect(fetcher.applyTemplate).toHaveBeenCalledWith('tpl-1', {
      pageId: 'page-1',
      mode: 'append',
      targetVariantId: 'v-a',
      insertIndex: 1,
    });
    expect(store.getState().lastApply).toEqual(response);
    expect(store.getState().applyingTemplateId).toBeNull();
  });

  it('替换模式不携带未提供的可选字段', async () => {
    const fetcher = makeFetcher();
    const store = createTemplateStore(() => fetcher);

    await store.getState().applyTemplateToPage({
      templateId: 'tpl-1',
      pageId: 'page-1',
      mode: 'replace',
    });

    expect(fetcher.applyTemplate).toHaveBeenCalledWith('tpl-1', { pageId: 'page-1', mode: 'replace' });
  });

  it('没有页面时拒绝套用', async () => {
    const fetcher = makeFetcher();
    const store = createTemplateStore(() => fetcher);

    const result = await store.getState().applyTemplateToPage({
      templateId: 'tpl-1',
      pageId: '',
      mode: 'append',
    });

    expect(result).toBeNull();
    expect(fetcher.applyTemplate).not.toHaveBeenCalled();
    expect(store.getState().error).toContain('请先在画布中打开一个页面');
  });

  it('套用失败时清空进行态并提示', async () => {
    const fetcher = makeFetcher({
      applyTemplate: vi.fn(async () => {
        throw new Error('模板不存在');
      }),
    });
    const store = createTemplateStore(() => fetcher);

    const result = await store.getState().applyTemplateToPage({
      templateId: 'tpl-1',
      pageId: 'page-1',
      mode: 'append',
    });

    expect(result).toBeNull();
    expect(store.getState().applyingTemplateId).toBeNull();
    expect(store.getState().error).toContain('套用模板失败');
    expect(store.getState().error).toContain('模板不存在');
  });
});
