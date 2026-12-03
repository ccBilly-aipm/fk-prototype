import { countBlocks, activeVariantOf, TEMPLATE_CATEGORIES } from '@fk/shared';
import type { BlockNode, TemplateCategory, TemplateSchema, TemplateShellSnapshot, TemplateSlot } from '@fk/shared';
import { Loader2, Plus, Save, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useEditorStore } from '../store/editorStore';
import { useShellStore } from '../store/shellStore';
import { useTemplateStore } from '../store/templateStore';
import {
  blockDisplayName,
  extractSelectedBlocks,
  TEMPLATE_CATEGORY_LABELS,
  templateCategoryLabel,
} from './templateUtils';

export interface SaveTemplateModalProps {
  open: boolean;
  onClose: () => void;
  onSaved?: (template: TemplateSchema) => void;
  selectedBlocks?: BlockNode[];
  shellSnapshot?: TemplateShellSnapshot;
  defaultCategory?: TemplateCategory;
}

interface SlotDraft {
  key: string;
  label: string;
  insertIndex: number;
}

function parseTags(raw: string): string[] {
  return raw
    .split(/[,，;；\s]+/)
    .map((tag) => tag.trim())
    .filter(Boolean);
}

export function SaveTemplateModal({
  open,
  onClose,
  onSaved,
  selectedBlocks,
  shellSnapshot,
  defaultCategory = 'module-group',
}: SaveTemplateModalProps) {
  const currentPage = useEditorStore((state) => state.currentPage);
  const activeVariantId = useEditorStore((state) => state.activeVariantId);
  const appShell = useShellStore((state) => state.appShell);
  const selectedBlockIds = useTemplateStore((state) => state.selectedBlockIds);
  const includeShell = useTemplateStore((state) => state.includeShell);
  const setIncludeShell = useTemplateStore((state) => state.setIncludeShell);
  const saveSelectionAsTemplate = useTemplateStore((state) => state.saveSelectionAsTemplate);
  const storeError = useTemplateStore((state) => state.error);
  const clearError = useTemplateStore((state) => state.clearError);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TemplateCategory>(defaultCategory);
  const [tags, setTags] = useState('');
  const [slots, setSlots] = useState<SlotDraft[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const slotSeq = useRef(1);

  const selectionBlocks = useMemo(() => {
    if (selectedBlocks) return selectedBlocks;
    if (!currentPage) return [];
    const variant =
      activeVariantOf(currentPage, activeVariantId) ?? currentPage.variants[0];
    return variant ? extractSelectedBlocks(variant.blocks, selectedBlockIds) : [];
  }, [selectedBlocks, currentPage, activeVariantId, selectedBlockIds]);

  const totalBlockCount = useMemo(() => countBlocks(selectionBlocks), [selectionBlocks]);

  const shellSnapshotToSave = useMemo<TemplateShellSnapshot | undefined>(() => {
    if (shellSnapshot) return shellSnapshot;
    if (!appShell) return undefined;
    return { header: appShell.header, sidebar: appShell.sidebar, viewport: appShell.viewport };
  }, [shellSnapshot, appShell]);

  useEffect(() => {
    if (!open) return;
    setName('');
    setDescription('');
    setTags('');
    setCategory(defaultCategory);
    setSlots([]);
    setFormError(null);
    setSubmitting(false);
    setIncludeShell(false);
    clearError();
    const timer = window.setTimeout(() => nameRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [open, defaultCategory, setIncludeShell, clearError]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const addSlot = () => {
    const key = `slot-${slotSeq.current}`;
    slotSeq.current += 1;
    setSlots((prev) => [...prev, { key, label: '', insertIndex: selectionBlocks.length }]);
  };

  const updateSlot = (key: string, patch: Partial<SlotDraft>) => {
    setSlots((prev) => prev.map((slot) => (slot.key === key ? { ...slot, ...patch } : slot)));
  };

  const removeSlot = (key: string) => {
    setSlots((prev) => prev.filter((slot) => slot.key !== key));
  };

  const submit = async () => {
    if (submitting) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('请填写模板名称');
      return;
    }
    if (selectionBlocks.length === 0) {
      setFormError('当前没有已选模块，请先在画布勾选后再沉淀');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    const templateSlots: TemplateSlot[] = slots
      .map((slot) => ({
        id: slot.key,
        label: slot.label.trim(),
        insertIndex: Math.max(0, Math.min(slot.insertIndex, selectionBlocks.length)),
      }))
      .filter((slot) => slot.label.length > 0);
    const created = await saveSelectionAsTemplate({
      name: trimmedName,
      description,
      category,
      tags: parseTags(tags),
      blocks: selectionBlocks,
      slots: templateSlots,
      shellSnapshot: shellSnapshotToSave,
      includeShell,
    });
    setSubmitting(false);
    if (created) {
      onSaved?.(created);
      onClose();
    }
  };

  const errorText = formError ?? storeError;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/25" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="存为模板"
        className="relative flex max-h-[86vh] w-[600px] flex-col rounded-xl border border-line bg-white shadow-2xl"
      >
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-line px-4">
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-ink">存为模板</div>
            <div className="truncate text-[12px] text-ink-4">把已选模块沉淀为可复用的模板</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            title="关闭"
            aria-label="关闭存为模板弹窗"
            className="flex h-7 w-7 items-center justify-center rounded-md text-ink-3 hover:bg-fill"
          >
            <X size={16} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <section className="mb-4">
            <div className="mb-1.5 flex items-center justify-between text-[12px] font-medium text-ink-3">
              <span>
                已选模块 <span className="text-brand">{totalBlockCount}</span> 个
              </span>
              <span className="text-ink-4">{selectionBlocks.length} 个顶层模块</span>
            </div>
            {selectionBlocks.length === 0 ? (
              <div className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-[12px] text-ink-4">
                还没有勾选模块。开启画布多选后勾选要沉淀的模块再回来。
              </div>
            ) : (
              <ul className="flex max-h-32 flex-col gap-1 overflow-y-auto rounded-lg border border-fill bg-fill-faint px-3 py-2">
                {selectionBlocks.map((block) => (
                  <li key={block.id} className="flex items-center justify-between gap-2 text-[12px] text-ink-2">
                    <span className="truncate">{blockDisplayName(block)}</span>
                    {block.children?.length ? (
                      <span className="shrink-0 text-[11px] text-ink-4">
                        含 {countBlocks(block.children)} 个子模块
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mb-4 grid grid-cols-2 gap-3">
            <label className="col-span-2 block">
              <span className="mb-1 block text-[12px] font-medium text-ink-3">模板名称</span>
              <input
                id="template-name"
                ref={nameRef}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="例如：筛选栏 + 数据表格组合"
                className="h-8 w-full rounded-md border border-line px-2.5 text-[13px] text-ink outline-none placeholder:text-placeholder focus:border-brand"
              />
            </label>
            <label className="col-span-2 block">
              <span className="mb-1 block text-[12px] font-medium text-ink-3">描述（可选）</span>
              <textarea
                id="template-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={2}
                placeholder="说明这个模板适合哪些页面场景"
                className="w-full resize-none rounded-md border border-line px-2.5 py-1.5 text-[13px] text-ink outline-none placeholder:text-placeholder focus:border-brand"
              />
            </label>
            <div className="col-span-2">
              <span className="mb-1 block text-[12px] font-medium text-ink-3">沉淀粒度</span>
              <div className="flex gap-2">
                {TEMPLATE_CATEGORIES.map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setCategory(value)}
                    aria-pressed={category === value}
                    className={`h-8 rounded-md border px-3 text-[12px] ${
                      category === value
                        ? 'border-brand bg-brand-soft font-medium text-brand'
                        : 'border-line text-ink-2 hover:border-brand-line hover:text-brand'
                    }`}
                  >
                    {templateCategoryLabel(value)}
                  </button>
                ))}
              </div>
            </div>
            <label className="col-span-2 block">
              <span className="mb-1 block text-[12px] font-medium text-ink-3">标签（可选，逗号分隔）</span>
              <input
                id="template-tags"
                value={tags}
                onChange={(event) => setTags(event.target.value)}
                placeholder="例如：列表页, CRM, 内部系统"
                className="h-8 w-full rounded-md border border-line px-2.5 text-[13px] text-ink outline-none placeholder:text-placeholder focus:border-brand"
              />
            </label>
          </section>

          <section className="mb-4 rounded-lg border border-fill px-3 py-2.5">
            <label className="flex cursor-pointer items-center gap-2 text-[12px] text-ink-2">
              <input
                id="template-include-shell"
                type="checkbox"
                checked={includeShell}
                onChange={(event) => setIncludeShell(event.target.checked)}
                className="h-3.5 w-3.5 accent-[#3370ff]"
              />
              包含公共壳层（顶栏 / 侧边栏 / 视口）
            </label>
            <div className="mt-1 pl-[22px] text-[11px] text-ink-4">
              勾选后套用模板时会同时还原壳层配置；不勾选只沉淀页面内模块。
            </div>
          </section>

          <section>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[12px] font-medium text-ink-3">留白待填充槽位（可选）</span>
              <button
                type="button"
                onClick={addSlot}
                className="flex h-7 items-center gap-1 rounded-md border border-line px-2 text-[12px] text-ink-2 hover:border-brand hover:text-brand"
              >
                <Plus size={12} /> 添加槽位
              </button>
            </div>
            {slots.length === 0 ? (
              <div className="rounded-lg border border-dashed border-line px-3 py-3 text-center text-[12px] text-ink-4">
                没有留白槽位。整页骨架可以标记「待填充」的位置，套用后再补模块。
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {slots.map((slot, index) => (
                  <li key={slot.key} className="flex items-center gap-2">
                    <input
                      aria-label={`槽位 ${index + 1} 名称`}
                      value={slot.label}
                      onChange={(event) => updateSlot(slot.key, { label: event.target.value })}
                      placeholder="例如：顶部概览指标区"
                      className="h-8 min-w-0 flex-1 rounded-md border border-line px-2.5 text-[12px] text-ink outline-none placeholder:text-placeholder focus:border-brand"
                    />
                    <select
                      aria-label={`槽位 ${index + 1} 位置`}
                      value={slot.insertIndex}
                      onChange={(event) => updateSlot(slot.key, { insertIndex: Number(event.target.value) })}
                      className="h-8 shrink-0 rounded-md border border-line px-2 text-[12px] text-ink-2 outline-none focus:border-brand"
                    >
                      {Array.from({ length: selectionBlocks.length + 1 }, (_, position) => (
                        <option key={position} value={position}>
                          {position >= selectionBlocks.length ? '末尾' : `第 ${position + 1} 个模块前`}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => removeSlot(slot.key)}
                      aria-label={`删除槽位 ${index + 1}`}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-4 hover:bg-danger-soft hover:text-danger"
                    >
                      <Trash2 size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {errorText && <div className="mt-3 rounded-md bg-danger-soft px-3 py-2 text-[12px] text-danger">{errorText}</div>}
        </div>

        <footer className="flex shrink-0 items-center justify-between border-t border-line px-4 py-3">
          <span className="text-[11px] text-ink-4">粒度：{TEMPLATE_CATEGORY_LABELS[category]}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 rounded-md border border-line px-3 text-[12px] text-ink-2 hover:border-line-strong"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={submitting}
              className="flex h-8 items-center gap-1 rounded-md bg-brand px-3 text-[12px] font-medium text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:bg-brand-disabled"
            >
              {submitting ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
              保存模板
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default SaveTemplateModal;
