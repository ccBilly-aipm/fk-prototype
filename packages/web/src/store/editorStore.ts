import {
  activeVariantOf,
  cloneBlocksWithIds,
  createBlock,
  createId,
  findBlock,
  insertBlock,
  removeBlock,
  updateBlock,
  walkBlocks,
} from '@fk/shared';
import type { BlockLayout, BlockNode, BlockType, PageDocument, ProjectDocument, WsEvent } from '@fk/shared';
import { create } from 'zustand';
import { api, connectWs } from '../api/client';
import type { WsConnection, WsStatus } from '../api/client';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface BlockTarget {
  parentId?: string;
  index?: number;
}

export interface BlockMetaPatch {
  hidden?: boolean;
  marked?: boolean;
  locked?: boolean;
  layout?: BlockLayout;
}

type RealtimeListener = (event: WsEvent) => void | Promise<void>;
const realtimeListeners = new Set<RealtimeListener>();

/** 订阅实时事件（供壳层/站点树/模板/探索等 store 热刷新），返回取消订阅函数。 */
export function subscribeRealtimeEvents(listener: RealtimeListener): () => void {
  realtimeListeners.add(listener);
  return () => {
    realtimeListeners.delete(listener);
  };
}

async function notifyRealtimeListeners(event: WsEvent): Promise<void> {
  for (const listener of realtimeListeners) {
    try {
      await listener(event);
    } catch {
      // 单个订阅者异常不影响其他订阅者与主流程
    }
  }
}

interface HistoryEntry {
  pageId: string;
  doc: PageDocument;
}

export const AUTOSAVE_DELAY_MS = 500;
export const RECONCILE_DELAY_MS = 600;
const HISTORY_LIMIT = 100;

export interface EditorState {
  project: ProjectDocument | null;
  currentPage: PageDocument | null;
  activeVariantId: string | null;
  selectedBlockId: string | null;
  loading: boolean;
  loadError: string | null;
  saveStatus: SaveStatus;
  wsStatus: WsStatus;
  past: HistoryEntry[];
  future: HistoryEntry[];
  htmlBlockVersion: Record<string, number>;

  loadProject: () => Promise<void>;
  loadPage: (pageId: string) => Promise<void>;
  applyRemotePage: (doc: PageDocument) => void;
  setActiveVariant: (variantId: string) => void;
  setPrimaryVariant: (variantId: string) => void;
  selectBlock: (blockId: string | null) => void;
  addBlock: (type: BlockType, target?: BlockTarget, props?: Record<string, unknown>) => BlockNode;
  removeBlock: (blockId: string) => void;
  moveBlock: (blockId: string, target?: BlockTarget) => void;
  duplicateBlock: (blockId: string) => void;
  updateBlockProps: (blockId: string, patch: Record<string, unknown>) => void;
  updateBlockMeta: (blockId: string, patch: BlockMetaPatch) => void;
  toggleHidden: (blockId: string) => void;
  toggleMarked: (blockId: string) => void;
  undo: () => void;
  redo: () => void;
  // 把当前页的未保存改动全部落盘后才 resolve；存快照、恢复快照、切页前都应先 await 它
  saveNow: () => Promise<boolean>;
  savePreviewPage: (baseline: PageDocument, draft: PageDocument) => Promise<PageDocument>;
}

let saveTimer: number | undefined;
let reconcileTimer: number | undefined;
let inflight: Promise<boolean> | null = null;
let dirty = false;
let loadToken = 0;
const missedPages = new Set<string>();

export function hasPendingSave(): boolean {
  return dirty || inflight !== null;
}

function markDirty(): void {
  dirty = true;
  if (saveTimer !== undefined) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = undefined;
    void flushSave();
  }, AUTOSAVE_DELAY_MS);
}

async function persistPage(page: PageDocument, init: RequestInit = {}, retryOnFailure = true): Promise<boolean> {
  useEditorStore.setState({ saveStatus: 'saving' });
  try {
    await api.savePage(page.id, page, init);
    useEditorStore.setState({ saveStatus: 'saved' });
    return true;
  } catch {
    if (retryOnFailure) dirty = true;
    useEditorStore.setState({ saveStatus: 'error' });
    return false;
  }
}

function trackPageSave(save: Promise<boolean>): Promise<boolean> {
  const run = save.finally(() => {
    if (inflight === run) inflight = null;
  });
  inflight = run;
  return run;
}

