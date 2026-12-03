import { activeVariantOf } from '@fk/shared';
import { CheckCheck, Save, X } from 'lucide-react';
import { useMemo } from 'react';
import { useEditorStore } from '../store/editorStore';
import { useTemplateStore } from '../store/templateStore';
import { collectBlockIds } from './templateUtils';

export interface SelectionToolbarProps {
  onSaveAsTemplate?: () => void;
  onExitSelection?: () => void;
}

export function SelectionToolbar({ onSaveAsTemplate, onExitSelection }: SelectionToolbarProps) {
  const selectMode = useTemplateStore((state) => state.selectMode);
  const selectedBlockIds = useTemplateStore((state) => state.selectedBlockIds);
  const selectBlocks = useTemplateStore((state) => state.selectBlocks);
  const clearSelection = useTemplateStore((state) => state.clearSelection);
  const setSelectMode = useTemplateStore((state) => state.setSelectMode);
  const currentPage = useEditorStore((state) => state.currentPage);
  const activeVariantId = useEditorStore((state) => state.activeVariantId);

  const allBlockIds = useMemo(() => {
    if (!currentPage) return [];
    const blocks = activeVariantOf(currentPage, activeVariantId)?.blocks ?? [];
    return collectBlockIds(blocks);
  }, [currentPage, activeVariantId]);

  if (!selectMode) return null;

  const selectedCount = selectedBlockIds.length;
  const allSelected = allBlockIds.length > 0 && selectedCount >= allBlockIds.length;

  const exit = () => {
    setSelectMode(false);
    onExitSelection?.();
  };

  return (
    <div className="pointer-events-auto fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-line bg-white/95 py-1.5 pl-3 pr-2 shadow-2xl backdrop-blur">
      <span className="flex items-center gap-1.5 whitespace-nowrap text-[12px] text-ink-2">
        <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[11px] font-semibold text-white">
          {selectedCount}
        </span>
        已选 {selectedCount} / {allBlockIds.length} 个模块
      </span>
      <span className="mx-1 h-4 w-px bg-line" />
      <button
        type="button"
        onClick={() => selectBlocks(allBlockIds)}
        disabled={allBlockIds.length === 0 || allSelected}
        className="flex h-7 items-center gap-1 rounded-full px-2 text-[12px] text-ink-2 hover:bg-fill disabled:cursor-not-allowed disabled:text-ink-disabled"
      >
        <CheckCheck size={13} /> 全选
      </button>
      <button
        type="button"
        onClick={clearSelection}
        disabled={selectedCount === 0}
        className="h-7 rounded-full px-2 text-[12px] text-ink-2 hover:bg-fill disabled:cursor-not-allowed disabled:text-ink-disabled"
      >
        清空
      </button>
      <button
        type="button"
        onClick={onSaveAsTemplate}
        disabled={selectedCount === 0}
        className="flex h-7 items-center gap-1 rounded-full bg-brand px-3 text-[12px] font-medium text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:bg-brand-disabled"
      >
        <Save size={12} /> 存为模板
      </button>
      <button
        type="button"
        onClick={exit}
        title="退出框选"
        aria-label="退出框选"
        className="flex h-7 w-7 items-center justify-center rounded-full text-ink-4 hover:bg-fill hover:text-ink-2"
      >
        <X size={14} />
      </button>
    </div>
  );
}

export default SelectionToolbar;
