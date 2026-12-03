import { Maximize, Minus, Plus } from 'lucide-react';
import { CANVAS_ZOOM_MAX, CANVAS_ZOOM_MIN, formatZoom } from './canvasZoom';

const ICON_BUTTON =
  'flex h-5 w-5 items-center justify-center rounded text-ink-3 transition-colors hover:bg-fill hover:text-ink disabled:cursor-not-allowed disabled:text-line-strong disabled:hover:bg-transparent';
const TEXT_BUTTON =
  'h-5 rounded px-1 text-[11px] text-ink-3 transition-colors hover:bg-fill hover:text-ink disabled:cursor-not-allowed disabled:text-line-strong disabled:hover:bg-transparent';

/** 画布左下角缩放控件：当前百分比、+/-、回到 100%、适应窗口。仅改变视图，不写页面 JSON。 */
export function ZoomControls({
  zoom,
  onZoomIn,
  onZoomOut,
  onReset,
  onFit,
}: {
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  onFit: () => void;
}) {
  return (
    <div
      data-testid="canvas-zoom-controls"
      className="absolute bottom-3 left-3 z-50 flex items-center gap-0.5 rounded-md border border-line bg-white/95 py-0.5 pl-0.5 pr-1 shadow-md backdrop-blur"
    >
      <button
        type="button"
        title="缩小"
        aria-label="缩小画布"
        onClick={onZoomOut}
        disabled={zoom <= CANVAS_ZOOM_MIN}
        className={ICON_BUTTON}
      >
        <Minus size={12} />
      </button>
      <span data-testid="canvas-zoom-value" className="min-w-9 text-center text-[11px] tabular-nums text-ink">
        {formatZoom(zoom)}
      </span>
      <button
        type="button"
        title="放大"
        aria-label="放大画布"
        onClick={onZoomIn}
        disabled={zoom >= CANVAS_ZOOM_MAX}
        className={ICON_BUTTON}
      >
        <Plus size={12} />
      </button>
      <span className="mx-0.5 h-3 w-px bg-fill" />
      <button type="button" title="回到 100%" onClick={onReset} disabled={zoom === 1} className={TEXT_BUTTON}>
        100%
      </button>
      <button type="button" title="适应窗口" onClick={onFit} className={TEXT_BUTTON}>
        <Maximize size={12} className="mr-0.5 inline-block align-[-2px]" />
        适应
      </button>
    </div>
  );
}