async function flushSave(): Promise<boolean> {
  if (saveTimer !== undefined) {
    window.clearTimeout(saveTimer);
    saveTimer = undefined;
  }
  // 正在写的这一次还没返回前不能再发一次，否则旧内容可能后到并覆盖新内容
  if (inflight) await inflight;
  if (!dirty) return true;
  const page = useEditorStore.getState().currentPage;
  dirty = false;
  if (!page) return true;
  return trackPageSave(persistPage(page));
}

export function samePageContent(a: PageDocument, b: PageDocument): boolean {
  return a === b || JSON.stringify({ ...a, updatedAt: '' }) === JSON.stringify({ ...b, updatedAt: '' });
}

export class PreviewPageConflictError extends Error {
  constructor() {
    super('正式稿在预览期间已更新，请重新进入预览');
  }
}

function reconcileLater(pageId: string): void {
  missedPages.add(pageId);
  if (reconcileTimer !== undefined) window.clearTimeout(reconcileTimer);
  reconcileTimer = window.setTimeout(() => {
    reconcileTimer = undefined;
    const pageIds = [...missedPages];
    missedPages.clear();
    for (const id of pageIds) void refreshRemotePage(id);
  }, RECONCILE_DELAY_MS);
}

// 远端事件不丢弃只延后：本地有未落盘改动时先等保存完成，再按磁盘内容决定是否覆盖
async function refreshRemotePage(pageId: string): Promise<void> {
  const before = useEditorStore.getState().currentPage;
  if (!before || before.id !== pageId) return;
  if (hasPendingSave()) return reconcileLater(pageId);
  let doc: PageDocument;
  try {
    doc = await api.getPage(pageId);
  } catch {
    return;
  }
  const current = useEditorStore.getState().currentPage;
  if (!current || current.id !== pageId) return;
  if (current !== before || hasPendingSave()) return reconcileLater(pageId);
  useEditorStore.getState().applyRemotePage(doc);
}

async function resyncAfterReconnect(): Promise<void> {
  await flushSave();
  await useEditorStore.getState().loadProject();
  const pageId = useEditorStore.getState().currentPage?.id;
  if (pageId) await refreshRemotePage(pageId);
}

function flushOnExit(): void {
  if (!dirty) return;
  const page = useEditorStore.getState().currentPage;
  if (page) void persistPage(page, { keepalive: true });
}

function currentBlocksOf(doc: PageDocument | null, variantId: string | null): BlockNode[] {
  return (doc && activeVariantOf(doc, variantId)?.blocks) || [];
}

function placeBlock(blocks: BlockNode[], block: BlockNode, target: BlockTarget = {}): BlockNode[] {
  if (!target.parentId) return insertBlock(blocks, block, target.index);
  const placed = updateBlock(blocks, target.parentId, (parent) => ({
    ...parent,
    children: insertBlock(parent.children ?? [], block, target.index),
  }));
  return placed ?? insertBlock(blocks, block, target.index);
}

