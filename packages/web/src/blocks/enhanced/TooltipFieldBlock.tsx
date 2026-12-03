import { usePreviewRuntime } from '../../preview/PreviewRuntime';
import { useEffect, useRef, useState } from 'react';
import { HelpCircle } from 'lucide-react';
import type { BlockComponentProps } from '../types';
import { stopCanvasGesture } from '../ui';
import { AdaptiveBlockShell } from './AdaptiveBlockShell';

export function TooltipFieldBlock({
  block,
  isSelected,
  previewMode,
}: BlockComponentProps<'tooltip-field'>) {
  const { label, value, trigger, popoverTitle, popoverContent, required } = block.props;
  const [localOpen, setOpen] = useState(false);
  const runtime = usePreviewRuntime();
  const forcedOpen = previewMode && runtime?.tooltipId === block.id;
  const open = localOpen || forcedOpen;
  const clearRule = forcedOpen ? runtime.closeTooltip : undefined;
  const rootRef = useRef<HTMLDivElement>(null);
  const editable = isSelected && !previewMode;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        clearRule?.();
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        clearRule?.();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, clearRule]);

  const hoverHandlers = trigger === 'hover' || (previewMode && runtime) ? {
    onMouseEnter: () => {
      const fallback = () => { if (trigger === 'hover') setOpen(true); };
      if (previewMode && runtime) void runtime.dispatch({ blockId: block.id, trigger: 'hover' }, fallback);
      else fallback();
    },
    onMouseLeave: () => {
      if (trigger === 'hover') setOpen(false);
      if (previewMode) runtime?.closeTooltip();
    },
  } : {};

  return (
    <AdaptiveBlockShell layout={block.layout} testId="enhanced-tooltip">
      <section
        ref={rootRef}
        {...hoverHandlers}
        className="rounded-md border border-line bg-white px-4 py-3"
      >
        <div className="mb-1 flex items-center gap-1 text-xs text-ink-2">
          <span className="truncate">{label}</span>
          {required && <span className="shrink-0 text-danger">*</span>}
          <span
            className="relative inline-flex shrink-0 items-center"
            onMouseDown={stopCanvasGesture}
            onPointerDown={stopCanvasGesture}
          >
            <button
              type="button"
              title="查看字段说明"
              aria-label="查看字段说明"
              aria-expanded={open}
              className={`flex h-4 w-4 items-center justify-center rounded-full transition-colors ${
                open ? 'bg-brand-soft text-brand' : 'text-ink-4 hover:bg-fill hover:text-brand'
              }`}
              onClick={(event) => {
                event.stopPropagation();
                if (forcedOpen) clearRule?.();
                else if (previewMode && runtime) {
                  void runtime.dispatch({ blockId: block.id }, () => setOpen((current) => !current));
                } else setOpen((current) => !current);
              }}
            >
              <HelpCircle size={12} />
            </button>
            {open && (
              <div
                role="tooltip"
                data-testid="tooltip-popover"
                className="absolute left-0 top-full z-40 mt-2 w-72 max-w-[80vw] rounded-md border border-line bg-white p-3 text-left shadow-lg"
              >
                <div className="mb-1 flex items-center gap-1 text-xs font-semibold text-ink">
                  <span className="h-3 w-[3px] shrink-0 rounded bg-brand" />
                  <span className="truncate">{popoverTitle || label || '字段说明'}</span>
                </div>
                <div className="whitespace-pre-wrap text-xs leading-5 text-ink-3">{popoverContent}</div>
              </div>
            )}
          </span>
        </div>
        <div className="flex min-h-8 items-center gap-2 rounded border border-line bg-fill-faint px-2.5 py-1 text-[13px] text-ink">
          <span className="min-w-0 flex-1 truncate">{value || <span className="text-placeholder">未填写</span>}</span>
          <span className="shrink-0 text-[10px] text-ink-4">{trigger === 'hover' ? '悬浮查看说明' : '点击 ? 查看说明'}</span>
        </div>
        {editable && (
          <div className="mt-1.5 text-[10px] leading-4 text-ink-4">
            触发方式：{trigger === 'hover' ? '鼠标悬浮信息图标' : '点击信息图标'}；说明标题与内容在右侧属性面板编辑。
          </div>
        )}
      </section>
    </AdaptiveBlockShell>
  );
}

export default TooltipFieldBlock;
