import { createDefaultAppShell } from '@fk/shared';
import type {
  AppShellSchema,
  ContentSlotConfig,
  NavItem,
  PageOverride,
  TemplateShellSnapshot,
  ViewportPreset,
} from '@fk/shared';
import { create } from 'zustand';
import { fetchAppShell, putAppShell } from '../shell/shellApi';

export type ShellSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export const SHELL_SAVE_DELAY_MS = 400;
export const MIN_CONTENT_SLOT_WIDTH = 320;
export const MIN_CONTENT_SLOT_HEIGHT = 240;

export type NavItemPatch = Partial<Pick<NavItem, 'label' | 'icon' | 'pageId' | 'badge'>>;

export interface ShellState {
  appShell: AppShellSchema;
  activePageId: string;
  loading: boolean;
  loadError: string | null;
  saveStatus: ShellSaveStatus;

  loadAppShell: () => Promise<void>;
  saveAppShell: () => void;
  flushAppShellSave: () => Promise<boolean>;
  applyShellSnapshot: (snapshot: TemplateShellSnapshot) => Promise<boolean>;
  toggleSidebar: () => void;
  setViewportPreset: (preset: ViewportPreset, size?: { width?: number; height?: number }) => void;
  setContentSlotMode: (mode: ContentSlotConfig['mode'], size?: { width?: number; height?: number }) => void;
  updatePageOverride: (pageId: string, patch: PageOverride) => void;
  addNavItem: (item: NavItem, parentId?: string) => void;
  updateNavItem: (navId: string, patch: NavItemPatch) => void;
  removeNavItem: (navId: string) => void;
  setActivePage: (pageId: string) => void;
  setHeaderVisible: (visible: boolean) => void;
  setHeaderTitle: (title: string) => void;
}

export function flattenNavItems(items: NavItem[], depth = 0): Array<{ item: NavItem; depth: number }> {
  return items.flatMap((item) => [{ item, depth }, ...flattenNavItems(item.children ?? [], depth + 1)]);
}

export function findNavItem(items: NavItem[], navId: string): NavItem | undefined {
  for (const item of items) {
    if (item.id === navId) return item;
    const child = item.children ? findNavItem(item.children, navId) : undefined;
    if (child) return child;
  }
  return undefined;
}

export function findNavItemByPageId(items: NavItem[], pageId: string): NavItem | undefined {
  for (const item of items) {
    if (item.pageId === pageId) return item;
    const child = item.children ? findNavItemByPageId(item.children, pageId) : undefined;
    if (child) return child;
  }
  return undefined;
}

function firstNavPageIdOf(items: NavItem[]): string {
  for (const item of items) {
    if (item.pageId) return item.pageId;
    const nested = firstNavPageIdOf(item.children ?? []);
    if (nested) return nested;
  }
  return '';
}

export function firstNavPageId(shell: AppShellSchema): string {
  return firstNavPageIdOf(shell.sidebar.items);
}

export function resolveHeaderTitle(shell: AppShellSchema, pageId: string): string {
  if (shell.header.allowPageOverride && pageId) {
    const override = shell.pageOverrides[pageId];
    if (override?.headerTitle) return override.headerTitle;
  }
  return shell.header.title;
}

export function resolveActiveNavId(shell: AppShellSchema, pageId: string): string | undefined {
  if (!pageId) return undefined;
  const overrideId = shell.pageOverrides[pageId]?.activeNavId;
  if (overrideId && findNavItem(shell.sidebar.items, overrideId)) return overrideId;
  return findNavItemByPageId(shell.sidebar.items, pageId)?.id;
}

export function defaultContentSlotSize(shell: AppShellSchema): { width: number; height: number } {
  const sidebarWidth = shell.sidebar.visible
    ? shell.sidebar.collapsed
      ? shell.sidebar.collapsedWidth
      : shell.sidebar.width
    : 0;
  const headerHeight = shell.header.visible ? shell.header.height : 0;
  const padding = shell.contentSlot.padding;
  return {
    width: Math.max(MIN_CONTENT_SLOT_WIDTH, shell.viewport.width - sidebarWidth - padding * 2),
    height: Math.max(MIN_CONTENT_SLOT_HEIGHT, shell.viewport.height - headerHeight - padding * 2),
  };
}

function mapNavItems(items: NavItem[], fn: (item: NavItem) => NavItem): NavItem[] {
  return items.map((item) => {
    const withChildren = item.children ? { ...item, children: mapNavItems(item.children, fn) } : item;
    return fn(withChildren);
  });
}

function insertNavItem(items: NavItem[], item: NavItem, parentId?: string): NavItem[] {
  if (!parentId) return [...items, item];
  return items.map((node) => {
    if (node.id === parentId) return { ...node, children: [...(node.children ?? []), item] };
    return node.children ? { ...node, children: insertNavItem(node.children, item, parentId) } : node;
  });
}

function removeNavItemFrom(items: NavItem[], navId: string): NavItem[] {
  return items
    .filter((item) => item.id !== navId)
    .map((item) => (item.children ? { ...item, children: removeNavItemFrom(item.children, navId) } : item));
}

let saveTimer: number | undefined;
let inflight: Promise<boolean> | null = null;
let dirty = false;

export function hasPendingShellSave(): boolean {
  return dirty || inflight !== null;
}

function scheduleShellSave(): void {
  dirty = true;
  if (saveTimer !== undefined) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = undefined;
    void flushShellSave();
  }, SHELL_SAVE_DELAY_MS);
}