export const useEditorStore = create<EditorState>()((set, get) => {
  const commit = (next: PageDocument | null, patch: Partial<EditorState> = {}) => {
    const { currentPage, past } = get();
    if (!currentPage || !next || next === currentPage) return;
    set({
      currentPage: next,
      past: [...past, { pageId: currentPage.id, doc: currentPage }].slice(-HISTORY_LIMIT),
      future: [],
      ...patch,
    });
    markDirty();
  };

  const editActiveBlocks = (fn: (blocks: BlockNode[]) => BlockNode[] | null, patch?: Partial<EditorState>) => {
    const { currentPage, activeVariantId } = get();
    if (!currentPage) return;
    const variant = activeVariantOf(currentPage, activeVariantId);
    if (!variant) return;
    const blocks = fn(variant.blocks);
    if (!blocks) return;
    commit(
      {
        ...currentPage,
        variants: currentPage.variants.map((v) => (v.id === variant.id ? { ...v, blocks } : v)),
        updatedAt: new Date().toISOString(),
      },
      patch,
    );
  };

  const clearSelectionIfGone = (doc: PageDocument, variantId: string | null, selectedId: string | null) =>
    selectedId && !findBlock(currentBlocksOf(doc, variantId), selectedId) ? null : selectedId;

  return {
    project: null,
    currentPage: null,
    activeVariantId: null,
    selectedBlockId: null,
    loading: false,
    loadError: null,
    saveStatus: 'idle',
    wsStatus: 'closed',
    past: [],
    future: [],
    htmlBlockVersion: {},

    loadProject: async () => {
      try {
        const project = await api.getProject();
        set({ project, loadError: null });
        if (!get().currentPage && project.pages[0]) await get().loadPage(project.pages[0].id);
      } catch (error) {
        set({ loadError: error instanceof Error ? error.message : String(error) });
      }
    },

    loadPage: async (pageId: string) => {
      // 上一页的改动没存成功就留在原地，避免静默丢失
      if (!(await flushSave())) return;
      const token = ++loadToken;
      set({ loading: true, loadError: null });
      try {
        const doc = await api.getPage(pageId);
        if (token !== loadToken) return;
        if (dirty && !(await flushSave())) {
          set({ loading: false });
          return;
        }
        set({
          currentPage: doc,
          activeVariantId: doc.activeVariantId,
          selectedBlockId: null,
          past: [],
          future: [],
          loading: false,
          saveStatus: 'idle',
        });
      } catch (error) {
        if (token !== loadToken) return;
        set({ loading: false, loadError: error instanceof Error ? error.message : String(error) });
      }
    },

    applyRemotePage: (doc) => {
      const { currentPage, activeVariantId, selectedBlockId } = get();
      if (!currentPage || currentPage.id !== doc.id) return;
      // 自己保存后听到的回声、内容没变，不动状态，撤销栈也就不会被清空
      if (JSON.stringify(currentPage) === JSON.stringify(doc)) return;
      const nextVariantId =
        activeVariantId && doc.variants.some((v) => v.id === activeVariantId) ? activeVariantId : doc.activeVariantId;
      set({
        currentPage: doc,
        activeVariantId: nextVariantId,
        selectedBlockId: clearSelectionIfGone(doc, nextVariantId, selectedBlockId),
        past: [],
        future: [],
      });
    },

    setActiveVariant: (variantId) => {
      if (!get().currentPage?.variants.some((v) => v.id === variantId)) return;
      set({ activeVariantId: variantId, selectedBlockId: null, past: [], future: [] });
    },

    setPrimaryVariant: (variantId) => {
      const { currentPage, activeVariantId } = get();
      if (!currentPage || !currentPage.variants.some((v) => v.id === variantId)) return;
      commit({ ...currentPage, activeVariantId: variantId }, { activeVariantId: variantId });
      if (activeVariantId !== variantId) set({ selectedBlockId: null });
    },

    selectBlock: (blockId) => set({ selectedBlockId: blockId }),

    addBlock: (type, target = {}, props) => {
      const block: BlockNode = createBlock(type, props);
      editActiveBlocks((blocks) => placeBlock(blocks, block, target));
      set({ selectedBlockId: block.id });
      return block;
    },

    removeBlock: (blockId) =>
      editActiveBlocks(
        (blocks) => removeBlock(blocks, blockId),
        get().selectedBlockId === blockId ? { selectedBlockId: null } : undefined,
      ),

    moveBlock: (blockId, target = {}) => {
      const block = findBlock(currentBlocksOf(get().currentPage, get().activeVariantId), blockId);
      if (!block) return;
      if (target.parentId && (target.parentId === blockId || findBlock(block.children ?? [], target.parentId))) return;
      editActiveBlocks((blocks) => {
        const removed = removeBlock(blocks, blockId);
        return removed ? placeBlock(removed, block, target) : null;
      });
    },

    duplicateBlock: (blockId) => {
      const blocks = currentBlocksOf(get().currentPage, get().activeVariantId);
      let source: BlockNode | null = null;
      let parent: BlockNode | null = null;
      let index = -1;
      walkBlocks(blocks, (block, parentNode, i) => {
        if (block.id === blockId) {
          source = block;
          parent = parentNode;
          index = i;
        }
      });
      if (!source) return;
      const copy = cloneBlocksWithIds([source], createId)[0]!;
      editActiveBlocks((list) => placeBlock(list, copy, { parentId: parent?.id, index: index + 1 }));
      set({ selectedBlockId: copy.id });
    },

    updateBlockProps: (blockId, patch) =>
      editActiveBlocks((blocks) =>
        updateBlock(blocks, blockId, (block) => ({
          ...block,
          props: { ...block.props, ...patch },
        } as BlockNode)),
      ),

    updateBlockMeta: (blockId, patch) =>
      editActiveBlocks((blocks) => updateBlock(blocks, blockId, (block) => ({ ...block, ...patch }) as BlockNode)),

    toggleHidden: (blockId) => {
      const block = findBlock(currentBlocksOf(get().currentPage, get().activeVariantId), blockId);
      if (block) get().updateBlockMeta(blockId, { hidden: !block.hidden });
    },

    toggleMarked: (blockId) => {
      const block = findBlock(currentBlocksOf(get().currentPage, get().activeVariantId), blockId);
      if (block) get().updateBlockMeta(blockId, { marked: !block.marked });
    },

    undo: () => {
      const { past, future, currentPage } = get();
      const entry = past.at(-1);
      if (!currentPage || !entry) return;
      set({
        currentPage: entry.doc,
        past: past.slice(0, -1),
        future: [...future, { pageId: currentPage.id, doc: currentPage }],
        selectedBlockId: clearSelectionIfGone(entry.doc, get().activeVariantId, get().selectedBlockId),
      });
      markDirty();
    },

    redo: () => {
      const { past, future, currentPage } = get();
      const entry = future.at(-1);
      if (!currentPage || !entry) return;
      set({
        currentPage: entry.doc,
        future: future.slice(0, -1),
        past: [...past, { pageId: currentPage.id, doc: currentPage }],
        selectedBlockId: clearSelectionIfGone(entry.doc, get().activeVariantId, get().selectedBlockId),
      });
      markDirty();
    },

    saveNow: flushSave,

    savePreviewPage: async (baseline, draft) => {
      if (!(await flushSave())) throw new Error('正式稿有待保存的编辑，请稍后重试');
      const disk = await api.getPage(draft.id);
      if (hasPendingSave() || (!samePageContent(disk, baseline) && !samePageContent(disk, draft))) {
        throw new PreviewPageConflictError();
      }
      const saved = samePageContent(disk, draft) ? disk : { ...draft, updatedAt: new Date().toISOString() };
      if (saved !== disk && !(await trackPageSave(persistPage(saved, {}, false)))) {
        throw new Error('写入失败，请重试');
      }
      const { currentPage, activeVariantId, selectedBlockId, past } = get();
      if (currentPage?.id === saved.id && samePageContent(currentPage, baseline) && !hasPendingSave()) {
        set({
          currentPage: saved,
          past: [...past, { pageId: saved.id, doc: currentPage }].slice(-HISTORY_LIMIT),
          future: [],
          selectedBlockId: clearSelectionIfGone(saved, activeVariantId, selectedBlockId),
        });
      }
      return saved;
    },
  };
});

