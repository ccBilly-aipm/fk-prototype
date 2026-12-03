import type { PageDocument } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../api/client';
import { useEditorStore } from '../../store/editorStore';
import { deleteVariant, duplicateVariant, renameVariant } from '../variantOps';

const originalSaveNow = useEditorStore.getState().saveNow;

function makePage(): PageDocument {
  return {
    id: 'account-claim',
    title: '账号归属与分摊',
    breadcrumb: ['费用管理', '账号归属与分摊'],
    activeVariantId: 'v-a',
    variants: [
      { id: 'v-a', name: '方案 A', blocks: [] },
      { id: 'v-b', name: '方案 B', blocks: [] },
    ],
    updatedAt: '2026-12-02T00:00:00.000Z',
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  useEditorStore.setState({
    currentPage: makePage(),
    activeVariantId: 'v-a',
    selectedBlockId: null,
    saveStatus: 'idle',
    past: [],
    future: [],
  });
});

afterEach(() => {
  useEditorStore.setState({
    currentPage: null,
    activeVariantId: null,
    selectedBlockId: null,
    saveStatus: 'idle',
    past: [],
    future: [],
    saveNow: originalSaveNow,
  });
  vi.restoreAllMocks();
});

describe('variantOps 保存时序', () => {
  it('前置保存失败时，复制/重命名/删除全部中止且不写盘', async () => {
    const saveNow = vi.fn(async () => false);
    useEditorStore.setState({ saveNow });
    const savePage = vi.spyOn(api, 'savePage');

    await expect(duplicateVariant('v-a')).resolves.toBeNull();
    await expect(renameVariant('v-a', '方案 A 改版')).resolves.toBe(false);
    await expect(deleteVariant('v-b')).resolves.toBe(false);

    expect(saveNow).toHaveBeenCalledTimes(3);
    expect(savePage).not.toHaveBeenCalled();
    const page = useEditorStore.getState().currentPage!;
    expect(page.variants.map((variant) => variant.id)).toEqual(['v-a', 'v-b']);
    expect(page.variants.map((variant) => variant.name)).toEqual(['方案 A', '方案 B']);
  });

  it('复制方案先保存再写盘，副本不改变主方案并同步保存状态', async () => {
    const saveNow = vi.fn(async () => true);
    useEditorStore.setState({ saveNow });
    const savePage = vi.spyOn(api, 'savePage').mockImplementation(async (_pageId, page) => page);

    const copyId = await duplicateVariant('v-a', { activate: true });

    expect(copyId).toBeTruthy();
    expect(saveNow.mock.invocationCallOrder[0]).toBeLessThan(savePage.mock.invocationCallOrder[0]!);
    expect(savePage).toHaveBeenCalledTimes(1);
    const page = useEditorStore.getState().currentPage!;
    expect(page.activeVariantId).toBe('v-a');
    expect(useEditorStore.getState().activeVariantId).toBe(copyId);
    expect(page.variants.map((variant) => variant.name)).toEqual(['方案 A', '方案 A（副本）', '方案 B']);
    expect(useEditorStore.getState().saveStatus).toBe('saved');
  });

  it('重命名与删除同样先保存后写盘', async () => {
    const saveNow = vi.fn(async () => true);
    useEditorStore.setState({ saveNow });
    const savePage = vi.spyOn(api, 'savePage').mockImplementation(async (_pageId, page) => page);

    await expect(renameVariant('v-a', '方案 A（紧凑版）')).resolves.toBe(true);
    expect(saveNow.mock.invocationCallOrder[0]).toBeLessThan(savePage.mock.invocationCallOrder[0]!);
    expect(useEditorStore.getState().currentPage!.variants[0]!.name).toBe('方案 A（紧凑版）');

    await expect(deleteVariant('v-b')).resolves.toBe(true);
    expect(savePage).toHaveBeenCalledTimes(2);
    expect(useEditorStore.getState().currentPage!.variants.map((variant) => variant.id)).toEqual(['v-a']);
    expect(useEditorStore.getState().saveStatus).toBe('saved');
  });
});
