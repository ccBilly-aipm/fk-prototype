import { API_ROUTES, summarizeTemplate } from '@fk/shared';
import type {
  ApplyTemplateMode,
  ApplyTemplateRequest,
  ApplyTemplateResponse,
  BlockNode,
  CreateTemplateRequest,
  TemplateCategory,
  TemplateListItem,
  TemplateSchema,
  TemplateShellSnapshot,
  TemplateSlot,
  UpdateTemplateRequest,
} from '@fk/shared';
import { create } from 'zustand';
import type { TemplateCategoryFilter } from '../templates/templateUtils';

export interface TemplatesFetcher {
  listTemplates: () => Promise<TemplateListItem[]>;
  createTemplate: (input: CreateTemplateRequest) => Promise<TemplateSchema>;
  updateTemplate: (templateId: string, patch: UpdateTemplateRequest) => Promise<TemplateSchema>;
  deleteTemplate: (templateId: string) => Promise<void>;
  applyTemplate: (templateId: string, request: ApplyTemplateRequest) => Promise<ApplyTemplateResponse>;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function responseError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as Record<string, unknown> | null;
    if (body && typeof body.message === 'string') return body.message;
    if (body && typeof body.error === 'string') return body.error;
  } catch {
    // 非 JSON 错误体，沿用状态文案
  }
  return res.statusText || `HTTP ${res.status}`;
}

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) throw new Error(await responseError(res));
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function jsonInit(method: 'POST' | 'PUT', body: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  };
}

export const httpTemplatesFetcher: TemplatesFetcher = {
  listTemplates: () => requestJson<TemplateListItem[]>(API_ROUTES.templates),
  createTemplate: (input) => requestJson<TemplateSchema>(API_ROUTES.templates, jsonInit('POST', input)),
  updateTemplate: (templateId, patch) =>
    requestJson<TemplateSchema>(API_ROUTES.template(templateId), jsonInit('PUT', patch)),
  deleteTemplate: async (templateId) => {
    await requestJson<unknown>(API_ROUTES.template(templateId), { method: 'DELETE' });
  },
  applyTemplate: (templateId, request) =>
    requestJson<ApplyTemplateResponse>(API_ROUTES.templateApply(templateId), jsonInit('POST', request)),
};

let defaultTemplatesFetcher: TemplatesFetcher = httpTemplatesFetcher;

export function setTemplatesFetcher(fetcher: TemplatesFetcher | null): void {
  defaultTemplatesFetcher = fetcher ?? httpTemplatesFetcher;
}

export interface SaveSelectionAsTemplateInput {
  name: string;
  description?: string;
  category: TemplateCategory;
  tags?: string[];
  blocks: BlockNode[];
  slots?: TemplateSlot[];
  shellSnapshot?: TemplateShellSnapshot;
  includeShell?: boolean;
}

export interface ApplyTemplateToPageInput {
  templateId: string;
  pageId: string;
  mode: ApplyTemplateMode;
  targetVariantId?: string;
  insertIndex?: number;
}

export interface TemplateStoreData {
  templates: TemplateListItem[];
  loading: boolean;
  error: string | null;
  categoryFilter: TemplateCategoryFilter;
  keyword: string;
  selectMode: boolean;
  selectedBlockIds: string[];
  includeShell: boolean;
  applyingTemplateId: string | null;
  deletingTemplateId: string | null;
  lastApply: ApplyTemplateResponse | null;
}

export interface TemplateStoreActions {
  setCategoryFilter: (filter: TemplateCategoryFilter) => void;
  setKeyword: (keyword: string) => void;
  setSelectMode: (enabled: boolean) => void;
  toggleSelectMode: () => void;
  toggleBlockSelected: (blockId: string) => void;
  selectBlocks: (blockIds: Iterable<string>) => void;
  clearSelection: () => void;
  setIncludeShell: (include: boolean) => void;
  clearError: () => void;
  fetchTemplates: () => Promise<void>;
  saveSelectionAsTemplate: (input: SaveSelectionAsTemplateInput) => Promise<TemplateSchema | null>;
  renameTemplate: (templateId: string, name: string) => Promise<boolean>;
  deleteTemplate: (templateId: string) => Promise<boolean>;
  applyTemplateToPage: (input: ApplyTemplateToPageInput) => Promise<ApplyTemplateResponse | null>;
}

export type TemplateStoreState = TemplateStoreData & TemplateStoreActions;

export const initialTemplateStoreData: TemplateStoreData = {
  templates: [],
  loading: false,
  error: null,
  categoryFilter: 'all',
  keyword: '',
  selectMode: false,
  selectedBlockIds: [],
  includeShell: false,
  applyingTemplateId: null,
  deletingTemplateId: null,
  lastApply: null,
};

