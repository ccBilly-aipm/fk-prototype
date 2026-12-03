import { API_ROUTES, countBlocks } from '@fk/shared';
import type {
  BlockNode,
  BlockType,
  CherryPickInsertMode,
  CherryPickMergeRequest,
  CherryPickMergeResponse,
  CreateExplorationRequest,
  ExplorationBatchSchema,
  ExplorationListItem,
  ExplorationVariant,
  SnapshotMeta,
} from '@fk/shared';
import { create } from 'zustand';
import { useEditorStore } from './editorStore';

export const EXPLORATION_BLOCK_LABELS: Record<BlockType, string> = {
  PageHeader: '页面标题',
  KpiGroup: '指标卡',
  Chart: '图表',
  ActionBar: '操作按钮组',
  Notice: '提示与空态',
  StatusTabs: '状态页签',
  FilterBar: '筛选栏',
  DataTable: '数据表格',
  FormSection: '表单',
  GridContainer: '分组容器',
  FreeHtmlBlock: '自由 HTML',
  'modal-drawer': '弹窗 / 抽屉',
  'dropdown-select': '下拉选择',
  'tooltip-field': '悬浮字段',
  'excel-action': 'Excel 下载',
};

export type ExploreFetchStatus = 'idle' | 'loading' | 'ready' | 'error';
export type CherryPickMergeStatus = 'idle' | 'merging' | 'success' | 'error';

export interface ExplorePick {
  variantId: string;
  variantLabel: string;
  blockId: string;
  blockLabel: string;
  order: number;
}

export interface LastMergeResult {
  batchId: string;
  targetPageId: string;
  insertMode: CherryPickInsertMode;
  mergedBlockCount: number;
  snapshot: SnapshotMeta;
}

export interface CreateBatchInput {
  id?: string;
  title: string;
  prompt: string;
  targetPageId: string;
  targetSlotId?: string;
  variants?: ExplorationVariant[];
  variantCount?: number;
  activate?: boolean;
}

export interface CherryPickDraft {
  batchId: string;
  targetPageId: string;
  insertMode: CherryPickInsertMode;
  targetContainerId?: string;
  picks: ExplorePick[];
}

export function variantLetter(index: number): string {
  const normalized = ((index % 26) + 26) % 26;
  return String.fromCharCode(65 + normalized);
}

export function moduleBadgeText(variantIndex: number, blockIndex: number): string {
  return `方案 ${variantLetter(variantIndex)} · 模块 ${blockIndex + 1}`;
}

export function pickKey(variantId: string, blockId: string): string {
  return `${variantId}::${blockId}`;
}

