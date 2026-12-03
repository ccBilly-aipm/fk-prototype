/** 画布缩放区间与档位：10% ~ 400%。 */
export const CANVAS_ZOOM_MIN = 0.1;
export const CANVAS_ZOOM_MAX = 4;
export const CANVAS_ZOOM_PRESETS = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;

const WHEEL_SENSITIVITY = 0.0015;
const EPSILON = 1e-6;

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(CANVAS_ZOOM_MAX, Math.max(CANVAS_ZOOM_MIN, zoom));
}

/**
 * 滚轮缩放：向上（deltaY < 0）放大、向下缩小。
 * 部分浏览器的鼠标滚轮以「行」为单位上报，换算成像素，保证每一格的缩放幅度一致。
 */
export function wheelZoom(current: number, deltaY: number, deltaMode = 0): number {
  const pixels = deltaMode === 1 ? deltaY * 32 : deltaMode === 2 ? deltaY * 800 : deltaY;
  return clampZoom(current * Math.exp(-pixels * WHEEL_SENSITIVITY));
}

/** 缩放控件 +/-：跳到相邻档位。 */
export function stepZoom(current: number, direction: 1 | -1): number {
  const candidates = direction > 0 ? CANVAS_ZOOM_PRESETS : [...CANVAS_ZOOM_PRESETS].reverse();
  return (
    candidates.find((preset) => (direction > 0 ? preset > current + EPSILON : preset < current - EPSILON)) ??
    clampZoom(current)
  );
}

/**
 * 围绕锚点缩放后的滚动位置：锚点处的画布内容在缩放前后保持在视口内的同一位置。
 * scroll 为当前滚动量，pointer 为锚点相对滚动视口左上角的偏移，均为屏幕像素。
 */
export function anchoredScroll(scroll: number, pointer: number, prevZoom: number, nextZoom: number): number {
  return ((scroll + pointer) / prevZoom) * nextZoom - pointer;
}

/** 适应窗口：让宽度为 contentWidth 的画布内容完整落入可视区，最大回到 100%。 */
export function fitZoom(contentWidth: number, availableWidth: number): number {
  if (!(contentWidth > 0) || !(availableWidth > 0)) return 1;
  return clampZoom(Math.min(1, availableWidth / contentWidth));
}

export function formatZoom(zoom: number): string {
  return `${Math.round(zoom * 100)}%`;
}
