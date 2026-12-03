import { countBlocks } from '@fk/shared';
import type { ApplyTemplateMode, TemplateListItem } from '@fk/shared';
import { Layers, Loader2, RefreshCw, Search, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useEditorStore } from '../store/editorStore';
import { useShellStore } from '../store/shellStore';
import { useTemplateStore } from '../store/templateStore';
import {
  blockDisplayName,
  blockTypeLabel,
  filterTemplates,
  formatTemplateTime,
  slotPositionLabel,
  TEMPLATE_CATEGORY_FILTERS,
  templateCategoryLabel,
} from './templateUtils';

export interface TemplateLibraryDrawerProps {
  open: boolean;
  onClose: () => void;
  pageId?: string | null;
}

export function TemplateLibraryDrawer({ open, onClose, pageId }: TemplateLibraryDrawerProps) {
  const templates = useTemplateStore((state) => state.templates);
  const loading = useTemplateStore((state) => state.loading);
  const error = useTemplateStore((state) => state.error);
  const categoryFilter = useTemplateStore((state) => state.categoryFilter);
  const keyword = useTemplateStore((state) => state.keyword);
  const applyingTemplateId = useTemplateStore((state) => state.applyingTemplateId);
  const deletingTemplateId = useTemplateStore((state) => state.deletingTemplateId);
  const setCategoryFilter = useTemplateStore((state) => state.setCategoryFilter);
  const setKeyword = useTemplateStore((state) => state.setKeyword);
  const fetchTemplates = useTemplateStore((state) => state.fetchTemplates);
  const renameTemplate = useTemplateStore((state) => state.renameTemplate);
  const deleteTemplate = useTemplateStore((state) => state.deleteTemplate);
  const applyTemplateToPage = useTemplateStore((state) => state.applyTemplateToPage);
  const clearError = useTemplateStore((state) => state.clearError);
  const currentPage = useEditorStore((state) => state.currentPage);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const resolvedPageId = pageId ?? currentPage?.id ?? null;

  useEffect(() => {
    if (!open) return;
    setEditingId(null);
    setConfirmDeleteId(null);
    setExpandedId(null);
    setFlash(null);
    setActionError(null);
    clearError();
    void fetchTemplates();
  }, [open, fetchTemplates, clearError]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const visibleTemplates = useMemo(
    () => filterTemplates(templates, categoryFilter, keyword),
    [templates, categoryFilter, keyword],
  );

  const handleApply = useCallback(
    async (template: TemplateListItem, mode: ApplyTemplateMode) => {
      if (applyingTemplateId) return;
      if (!resolvedPageId) {
        setActionError('请先在画布中打开一个页面');
        return;
      }
      setActionError(null);
      setFlash(null);
      const saved = await useEditorStore.getState().saveNow();
      if (!saved) {
        setActionError('当前编辑内容保存失败，已中止套用');
        return;
      }
      const result = await applyTemplateToPage({
        templateId: template.id,
        pageId: resolvedPageId,
        mode,
        targetVariantId: useEditorStore.getState().activeVariantId ?? undefined,
      });
      if (!result) return;
      useEditorStore.getState().applyRemotePage(result.page);
      let shellNote = '';
      if (template.shellSnapshot) {
        const shellSaved = await useShellStore.getState().applyShellSnapshot(template.shellSnapshot);
        shellNote = shellSaved ? '，已同步公共壳层' : '，但公共壳层保存失败';
      }
      setFlash(
        `已${mode === 'append' ? '追加' : '替换'}套用「${template.name}」，共 ${result.insertedBlockCount} 个模块${shellNote}`,
      );
    },
    [applyingTemplateId, resolvedPageId, applyTemplateToPage],
  );

  const startRename = (template: TemplateListItem) => {
    setEditingId(template.id);
    setDraftName(template.name);
    setConfirmDeleteId(null);
  };

  const commitRename = async (templateId: string) => {
    const ok = await renameTemplate(templateId, draftName);
    if (ok) setEditingId(null);
  };

  const handleDelete = async (templateId: string) => {
    if (confirmDeleteId !== templateId) {
      setConfirmDeleteId(templateId);
      setEditingId(null);
      return;
    }
    const ok = await deleteTemplate(templateId);
    if (ok) {
      setConfirmDeleteId(null);
      setFlash('模板已删除');
    }
  };

  if (!open) return null;

  const errorText = actionError ?? error;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/20" onClick={onClose} />
      <aside className="relative flex h-full w-[440px] flex-col border-l border-line bg-white shadow-2xl">
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-line px-4">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
              <Layers size={14} className="text-brand" /> 模板库
            </div>
            <div className="truncate text-[12px] text-ink-4">
              {currentPage?.title ? `套用目标：${currentPage.title}` : '尚未打开页面'}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void fetchTemplates()}
              disabled={loading}
              title="刷新模板列表"
              aria-label="刷新模板列表"
              className="flex h-7 w-7 items-center justify-center rounded-md text-ink-3 hover:bg-fill disabled:text-ink-disabled"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="关闭"
              aria-label="关闭模板库"
              className="flex h-7 w-7 items-center justify-center rounded-md text-ink-3 hover:bg-fill"
            >
              <X size={16} />
            </button>
          </div>
        </header>

        <section className="shrink-0 border-b border-fill px-4 py-3">
          <div className="flex flex-wrap gap-1.5">
            {TEMPLATE_CATEGORY_FILTERS.map((filter) => {
              const count =
                filter.value === 'all'
                  ? templates.length
                  : templates.filter((template) => template.category === filter.value).length;
              const active = categoryFilter === filter.value;
              return (
                <button
                  key={filter.value}
                  type="button"
                  onClick={() => setCategoryFilter(filter.value)}
                  aria-pressed={active}
                  className={`flex h-7 items-center gap-1 rounded-md px-2.5 text-[12px] ${
                    active
                      ? 'bg-brand-soft font-medium text-brand'
                      : 'text-ink-2 hover:bg-fill'
                  }`}
                >
                  {filter.label}
                  <span className={active ? 'text-brand' : 'text-ink-4'}>{count}</span>
                </button>
              );
            })}
          </div>
          <div className="relative mt-2.5">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-2.5 text-ink-4" />
            <input
              id="template-search"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="搜索模板名称 / 标签"
              className="h-8 w-full rounded-md border border-line pl-8 pr-2.5 text-[13px] text-ink outline-none placeholder:text-placeholder focus:border-brand"
            />
          </div>
          {flash && <div className="mt-2 rounded-md bg-success-soft px-2.5 py-1.5 text-[12px] text-success">{flash}</div>}
          {errorText && <div className="mt-2 rounded-md bg-danger-soft px-2.5 py-1.5 text-[12px] text-danger">{errorText}</div>}
        </section>

        <section className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <div className="mb-2 flex items-center justify-between text-[12px] text-ink-4">
            <span>模板列表</span>
            <span>{visibleTemplates.length} / {templates.length}</span>
          </div>
          {loading && (
            <div className="flex items-center gap-2 py-6 text-[12px] text-ink-4">
              <Loader2 size={14} className="animate-spin" /> 正在读取模板…
            </div>
          )}
          {!loading && visibleTemplates.length === 0 && (
            <div className="rounded-lg border border-dashed border-line px-3 py-8 text-center text-[12px] text-ink-4">
              {templates.length === 0
                ? '模板库还是空的。在画布中框选模块后「存为模板」。'
                : '没有符合当前筛选条件的模板。'}
            </div>
          )}
          <ul className="flex flex-col gap-2.5">
            {visibleTemplates.map((template) => {
              const isEditing = editingId === template.id;
              const isConfirmingDelete = confirmDeleteId === template.id;
              const isExpanded = expandedId === template.id;
              const applying = applyingTemplateId === template.id;
              const deleting = deletingTemplateId === template.id;
              return (
                <li
                  key={template.id}
                  data-template-id={template.id}
                  className="rounded-lg border border-fill px-3 py-2.5 hover:border-line"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            aria-label="模板名称"
                            value={draftName}
                            onChange={(event) => setDraftName(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') void commitRename(template.id);
                              if (event.key === 'Escape') setEditingId(null);
                            }}
                            className="h-7 min-w-0 flex-1 rounded-md border border-brand-line px-2 text-[13px] text-ink outline-none focus:border-brand"
                          />
                          <button
                            type="button"
                            onClick={() => void commitRename(template.id)}
                            className="h-7 shrink-0 rounded-md bg-brand px-2 text-[12px] text-white hover:bg-brand-strong"
                          >
                            保存
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="h-7 shrink-0 rounded-md border border-line px-2 text-[12px] text-ink-2"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[13px] font-medium text-ink">{template.name}</span>
                            <span className="shrink-0 rounded bg-fill px-1.5 py-0.5 text-[10px] text-ink-3">
                              {templateCategoryLabel(template.category)}
                            </span>
                            {template.shellSnapshot && (
                              <span className="shrink-0 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] text-brand">
                                含壳层
                              </span>
                            )}
                          </div>
                          {template.description && (
                            <div className="mt-0.5 line-clamp-2 text-[12px] text-ink-3">{template.description}</div>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-4">
                    <span>{template.blockCount} 个模块</span>
                    <span>·</span>
                    <span>{template.slotCount} 个留白槽位</span>
                    <span>·</span>
                    <span>{formatTemplateTime(template.updatedAt)}</span>
                  </div>
                  {template.tags.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {template.tags.map((tag) => (
                        <span key={tag} className="rounded bg-fill-faint px-1.5 py-0.5 text-[10px] text-ink-3">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-2 rounded-md border border-fill bg-fill-faint px-2 py-1.5">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : template.id)}
                      className="flex w-full items-center justify-between text-left text-[11px] text-ink-3 hover:text-brand"
                    >
                      <span className="truncate">
                        结构：{template.blocks.slice(0, 3).map((block) => blockTypeLabel(block.type)).join(' + ')}
                        {template.blocks.length > 3 ? ` 等 ${template.blocks.length} 个` : ''}
                      </span>
                      <span className="shrink-0">{isExpanded ? '收起预览' : '结构预览'}</span>
                    </button>
                    {isExpanded && (
                      <div className="mt-1.5 border-t border-fill pt-1.5">
                        <ol className="flex flex-col gap-1">
                          {template.blocks.map((block, index) => (
                            <li key={block.id} className="flex items-center justify-between text-[11px] text-ink-2">
                              <span className="truncate">
                                {index + 1}. {blockDisplayName(block)}
                              </span>
                              {block.children?.length ? (
                                <span className="shrink-0 text-[10px] text-ink-4">
                                  含 {countBlocks(block.children)} 个子模块
                                </span>
                              ) : null}
                            </li>
                          ))}
                        </ol>
                        {(template.slots ?? []).length > 0 && (
                          <ul className="mt-1 border-t border-dashed border-line pt-1">
                            {(template.slots ?? []).map((slot) => (
                              <li key={slot.id} className="flex items-center justify-between text-[11px] text-ink-3">
                                <span className="truncate">留白：{slot.label}</span>
                                <span className="shrink-0 text-[10px] text-ink-4">
                                  {slotPositionLabel(slot.insertIndex, template.blocks.length)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleApply(template, 'append')}
                      disabled={applyingTemplateId !== null || !resolvedPageId}
                      className="flex h-7 items-center gap-1 rounded-md bg-brand px-2.5 text-[12px] font-medium text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:bg-brand-disabled"
                    >
                      {applying ? <Loader2 size={12} className="animate-spin" /> : null}
                      追加到当前页
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleApply(template, 'replace')}
                      disabled={applyingTemplateId !== null || !resolvedPageId}
                      className="h-7 rounded-md border border-line px-2.5 text-[12px] text-ink-2 hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:text-ink-disabled"
                    >
                      替换当前页
                    </button>
                    <span className="flex-1" />
                    {isConfirmingDelete ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleDelete(template.id)}
                          disabled={deleting}
                          className="flex h-7 items-center gap-1 rounded-md bg-danger px-2.5 text-[12px] text-white hover:bg-danger-hover disabled:cursor-not-allowed disabled:bg-danger-line"
                        >
                          {deleting ? <Loader2 size={12} className="animate-spin" /> : null}
                          确认删除
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="h-7 rounded-md border border-line px-2 text-[12px] text-ink-2"
                        >
                          取消
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => startRename(template)}
                          className="h-7 rounded-md border border-line px-2 text-[12px] text-ink-2 hover:border-brand hover:text-brand"
                        >
                          重命名
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(template.id)}
                          className="h-7 rounded-md border border-line px-2 text-[12px] text-ink-2 hover:border-danger hover:text-danger"
                        >
                          删除
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </aside>
    </div>
  );
}

export default TemplateLibraryDrawer;