function blockTitleProp(block: BlockNode): string | null {
  const props = block.props as unknown as Record<string, unknown>;
  for (const key of ['title', 'label', 'triggerLabel']) {
    const value = props[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

export function describeExplorationBlock(block: BlockNode): string {
  return blockTitleProp(block) ?? EXPLORATION_BLOCK_LABELS[block.type];
}

export function createPlaceholderVariants(count = 3): ExplorationVariant[] {
  const total = Math.min(8, Math.max(1, Math.trunc(count) || 1));
  return Array.from({ length: total }, (_, index) => ({
    variantId: `v${index + 1}`,
    label: `方案 ${variantLetter(index)} · 待生成`,
    summary: '等待 AI 探索方案写入',
    blocks: [],
  }));
}

function renumberPicks(picks: ExplorePick[]): ExplorePick[] {
  return picks.map((pick, index) => (pick.order === index ? pick : { ...pick, order: index }));
}

export function assembleCherryPickRequest(draft: CherryPickDraft): CherryPickMergeRequest {
  const picks = [...draft.picks]
    .sort((a, b) => a.order - b.order)
    .map((pick, index) => ({ variantId: pick.variantId, blockId: pick.blockId, order: index }));
  const request: CherryPickMergeRequest = {
    batchId: draft.batchId,
    targetPageId: draft.targetPageId.trim(),
    insertMode: draft.insertMode,
    picks,
  };
  const targetContainerId = draft.targetContainerId?.trim();
  if (targetContainerId) request.targetContainerId = targetContainerId;
  return request;
}

export function summarizeBatch(batch: ExplorationBatchSchema): ExplorationListItem {
  return {
    ...batch,
    variantCount: batch.variants.length,
    blockCount: batch.variants.reduce((total, variant) => total + countBlocks(variant.blocks), 0),
  };
}

export function findActiveBatch(state: {
  batches: ExplorationListItem[];
  activeBatchId: string | null;
}): ExplorationListItem | null {
  if (!state.activeBatchId) return null;
  return state.batches.find((batch) => batch.id === state.activeBatchId) ?? null;
}

async function readError(res: Response): Promise<string> {
  try {
    const body: unknown = await res.json();
    if (body && typeof body === 'object') {
      const { error, message } = body as Record<string, unknown>;
      if (typeof message === 'string' && message.trim()) return message;
      if (typeof error === 'string' && error.trim()) return error;
    }
  } catch {
    // 非 JSON 错误体，沿用状态码
  }
  return `HTTP ${res.status}`;
}

export interface ExploreState {
  batches: ExplorationListItem[];
  activeBatchId: string | null;
  picks: ExplorePick[];
  targetPageId: string;
  insertMode: CherryPickInsertMode;
  targetContainerId: string;
  fetchStatus: ExploreFetchStatus;
  error: string | null;
  mergeStatus: CherryPickMergeStatus;
  mergeError: string | null;
  lastMerge: LastMergeResult | null;

  fetchBatches: () => Promise<boolean>;
  createBatch: (input: CreateBatchInput) => Promise<ExplorationBatchSchema | null>;
  deleteBatch: (batchId: string) => Promise<boolean>;
  setActiveBatch: (batchId: string | null) => void;
  togglePickBlock: (variantId: string, blockId: string) => void;
  reorderPicks: (from: number, to: number) => void;
  clearPicks: () => void;
  setTargetPageId: (pageId: string) => void;
  setInsertMode: (mode: CherryPickInsertMode) => void;
  setTargetContainerId: (containerId: string) => void;
  executeCherryPickMerge: () => Promise<CherryPickMergeResponse | null>;
}

export const useExploreStore = create<ExploreState>()((set, get) => {
  const resetMerge = (): Partial<ExploreState> => ({
    mergeStatus: 'idle',
    mergeError: null,
  });

  const editPicks = (next: ExplorePick[], patch: Partial<ExploreState> = {}) => {
    set({ picks: renumberPicks(next), ...resetMerge(), ...patch });
  };

  return {
    batches: [],
    activeBatchId: null,
    picks: [],
    targetPageId: '',
    insertMode: 'append',
    targetContainerId: '',
    fetchStatus: 'idle',
    error: null,
    mergeStatus: 'idle',
    mergeError: null,
    lastMerge: null,

    fetchBatches: async () => {
      set({ fetchStatus: 'loading', error: null });
      try {
        const res = await fetch(API_ROUTES.explorations, { headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error(await readError(res));
        const body: unknown = await res.json();
        if (!Array.isArray(body)) throw new Error('探索批次列表格式不合法');
        const batches = body as ExplorationListItem[];
        const prevId = get().activeBatchId;
        const nextActive = (prevId && batches.find((batch) => batch.id === prevId)) || batches[0] || null;
        if (nextActive?.id === prevId) {
          set({ batches, fetchStatus: 'ready', error: null });
          return true;
        }
        set({
          batches,
          activeBatchId: nextActive?.id ?? null,
          targetPageId: nextActive?.targetPageId ?? '',
          targetContainerId: '',
          picks: [],
          fetchStatus: 'ready',
          error: null,
          ...resetMerge(),
          lastMerge: null,
        });
        return true;
      } catch (error) {
        set({
          fetchStatus: 'error',
          error: error instanceof Error ? error.message : String(error),
        });
        return false;
      }
    },

    createBatch: async (input) => {
      const title = input.title.trim();
      const prompt = input.prompt.trim();
      const targetPageId = input.targetPageId.trim();
      if (!title || !prompt || !targetPageId) {
        set({ error: '创建探索批次需要主题、想法描述与目标页面' });
        return null;
      }
      const variants = input.variants?.length ? input.variants : createPlaceholderVariants(input.variantCount ?? 3);
      const body: CreateExplorationRequest = { title, prompt, targetPageId, variants };
      const batchId = input.id?.trim();
      if (batchId) body.id = batchId;
      const targetSlotId = input.targetSlotId?.trim();
      if (targetSlotId) body.targetSlotId = targetSlotId;

      try {
        const res = await fetch(API_ROUTES.explorations, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json; charset=utf-8',
          },
          body: JSON.stringify(body),
        });
        if (!res.ok) throw new Error(await readError(res));
        const batch = (await res.json()) as ExplorationBatchSchema;
        const item = summarizeBatch(batch);
        const activate = input.activate ?? true;
        const next: Partial<ExploreState> = {
          batches: [item, ...get().batches.filter((existing) => existing.id !== item.id)],
          error: null,
          fetchStatus: 'ready',
        };
        if (activate) {
          next.activeBatchId = item.id;
          next.targetPageId = item.targetPageId;
          next.targetContainerId = '';
          next.picks = [];
          next.lastMerge = null;
          Object.assign(next, resetMerge());
        }
        set(next);
        return batch;
      } catch (error) {
        set({ error: error instanceof Error ? error.message : String(error) });
        return null;
      }
    },

    deleteBatch: async (batchId) => {
      try {
        const res = await fetch(API_ROUTES.exploration(batchId), {
          method: 'DELETE',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) throw new Error(await readError(res));
        const batches = get().batches.filter((batch) => batch.id !== batchId);
        if (get().activeBatchId !== batchId) {
          set({ batches, error: null });
          return true;
        }
        const nextActive = batches[0] ?? null;
        set({
          batches,
          activeBatchId: nextActive?.id ?? null,
          targetPageId: nextActive?.targetPageId ?? '',
          targetContainerId: '',
          picks: [],
          error: null,
          lastMerge: null,
          ...resetMerge(),
        });
        return true;
      } catch (error) {
        set({ error: error instanceof Error ? error.message : String(error) });
        return false;
      }
    },

    setActiveBatch: (batchId) => {
      const { activeBatchId, batches } = get();
      if (batchId === activeBatchId) return;
      const batch = batchId ? batches.find((item) => item.id === batchId) : undefined;
      if (batchId && !batch) return;
      set({
        activeBatchId: batch?.id ?? null,
        targetPageId: batch?.targetPageId ?? '',
        targetContainerId: '',
        picks: [],
        lastMerge: null,
        ...resetMerge(),
      });
    },

    togglePickBlock: (variantId, blockId) => {
      const { batches, activeBatchId, picks } = get();
      const batch = batches.find((item) => item.id === activeBatchId);
      if (!batch) return;
      const variantIndex = batch.variants.findIndex((item) => item.variantId === variantId);
      const variant = batch.variants[variantIndex];
      if (!variant) return;
      const blockIndex = variant.blocks.findIndex((block) => block.id === blockId);
      const block = variant.blocks[blockIndex];
      if (!block) return;

      const key = pickKey(variantId, blockId);
      if (picks.some((pick) => pickKey(pick.variantId, pick.blockId) === key)) {
        editPicks(
          picks.filter((pick) => pickKey(pick.variantId, pick.blockId) !== key),
          { lastMerge: null },
        );
        return;
      }
      const pick: ExplorePick = {
        variantId,
        variantLabel: variant.label,
        blockId,
        blockLabel: `模块 ${blockIndex + 1} · ${describeExplorationBlock(block)}`,
        order: picks.length,
      };
      editPicks([...picks, pick], { lastMerge: null });
    },

    reorderPicks: (from, to) => {
      const { picks } = get();
      if (from === to) return;
      if (from < 0 || from >= picks.length || to < 0 || to >= picks.length) return;
      const next = [...picks];
      const [moved] = next.splice(from, 1);
      if (!moved) return;
      next.splice(to, 0, moved);
      editPicks(next);
    },

    clearPicks: () => {
      if (get().picks.length === 0) return;
      editPicks([]);
    },

    setTargetPageId: (pageId) => set({ targetPageId: pageId }),
    setInsertMode: (mode) => set({ insertMode: mode, ...resetMerge() }),
    setTargetContainerId: (containerId) => set({ targetContainerId: containerId }),

    executeCherryPickMerge: async () => {
      const { batches, activeBatchId, picks, targetPageId, insertMode, targetContainerId } = get();
      const batch = batches.find((item) => item.id === activeBatchId);
      if (!batch) {
        set({ mergeStatus: 'error', mergeError: '请先选择一个探索批次' });
        return null;
      }
      if (picks.length === 0) {
        set({ mergeStatus: 'error', mergeError: '请在画廊中跨方案勾选至少 1 个模块' });
        return null;
      }
      if (!targetPageId.trim()) {
        set({ mergeStatus: 'error', mergeError: '请选择合入的目标页面' });
        return null;
      }
      if (insertMode === 'replace-slot' && !targetContainerId.trim()) {
        set({ mergeStatus: 'error', mergeError: 'replace-slot 合入模式需要填写目标槽位 ID' });
        return null;
      }

      const request = assembleCherryPickRequest({
        batchId: batch.id,
        targetPageId,
        insertMode,
        targetContainerId,
        picks,
      });
      set({ mergeStatus: 'merging', mergeError: null });
      try {
        const res = await fetch(API_ROUTES.explorationMerge(batch.id), {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json; charset=utf-8',
          },
          body: JSON.stringify(request),
        });
        if (!res.ok) throw new Error(await readError(res));
        const body = (await res.json()) as CherryPickMergeResponse;
        // 合入的就是当前打开的页面：直接同步画布，切回「画布」即可看到新模块
        if (useEditorStore.getState().currentPage?.id === body.page.id) {
          useEditorStore.getState().applyRemotePage(body.page);
        }
        set({
          mergeStatus: 'success',
          mergeError: null,
          lastMerge: {
            batchId: batch.id,
            targetPageId: request.targetPageId,
            insertMode,
            mergedBlockCount: body.mergedBlockCount,
            snapshot: body.snapshot,
          },
        });
        return body;
      } catch (error) {
        set({
          mergeStatus: 'error',
          mergeError: error instanceof Error ? error.message : String(error),
        });
        return null;
      }
    },
  };
});
