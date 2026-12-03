import { activeVariantOf, updateBlock } from '@fk/shared';
import type { AppShellSchema, BlockNode, PageDocument, SiteTreeSchema } from '@fk/shared';
import { create } from 'zustand';
import { api } from '../api/client';
import { initialInteractions } from '../features/preview/filterRows';
import type { PreviewInteractionState } from '../features/preview/filterRows';
import { previewDraftDocument } from '../features/preview/previewDraftDocument';
import { PreviewPageConflictError, samePageContent, useEditorStore } from './editorStore';

export interface PreviewPageDraft {
  doc: PageDocument;
  interactions: PreviewInteractionState;
  tablePages: ReadonlyMap<string, number>;
}

export interface PreviewPageEntry {
  initial: PreviewPageDraft;
  draft: PreviewPageDraft;
  saved: PageDocument;
  variantId: string | null;
}

interface Operation {
  pageId: string;
  previous: PreviewPageDraft;
}

interface PreviewSession {
  id: symbol;
  entryPageId: string;
  pageId: string;
  navId?: string;
  sidebarCollapsed?: boolean;
  pages: ReadonlyMap<string, PreviewPageEntry>;
  shell?: AppShellSchema;
  tree: SiteTreeSchema;
  history: Operation[];
  resetVersion: number;
}

interface PreviewState {
  session: PreviewSession | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  start: (page: PageDocument, variantId: string | null, options?: { shell?: AppShellSchema; tree?: SiteTreeSchema }) => void;
  close: () => void;
  navigate: (pageId: string, navId?: string) => Promise<void>;
  updateProps: (sessionId: symbol, pageId: string, blockId: string, patch: Record<string, unknown>) => void;
  updateInteractions: (
    sessionId: symbol, pageId: string, update: (state: PreviewInteractionState) => PreviewInteractionState, resetPagination: boolean,
  ) => void;
  setTablePage: (sessionId: symbol, pageId: string, blockId: string, page: number) => void;
  toggleSidebar: () => void;
  undo: () => void;
  reset: () => void;
  save: () => Promise<boolean>;
}

function makeEntry(doc: PageDocument, variantId: string | null): PreviewPageEntry {
  const initial = { doc: structuredClone(doc), interactions: initialInteractions, tablePages: new Map() };
  return { initial, draft: initial, saved: initial.doc, variantId };
}

function patchProps(entry: PreviewPageEntry, blockId: string, patch: Record<string, unknown>): PreviewPageDraft {
  const { draft } = entry;
  const variant = activeVariantOf(draft.doc, entry.variantId);
  if (!variant) return draft;
  let resetsPagination = false;
  const blocks = updateBlock(variant.blocks, blockId, (block) => {
    const props = { ...block.props, ...structuredClone(patch) };
    if (JSON.stringify(props) === JSON.stringify(block.props)) return block;
    resetsPagination = block.type === 'StatusTabs';
    return { ...block, props } as BlockNode;
  });
  if (!blocks) return draft;
  return {
    ...draft,
    doc: { ...draft.doc, variants: draft.doc.variants.map((v) => v === variant ? { ...v, blocks } : v) },
    tablePages: resetsPagination ? new Map() : draft.tablePages,
  };
}

export function changedPreviewPages(session: PreviewSession | null): PreviewPageEntry[] {
  if (!session) return [];
  return [...session.pages.values()].filter((entry) => !samePageContent(previewDraftDocument(entry), entry.saved));
}

function applyInteractions(entry: PreviewPageEntry, next: PreviewInteractionState, resetPagination: boolean): PreviewPageDraft {
  const { draft } = entry;
  if (JSON.stringify(draft.interactions) === JSON.stringify(next)) return draft;
  return {
    ...draft,
    interactions: next,
    tablePages: resetPagination ? new Map() : draft.tablePages,
  };
}

