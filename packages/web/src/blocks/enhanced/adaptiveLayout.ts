import type { CSSProperties } from 'react';
import type { BlockLayout } from '@fk/shared';

/** 12 栅格是 B 端表单/卡片页的通用比例，colSpan 超过 12 时按 12 收口。 */
export const ADAPTIVE_MAX_COL_SPAN = 12;

export interface AdaptiveBlockLayout {
  /** 交给积木根节点的稳定样式类，含响应式与填充标记 */
  className: string;
  /** 标准容器内联样式：填充剩余空间、最小高度、栅格占比 */
  style: CSSProperties;
  /** 便于画布调试与单测断言的可读键，如 fill|minH:320|span:2 */
  layoutKey: string;
}

export function clampColSpan(value?: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) return null;
  return Math.max(1, Math.min(ADAPTIVE_MAX_COL_SPAN, Math.floor(value)));
}

export function normalizeMinHeight(value?: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  return Math.round(value);
}

/**
 * 把 block.layout 翻译成积木根节点的标准容器样式。
 * - fillRemaining：作为子页面 flex 列的直接子项时撑满剩余高度
 * - minHeight：最小高度像素值（可覆盖 fillRemaining 的 0 下限）
 * - colSpan：在 12 栅格容器中按比例占列
 * - responsive：宽度自适应、最大宽度收口，允许内部横向内容换行
 */
export function resolveAdaptiveLayout(layout?: BlockLayout | null): AdaptiveBlockLayout {
  const classes = ['fk-enhanced-block', 'min-w-0'];
  const style: CSSProperties = {};
  const keys: string[] = [];

  if (!layout) {
    return { className: classes.join(' '), style, layoutKey: 'default' };
  }

  if (layout.responsive) {
    classes.push('w-full', 'max-w-full', 'fk-enhanced-responsive');
    style.width = '100%';
    style.maxWidth = '100%';
    keys.push('responsive');
  }

  if (layout.fillRemaining) {
    classes.push('fk-enhanced-fill');
    style.display = 'flex';
    style.flexDirection = 'column';
    style.flex = '1 1 0%';
    style.alignSelf = 'stretch';
    style.minHeight = 0;
    keys.push('fill');
  }

  const minHeight = normalizeMinHeight(layout.minHeight);
  if (minHeight !== null) {
    style.minHeight = `${minHeight}px`;
    keys.push(`minH:${minHeight}`);
  }

  const colSpan = clampColSpan(layout.colSpan);
  if (colSpan !== null) {
    style.gridColumn = `span ${colSpan} / span ${colSpan}`;
    keys.push(`span:${colSpan}`);
  }

  return {
    className: classes.join(' '),
    style,
    layoutKey: keys.length > 0 ? keys.join('|') : 'default',
  };
}

/** 子页面内容容器的标准样式：flex 列 + 可压缩高度，配合 fillRemaining 积木撑满剩余空间。 */
export function createFillContainerStyle(): CSSProperties {
  return {
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    height: '100%',
  };
}

/** 子页面按 12 栅格排布积木时的标准样式，colSpan 比例在栅格中生效。 */
export function createAdaptiveGridStyle(columns = ADAPTIVE_MAX_COL_SPAN, gap = 16): CSSProperties {
  const count = Math.max(1, Math.min(ADAPTIVE_MAX_COL_SPAN, Math.floor(columns)));
  return {
    display: 'grid',
    gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`,
    gap,
    alignItems: 'start',
  };
}
