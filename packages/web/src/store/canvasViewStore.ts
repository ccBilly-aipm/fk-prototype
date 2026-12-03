import { clampZoom } from '../canvas/canvasZoom';
import { create } from 'zustand';

const PALETTE_COLLAPSED_KEY = 'fk-prototype:sidebar-collapsed:palette';
const PROPS_COLLAPSED_KEY = 'fk-prototype:sidebar-collapsed:props';

/* 与原型运行时一致的折叠状态持久化方式：原生 localStorage 记 '1' / '0'，不可用时保持默认。 */
function readCollapsed(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeCollapsed(key: string, collapsed: boolean): void {
  try {
    localStorage.setItem(key, collapsed ? '1' : '0');
  } catch {
    /* 忽略持久化失败 */
  }
}

interface CanvasViewState {
  /** 画布缩放比例：仅视图效果，不写页面 JSON，也不持久化 */
  zoom: number;
  /** 是否按住空格（平移待命） */
  spaceHeld: boolean;
  /** 是否正在按住左键/中键拖拽平移画布 */
  panning: boolean;
  /** 左侧积木库是否收起（本地持久化） */
  paletteCollapsed: boolean;
  /** 右侧属性面板是否收起（本地持久化） */
  propsPanelCollapsed: boolean;
  setZoom: (zoom: number) => void;
  setSpaceHeld: (value: boolean) => void;
  setPanning: (value: boolean) => void;
  togglePaletteCollapsed: () => void;
  togglePropsPanelCollapsed: () => void;
}

export const useCanvasViewStore = create<CanvasViewState>()((set, get) => ({
  zoom: 1,
  spaceHeld: false,
  panning: false,
  paletteCollapsed: readCollapsed(PALETTE_COLLAPSED_KEY),
  propsPanelCollapsed: readCollapsed(PROPS_COLLAPSED_KEY),

  setZoom: (zoom) => set({ zoom: clampZoom(zoom) }),
  setSpaceHeld: (value) => set({ spaceHeld: value }),
  setPanning: (value) => set({ panning: value }),

  togglePaletteCollapsed: () => {
    const next = !get().paletteCollapsed;
    writeCollapsed(PALETTE_COLLAPSED_KEY, next);
    set({ paletteCollapsed: next });
  },
  togglePropsPanelCollapsed: () => {
    const next = !get().propsPanelCollapsed;
    writeCollapsed(PROPS_COLLAPSED_KEY, next);
    set({ propsPanelCollapsed: next });
  },
}));