export async function handleRealtimeEvent(event: WsEvent): Promise<void> {
  try {
    switch (event.type) {
      case 'page:changed':
        await refreshRemotePage(event.pageId);
        return;
      case 'project:changed':
        await useEditorStore.getState().loadProject();
        return;
      case 'html-block:changed':
        useEditorStore.setState((s) => ({
          htmlBlockVersion: { ...s.htmlBlockVersion, [event.filename]: (s.htmlBlockVersion[event.filename] ?? 0) + 1 },
        }));
        return;
    }
  } finally {
    await notifyRealtimeListeners(event);
  }
}

let realtime: WsConnection | null = null;
let realtimeHolders = 0;

export function startRealtimeSync(): () => void {
  // main.tsx 与组件 effect 都会调用：按持有者计数，最后一个释放时才真正断开
  if (!realtime) {
    let wasOpen = false;
    realtime = connectWs({
      onStatus: (wsStatus) => {
        // 断线期间的事件会丢，重连后补拉一次；首次加载失败（服务没起来）也靠这里自愈
        const resync = wsStatus === 'open' && (wasOpen || !useEditorStore.getState().project);
        wasOpen = wasOpen || wsStatus === 'open';
        useEditorStore.setState({ wsStatus });
        if (resync) void resyncAfterReconnect().catch(() => undefined);
      },
      onEvent: (event) => {
        void handleRealtimeEvent(event).catch(() => undefined);
      },
    });
    window.addEventListener('pagehide', flushOnExit);
  }
  const connection = realtime;
  realtimeHolders += 1;
  return () => {
    realtimeHolders -= 1;
    if (realtimeHolders > 0 || !connection) return;
    connection.close();
    if (realtime === connection) realtime = null;
    window.removeEventListener('pagehide', flushOnExit);
  };
}