export const usePreviewStore = create<PreviewState>()((set, get) => {
  let navigation = 0;

  const edit = (sessionId: symbol, pageId: string, action: (entry: PreviewPageEntry) => PreviewPageDraft) => {
    const { session, saving } = get();
    if (saving || !session || session.id !== sessionId || session.pageId !== pageId) return;
    const entry = session.pages.get(pageId);
    if (!entry) return;
    const draft = action(entry);
    if (draft === entry.draft) return;
    const pages = new Map(session.pages).set(pageId, { ...entry, draft });
    const history = [...session.history.slice(-99), { pageId, previous: entry.draft }];
    set({ session: { ...session, pages, history }, error: null });
  };

  return {
    session: null,
    loading: false,
    saving: false,
    error: null,
    start: (page, variantId, options) => {
      if (get().session) return;
      set({
        session: {
          id: Symbol(), entryPageId: page.id, pageId: page.id,
          pages: new Map([[page.id, makeEntry(page, variantId)]]),
          shell: options?.shell && structuredClone(options.shell),
          tree: structuredClone(options?.tree ?? { nodes: [], interactions: [] }),
          history: [], resetVersion: 0,
        },
        loading: false,
        error: null,
      });
    },
    close: () => {
      if (get().saving) return;
      navigation += 1;
      set({ session: null, loading: false, error: null });
    },
    navigate: async (pageId, navId) => {
      const { session, saving } = get();
      if (!session || saving) return;
      const token = ++navigation;
      if (session.pages.has(pageId)) {
        set({ session: { ...session, pageId, navId }, loading: false, error: null });
        return;
      }
      set({ loading: true, error: null });
      try {
        const doc = await api.getPage(pageId);
        const current = get().session;
        if (token !== navigation || current?.id !== session.id) return;
        const pages = new Map(current.pages).set(pageId, makeEntry(doc, doc.activeVariantId));
        set({ session: { ...current, pageId, navId, pages }, loading: false });
      } catch (cause) {
        if (token !== navigation || get().session?.id !== session.id) return;
        set({ error: `页面加载失败：${cause instanceof Error ? cause.message : String(cause)}`, loading: false });
      }
    },
    updateProps: (sessionId, pageId, blockId, patch) =>
      edit(sessionId, pageId, (entry) => patchProps(entry, blockId, patch)),
    updateInteractions: (sessionId, pageId, update, resetPagination) =>
      edit(sessionId, pageId, (entry) => applyInteractions(entry, update(entry.draft.interactions), resetPagination)),
    setTablePage: (sessionId, pageId, blockId, page) =>
      edit(sessionId, pageId, ({ draft }) => ({
        ...draft, tablePages: new Map(draft.tablePages).set(blockId, page),
      })),
    toggleSidebar: () => {
      const { session, saving } = get();
      if (!session?.shell || saving) return;
      const collapsed = session.sidebarCollapsed ?? session.shell.sidebar.collapsed;
      set({ session: { ...session, sidebarCollapsed: !collapsed } });
    },
    undo: () => {
      const { session, saving } = get();
      const operation = session?.history.at(-1);
      if (!session || !operation || saving) return;
      navigation += 1;
      const { pageId, previous } = operation;
      const entry = session.pages.get(pageId)!;
      const pages = new Map(session.pages).set(pageId, { ...entry, draft: previous });
      const navId = pageId === session.pageId ? session.navId : undefined;
      set({ session: { ...session, pageId, navId, pages, history: session.history.slice(0, -1) }, loading: false, error: null });
    },
    reset: () => {
      const { session, saving } = get();
      if (!session || saving) return;
      navigation += 1;
      const pages = new Map<string, PreviewPageEntry>();
      for (const [id, entry] of session.pages) pages.set(id, { ...entry, draft: entry.initial });
      set({
        session: {
          ...session, pageId: session.entryPageId, navId: undefined, sidebarCollapsed: undefined, pages,
          history: [], resetVersion: session.resetVersion + 1,
        },
        loading: false,
        error: null,
      });
    },
    save: async () => {
      const { session, saving } = get();
      if (!session || saving) return false;
      navigation += 1;
      set({ saving: true, loading: false, error: null });
      let savedCount = 0;
      const conflicts: string[] = [];
      const failures: string[] = [];
      try {
        for (const entry of changedPreviewPages(session)) {
          const title = `「${entry.draft.doc.title}」`;
          try {
            const saved = await useEditorStore.getState().savePreviewPage(entry.saved, previewDraftDocument(entry));
            const current = get().session!;
            const pages = new Map(current.pages).set(saved.id, { ...entry, saved });
            set({ session: { ...current, pages } });
            savedCount += 1;
          } catch (cause) {
            if (cause instanceof PreviewPageConflictError) conflicts.push(title);
            else failures.push(`${title}保存失败：${cause instanceof Error ? cause.message : String(cause)}`);
          }
        }
        if (!conflicts.length && !failures.length) return true;
        const summary = conflicts.length
          ? `已保存 ${savedCount} 页，${conflicts.length} 页因正式稿已更新未保存（${conflicts.join('、')}）`
          : `已保存 ${savedCount} 页`;
        set({ error: [summary, ...failures].join('。') });
        return false;
      } finally {
        set({ saving: false });
      }
    },
  };
});