function sortByUpdatedAt(items: TemplateListItem[]): TemplateListItem[] {
  return [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function createTemplateStore(resolveFetcher: () => TemplatesFetcher = () => defaultTemplatesFetcher) {
  return create<TemplateStoreState>()((set, get) => ({
    ...initialTemplateStoreData,

    setCategoryFilter: (categoryFilter) => set({ categoryFilter }),

    setKeyword: (keyword) => set({ keyword }),

    setSelectMode: (enabled) => {
      if (get().selectMode === enabled) return;
      set({ selectMode: enabled, selectedBlockIds: [] });
    },

    toggleSelectMode: () => get().setSelectMode(!get().selectMode),

    toggleBlockSelected: (blockId) => {
      if (!blockId) return;
      set((state) => ({
        selectedBlockIds: state.selectedBlockIds.includes(blockId)
          ? state.selectedBlockIds.filter((id) => id !== blockId)
          : [...state.selectedBlockIds, blockId],
      }));
    },

    selectBlocks: (blockIds) => {
      const next: string[] = [];
      const seen = new Set<string>();
      for (const id of blockIds) {
        if (!id || seen.has(id)) continue;
        seen.add(id);
        next.push(id);
      }
      set({ selectedBlockIds: next });
    },

    clearSelection: () => set({ selectedBlockIds: [] }),

    setIncludeShell: (includeShell) => set({ includeShell }),

    clearError: () => set({ error: null }),

    fetchTemplates: async () => {
      if (get().loading) return;
      set({ loading: true, error: null });
      try {
        const templates = await resolveFetcher().listTemplates();
        set({ templates: sortByUpdatedAt(templates), loading: false });
      } catch (error) {
        set({ loading: false, error: `模板列表加载失败：${messageOf(error)}` });
      }
    },

    saveSelectionAsTemplate: async (input) => {
      const name = input.name.trim();
      if (!name) {
        set({ error: '请填写模板名称' });
        return null;
      }
      if (input.blocks.length === 0) {
        set({ error: '请先勾选需要沉淀的模块' });
        return null;
      }
      const payload: CreateTemplateRequest = {
        name,
        category: input.category,
        blocks: input.blocks,
      };
      const description = input.description?.trim();
      if (description) payload.description = description;
      const tags = (input.tags ?? []).map((tag) => tag.trim()).filter(Boolean);
      if (tags.length > 0) payload.tags = tags;
      const slots = (input.slots ?? [])
        .map((slot) => ({ ...slot, label: slot.label.trim() }))
        .filter((slot) => slot.label.length > 0);
      if (slots.length > 0) payload.slots = slots;
      const includeShell = input.includeShell ?? get().includeShell;
      if (includeShell && input.shellSnapshot) payload.shellSnapshot = input.shellSnapshot;
      set({ error: null });
      try {
        const created = await resolveFetcher().createTemplate(payload);
        const item = summarizeTemplate(created);
        set((state) => ({
          templates: [item, ...state.templates.filter((template) => template.id !== item.id)],
          selectMode: false,
          selectedBlockIds: [],
        }));
        return created;
      } catch (error) {
        set({ error: `保存模板失败：${messageOf(error)}` });
        return null;
      }
    },

    renameTemplate: async (templateId, name) => {
      const trimmed = name.trim();
      if (!trimmed) {
        set({ error: '模板名称不能为空' });
        return false;
      }
      set({ error: null });
      try {
        const updated = await resolveFetcher().updateTemplate(templateId, { name: trimmed });
        const item = summarizeTemplate(updated);
        set((state) => ({
          templates: sortByUpdatedAt(
            state.templates.map((template) => (template.id === templateId ? item : template)),
          ),
        }));
        return true;
      } catch (error) {
        set({ error: `重命名失败：${messageOf(error)}` });
        return false;
      }
    },

    deleteTemplate: async (templateId) => {
      set({ deletingTemplateId: templateId, error: null });
      try {
        await resolveFetcher().deleteTemplate(templateId);
        set((state) => ({
          templates: state.templates.filter((template) => template.id !== templateId),
          deletingTemplateId: null,
        }));
        return true;
      } catch (error) {
        set({ deletingTemplateId: null, error: `删除模板失败：${messageOf(error)}` });
        return false;
      }
    },

    applyTemplateToPage: async (input) => {
      if (!input.pageId) {
        set({ error: '请先在画布中打开一个页面' });
        return null;
      }
      const request: ApplyTemplateRequest = { pageId: input.pageId, mode: input.mode };
      if (input.targetVariantId) request.targetVariantId = input.targetVariantId;
      if (input.insertIndex !== undefined) request.insertIndex = input.insertIndex;
      set({ applyingTemplateId: input.templateId, error: null });
      try {
        const result = await resolveFetcher().applyTemplate(input.templateId, request);
        set({ applyingTemplateId: null, lastApply: result });
        return result;
      } catch (error) {
        set({ applyingTemplateId: null, error: `套用模板失败：${messageOf(error)}` });
        return null;
      }
    },
  }));
}

export const useTemplateStore = createTemplateStore();

export type UseTemplateStore = typeof useTemplateStore;