async function persistShell(): Promise<boolean> {
  const shell = useShellStore.getState().appShell;
  useShellStore.setState({ saveStatus: 'saving' });
  try {
    await putAppShell(shell);
    useShellStore.setState({ saveStatus: 'saved' });
    return true;
  } catch {
    dirty = true;
    useShellStore.setState({ saveStatus: 'error' });
    return false;
  }
}

export async function flushShellSave(): Promise<boolean> {
  if (saveTimer !== undefined) {
    window.clearTimeout(saveTimer);
    saveTimer = undefined;
  }
  if (inflight) await inflight;
  if (!dirty) return true;
  dirty = false;
  const run = persistShell().finally(() => {
    if (inflight === run) inflight = null;
  });
  inflight = run;
  return run;
}

export const useShellStore = create<ShellState>()((set, get) => {
  const commit = (next: AppShellSchema) => {
    set({ appShell: next });
    scheduleShellSave();
  };

  return {
    appShell: createDefaultAppShell(),
    activePageId: '',
    loading: false,
    loadError: null,
    saveStatus: 'idle',

    loadAppShell: async () => {
      set({ loading: true, loadError: null });
      try {
        const shell = await fetchAppShell();
        set((state) => ({
          appShell: shell,
          activePageId: state.activePageId || firstNavPageId(shell),
          loading: false,
          saveStatus: 'idle',
        }));
      } catch (error) {
        set({ loading: false, loadError: error instanceof Error ? error.message : String(error) });
      }
    },

    saveAppShell: () => scheduleShellSave(),

    flushAppShellSave: flushShellSave,

    // 套用含壳层模板：用快照覆盖当前壳层并立即落盘（服务端 watcher 会广播 app-shell:updated）
    applyShellSnapshot: async (snapshot) => {
      const next: AppShellSchema = { ...get().appShell };
      if (snapshot.header) next.header = snapshot.header;
      if (snapshot.sidebar) next.sidebar = snapshot.sidebar;
      if (snapshot.viewport) next.viewport = snapshot.viewport;
      dirty = true;
      set({ appShell: next });
      return flushShellSave();
    },

    toggleSidebar: () => {
      const shell = get().appShell;
      if (!shell.sidebar.collapsible) return;
      commit({ ...shell, sidebar: { ...shell.sidebar, collapsed: !shell.sidebar.collapsed } });
    },

    setViewportPreset: (preset, size) => {
      const shell = get().appShell;
      if (preset === '1440x900') {
        commit({ ...shell, viewport: { preset, width: 1440, height: 900 } });
        return;
      }
      if (preset === '1280x800') {
        commit({ ...shell, viewport: { preset, width: 1280, height: 800 } });
        return;
      }
      commit({
        ...shell,
        viewport: {
          preset,
          width: size?.width ?? shell.viewport.width,
          height: size?.height ?? shell.viewport.height,
        },
      });
    },

    setContentSlotMode: (mode, size) => {
      const shell = get().appShell;
      if (mode === 'fill') {
        if (shell.contentSlot.mode === 'fill') return;
        commit({ ...shell, contentSlot: { mode, padding: shell.contentSlot.padding } });
        return;
      }
      const fallback = defaultContentSlotSize(shell);
      commit({
        ...shell,
        contentSlot: {
          mode,
          width: Math.max(MIN_CONTENT_SLOT_WIDTH, Math.round(size?.width ?? shell.contentSlot.width ?? fallback.width)),
          height: Math.max(
            MIN_CONTENT_SLOT_HEIGHT,
            Math.round(size?.height ?? shell.contentSlot.height ?? fallback.height),
          ),
          padding: shell.contentSlot.padding,
        },
      });
    },

    updatePageOverride: (pageId, patch) => {
      if (!pageId) return;
      const shell = get().appShell;
      const current = shell.pageOverrides[pageId] ?? {};
      const merged: PageOverride = { ...current, ...patch };
      if (merged.headerTitle === undefined) delete merged.headerTitle;
      if (merged.activeNavId === undefined) delete merged.activeNavId;
      if (Object.keys(merged).length === 0 && Object.keys(current).length === 0) return;
      const pageOverrides = { ...shell.pageOverrides };
      if (Object.keys(merged).length > 0) pageOverrides[pageId] = merged;
      else delete pageOverrides[pageId];
      commit({ ...shell, pageOverrides });
    },

    addNavItem: (item, parentId) => {
      const shell = get().appShell;
      if (parentId && !findNavItem(shell.sidebar.items, parentId)) return;
      const items = insertNavItem(shell.sidebar.items, item, parentId);
      commit({ ...shell, sidebar: { ...shell.sidebar, items } });
    },

    updateNavItem: (navId, patch) => {
      const shell = get().appShell;
      if (!findNavItem(shell.sidebar.items, navId)) return;
      const items = mapNavItems(shell.sidebar.items, (item) =>
        item.id === navId ? { ...item, ...patch, id: item.id } : item,
      );
      commit({ ...shell, sidebar: { ...shell.sidebar, items } });
    },

    removeNavItem: (navId) => {
      const shell = get().appShell;
      if (!findNavItem(shell.sidebar.items, navId)) return;
      const items = removeNavItemFrom(shell.sidebar.items, navId);
      commit({ ...shell, sidebar: { ...shell.sidebar, items } });
    },

    setActivePage: (pageId) => {
      if (!pageId || get().activePageId === pageId) return;
      set({ activePageId: pageId });
    },

    setHeaderVisible: (visible) => {
      const shell = get().appShell;
      if (shell.header.visible === visible) return;
      commit({ ...shell, header: { ...shell.header, visible } });
    },

    setHeaderTitle: (title) => {
      const shell = get().appShell;
      if (shell.header.title === title) return;
      commit({ ...shell, header: { ...shell.header, title } });
    },
  };
});
