import { describe, expect, it } from 'vitest';
import {
  CANVAS_ZOOM_MAX,
  CANVAS_ZOOM_MIN,
  anchoredScroll,
  clampZoom,
  fitZoom,
  formatZoom,
  stepZoom,
  wheelZoom,
} from '../canvasZoom';

describe('画布缩放计算（R30）', () => {
  it('缩放区间限制在 10% ~ 400%', () => {
    expect(clampZoom(0.01)).toBe(CANVAS_ZOOM_MIN);
    expect(clampZoom(10)).toBe(CANVAS_ZOOM_MAX);
    expect(clampZoom(1.5)).toBe(1.5);
    expect(clampZoom(Number.NaN)).toBe(1);
  });

  it('Ctrl+滚轮向上放大、向下缩小，并停在区间边界', () => {
    expect(wheelZoom(1, -100)).toBeGreaterThan(1);
    expect(wheelZoom(1, 100)).toBeLessThan(1);
    expect(wheelZoom(CANVAS_ZOOM_MAX, -300)).toBe(CANVAS_ZOOM_MAX);
    expect(wheelZoom(CANVAS_ZOOM_MIN, 300)).toBe(CANVAS_ZOOM_MIN);
  });

  it('以行 / 页上报的滚轮换算后与像素模式幅度一致', () => {
    expect(wheelZoom(1, -3, 1)).toBeCloseTo(wheelZoom(1, -96), 10);
    expect(wheelZoom(1, -1, 2)).toBeCloseTo(wheelZoom(1, -800), 10);
  });

  it('+/- 在档位间跳转，到边界不再变化', () => {
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(1, -1)).toBe(0.75);
    expect(stepZoom(1.1, 1)).toBe(1.25);
    expect(stepZoom(1.1, -1)).toBe(1);
    expect(stepZoom(CANVAS_ZOOM_MAX, 1)).toBe(CANVAS_ZOOM_MAX);
    expect(stepZoom(CANVAS_ZOOM_MIN, -1)).toBe(CANVAS_ZOOM_MIN);
  });

  it('围绕鼠标位置缩放：锚点处的内容在缩放前后都停在鼠标下', () => {
    const scroll = 320;
    const pointer = 180;
    const next = anchoredScroll(scroll, pointer, 1, 2);
    expect(next).toBe(820);
    expect((next + pointer) / 2).toBeCloseTo((scroll + pointer) / 1, 10);

    expect(anchoredScroll(0, 0, 2, 0.5)).toBe(0);
    // 连续两次缩放等价于一次缩放到最终比例
    const twice = anchoredScroll(anchoredScroll(scroll, pointer, 1, 1.5), pointer, 1.5, 3);
    expect(twice).toBeCloseTo(anchoredScroll(scroll, pointer, 1, 3), 10);
  });

  it('适应窗口：内容完整进入可视区且不超过 100%', () => {
    expect(fitZoom(1440, 720)).toBe(0.5);
    expect(fitZoom(1200, 1440)).toBe(1);
    expect(fitZoom(1440, 100)).toBe(CANVAS_ZOOM_MIN);
    expect(fitZoom(0, 1440)).toBe(1);
  });

  it('百分比展示', () => {
    expect(formatZoom(1)).toBe('100%');
    expect(formatZoom(0.5)).toBe('50%');
    expect(formatZoom(2.5)).toBe('250%');
  });
});
