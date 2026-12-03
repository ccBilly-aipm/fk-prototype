import { create } from 'zustand';

export type ViewportWidth = 1440 | 1280 | 600;

export const VIEWPORT_OPTIONS: readonly ViewportWidth[] = [1440, 1280, 600];

export type MainView = 'canvas' | 'sitemap' | 'explore';

interface UiState {
  compareMode: boolean;
  showMarks: boolean;
  previewMode: boolean;
  viewportWidth: ViewportWidth;
  mainView: MainView;
  shellEnabled: boolean;
  shellConfigOpen: boolean;
  templateLibraryOpen: boolean;
  saveTemplateOpen: boolean;
  setCompareMode: (value: boolean) => void;
  toggleCompareMode: () => void;
  setShowMarks: (value: boolean) => void;
  toggleMarks: () => void;
  setPreviewMode: (value: boolean) => void;
  togglePreviewMode: () => void;
  setViewportWidth: (width: ViewportWidth) => void;
  setMainView: (view: MainView) => void;
  setShellEnabled: (value: boolean) => void;
  toggleShellEnabled: () => void;
  setShellConfigOpen: (value: boolean) => void;
  toggleShellConfigOpen: () => void;
  setTemplateLibraryOpen: (value: boolean) => void;
  setSaveTemplateOpen: (value: boolean) => void;
}

export const useUiStore = create<UiState>()((set) => ({
  compareMode: false,
  showMarks: true,
  previewMode: false,
  viewportWidth: 1440,
  mainView: 'canvas',
  shellEnabled: false,
  shellConfigOpen: false,
  templateLibraryOpen: false,
  saveTemplateOpen: false,
  setCompareMode: (value) =>
    set(value ? { compareMode: true, mainView: 'canvas', shellConfigOpen: false } : { compareMode: value }),
  toggleCompareMode: () => set((s) => (s.compareMode ? { compareMode: false } : { compareMode: true, mainView: 'canvas', shellConfigOpen: false })),
  setShowMarks: (value) => set({ showMarks: value }),
  toggleMarks: () => set((s) => ({ showMarks: !s.showMarks })),
  setPreviewMode: (value) => set({ previewMode: value }),
  togglePreviewMode: () => set((s) => ({ previewMode: !s.previewMode })),
  setViewportWidth: (width) => set({ viewportWidth: width }),
  setMainView: (view) =>
    set(
      view === 'canvas'
        ? { mainView: view }
        : { mainView: view, compareMode: false, shellConfigOpen: false },
    ),
  setShellEnabled: (value) => set(value ? { shellEnabled: true } : { shellEnabled: false, shellConfigOpen: false }),
  toggleShellEnabled: () => set((s) => (s.shellEnabled ? { shellEnabled: false, shellConfigOpen: false } : { shellEnabled: true })),
  setShellConfigOpen: (value) =>
    set(value ? { shellConfigOpen: true, mainView: 'canvas', compareMode: false, shellEnabled: true } : { shellConfigOpen: false }),
  toggleShellConfigOpen: () => set((s) => (s.shellConfigOpen ? { shellConfigOpen: false } : { shellConfigOpen: true, mainView: 'canvas', compareMode: false, shellEnabled: true })),
  setTemplateLibraryOpen: (value) => set({ templateLibraryOpen: value }),
  setSaveTemplateOpen: (value) => set({ saveTemplateOpen: value }),
}));
