import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CANVAS_ZOOM_MAX, CANVAS_ZOOM_MIN } from '../canvas/canvasZoom';
import { useCanvasViewStore } from './canvasViewStore';

const PALETTE_KEY = 'fk-prototype:sidebar-collapsed:palette';
const PROPS_KEY = 'fk-prototype:sidebar-collapsed:props';

beforeEach(() => {
  localStorage.clear();
  useCanvasViewStore.setState({
    zoom: 1,
    spaceHeld: false,
    panning: false,
    paletteCollapsed: false,
    propsPanelCollapsed: false,
  });
});

afterEach(() => {
  localStorage.clear();
  vi.resetModules();
});

describe('canvasViewStore', () => {
  it('R25：左右侧栏各自独立折叠，并以 "1" / "0" 写入 localStorage', () => {
    useCanvasViewStore.getState().togglePaletteCollapsed();
    expect(useCanvasViewStore.getState().paletteCollapsed).toBe(true);
    expect(useCanvasViewStore.getState().propsPanelCollapsed).toBe(false);
    expect(localStorage.getItem(PALETTE_KEY)).toBe('1');
    expect(localStorage.getItem(PROPS_KEY)).toBeNull();

    useCanvasViewStore.getState().togglePropsPanelCollapsed();
    expect(useCanvasViewStore.getState().propsPanelCollapsed).toBe(true);
    expect(useCanvasViewStore.getState().paletteCollapsed).toBe(true);
    expect(localStorage.getItem(PROPS_KEY)).toBe('1');

    useCanvasViewStore.getState().togglePaletteCollapsed();
    expect(useCanvasViewStore.getState().paletteCollapsed).toBe(false);
    expect(useCanvasViewStore.getState().propsPanelCollapsed).toBe(true);
    expect(localStorage.getItem(PALETTE_KEY)).toBe('0');
  });

  it('R25：刷新后（重新加载模块）从 localStorage 恢复折叠状态', async () => {
    localStorage.setItem(PALETTE_KEY, '1');
    vi.resetModules();
    const fresh = await import('./canvasViewStore');
    expect(fresh.useCanvasViewStore.getState().paletteCollapsed).toBe(true);
    expect(fresh.useCanvasViewStore.getState().propsPanelCollapsed).toBe(false);
  });

  it('localStorage 不可用时保持默认展开，折叠操作也不抛错', async () => {
    const fail = () => {
      throw new Error('SecurityError');
    };
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(fail);
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(fail);
    try {
      vi.resetModules();
      const fresh = await import('./canvasViewStore');
      expect(fresh.useCanvasViewStore.getState().paletteCollapsed).toBe(false);
      expect(fresh.useCanvasViewStore.getState().propsPanelCollapsed).toBe(false);
      expect(() => fresh.useCanvasViewStore.getState().togglePropsPanelCollapsed()).not.toThrow();
      expect(fresh.useCanvasViewStore.getState().propsPanelCollapsed).toBe(true);
    } finally {
      getItem.mockRestore();
      setItem.mockRestore();
    }
  });

  it('R30：缩放限制在 10% ~ 400%，默认 100% 且不持久化', () => {
    expect(useCanvasViewStore.getState().zoom).toBe(1);
    useCanvasViewStore.getState().setZoom(9);
    expect(useCanvasViewStore.getState().zoom).toBe(CANVAS_ZOOM_MAX);
    useCanvasViewStore.getState().setZoom(0.001);
    expect(useCanvasViewStore.getState().zoom).toBe(CANVAS_ZOOM_MIN);
    useCanvasViewStore.getState().setZoom(1.25);
    expect(useCanvasViewStore.getState().zoom).toBe(1.25);
    expect(localStorage.length).toBe(0);
  });

  it('R31：空格按住 / 平移中标记可切换，默认都关闭', () => {
    expect(useCanvasViewStore.getState().spaceHeld).toBe(false);
    expect(useCanvasViewStore.getState().panning).toBe(false);
    useCanvasViewStore.getState().setSpaceHeld(true);
    useCanvasViewStore.getState().setPanning(true);
    expect(useCanvasViewStore.getState().spaceHeld).toBe(true);
    expect(useCanvasViewStore.getState().panning).toBe(true);
    useCanvasViewStore.getState().setSpaceHeld(false);
    useCanvasViewStore.getState().setPanning(false);
    expect(useCanvasViewStore.getState().spaceHeld).toBe(false);
    expect(useCanvasViewStore.getState().panning).toBe(false);
    expect(localStorage.length).toBe(0);
  });
});
