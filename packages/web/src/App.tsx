import { useCallback, useEffect, useState } from 'react';
import { API_ROUTES } from '@fk/shared';
import type { ReverseImportResult, SiteTreeSchema } from '@fk/shared';
import { BlockPalette, CanvasDndProvider, CanvasStage, EditorSidebar, PropertyPanel } from './canvas';
import { ExploreWorkspace } from './explore';
import { CompareView } from './features/CompareView';
import { ReverseImportDialog } from './features/ReverseImportDialog';
import type { AfterImport } from './features/ReverseImportDialog';
import { SnapshotDrawer } from './features/SnapshotDrawer';
import type { SnapshotDrawerMode } from './features/SnapshotDrawer';
import { TopToolbar } from './features/TopToolbar';
import { WorkspaceToolbar } from './features/WorkspaceToolbar';
import { FullscreenPreview } from './features/preview/FullscreenPreview';
import { AppShellFrame, ShellConfigPanel, flushShellSave, hasPendingShellSave, useShellStore } from './shell';
import { SiteTreeWorkspace } from './sitemap';
import { startRealtimeSync, subscribeRealtimeEvents, useEditorStore } from './store/editorStore';
import { useExploreStore } from './store/exploreStore';
import { flushSiteTree, useSiteTreeStore } from './store/siteTreeStore';
import { useCanvasViewStore } from './store/canvasViewStore';
import { useTemplateStore } from './store/templateStore';
import { useUiStore } from './store/uiStore';
import { usePreviewStore } from './store/previewStore';
import { SaveTemplateModal, SelectionToolbar, TemplateLibraryDrawer } from './templates';

async function refreshSiteTree(): Promise<void> {
  const res = await fetch(API_ROUTES.siteTree, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  // applyRemoteSiteTree 自身会在本地有未保存改动时忽略远端内容
  useSiteTreeStore.getState().applyRemoteSiteTree((await res.json()) as SiteTreeSchema);
}

/** 订阅迭代二/三新增的 4 类热刷新事件；返回取消订阅函数。 */
export function subscribeWorkspaceRealtimeEvents(): () => void {
  return subscribeRealtimeEvents((event) => {
    switch (event.type) {
      case 'app-shell:updated':
        if (!hasPendingShellSave()) void useShellStore.getState().loadAppShell();
        return;
      case 'site-tree:updated':
        void refreshSiteTree();
        return;
      case 'templates:updated':
        void useTemplateStore.getState().fetchTemplates();
        return;
      case 'explorations:updated':
        void useExploreStore.getState().fetchBatches();
        return;
      default:
        return;
    }
  });
}

function flushWorkspaceOnExit(): void {
  void flushShellSave();
  void flushSiteTree();
}

async function flushBeforeImport(): Promise<void> {
  const results = await Promise.all([useEditorStore.getState().saveNow(), flushShellSave(), flushSiteTree()]);
  if (results.some((saved) => !saved)) throw new Error('工作区有编辑尚未保存，请先处理保存失败的内容。');
}

export { shouldExitPreviewOnEscape } from './features/preview/FullscreenPreview';

export default function App() {
  const compareMode = useUiStore((s) => s.compareMode);
  const previewOpen = usePreviewStore((s) => s.session !== null);
  const viewportWidth = useUiStore((s) => s.viewportWidth);
  const mainView = useUiStore((s) => s.mainView);
  const shellEnabled = useUiStore((s) => s.shellEnabled);
  const shellConfigOpen = useUiStore((s) => s.shellConfigOpen);
  const templateLibraryOpen = useUiStore((s) => s.templateLibraryOpen);
  const setTemplateLibraryOpen = useUiStore((s) => s.setTemplateLibraryOpen);
  const saveTemplateOpen = useUiStore((s) => s.saveTemplateOpen);
  const setSaveTemplateOpen = useUiStore((s) => s.setSaveTemplateOpen);
  const selectMode = useTemplateStore((s) => s.selectMode);
  const paletteCollapsed = useCanvasViewStore((s) => s.paletteCollapsed);
  const propsPanelCollapsed = useCanvasViewStore((s) => s.propsPanelCollapsed);
  const togglePaletteCollapsed = useCanvasViewStore((s) => s.togglePaletteCollapsed);
  const togglePropsPanelCollapsed = useCanvasViewStore((s) => s.togglePropsPanelCollapsed);
  const project = useEditorStore((s) => s.project);
  const currentPageId = useEditorStore((s) => s.currentPage?.id);
  const loadError = useEditorStore((s) => s.loadError);
  const [drawer, setDrawer] = useState<{ open: boolean; mode: SnapshotDrawerMode }>({
    open: false,
    mode: 'history',
  });
  const [reverseImportFile, setReverseImportFile] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!importNotice) return;
    const timer = window.setTimeout(() => setImportNotice(null), 2500);
    return () => window.clearTimeout(timer);
  }, [importNotice]);

  useEffect(() => {
    if (useEditorStore.getState().wsStatus !== 'closed') return;
    return startRealtimeSync();
  }, []);

  useEffect(() => {
    // 壳层数据始终预加载，供「存为模板·包含公共壳层」使用
    void useShellStore.getState().loadAppShell();
    void useSiteTreeStore.getState().loadSiteTree();
    return subscribeWorkspaceRealtimeEvents();
  }, []);

  useEffect(() => {
    window.addEventListener('pagehide', flushWorkspaceOnExit);
    return () => window.removeEventListener('pagehide', flushWorkspaceOnExit);
  }, []);

  // 当前页切换时同步壳层激活页（顶栏标题覆盖、菜单高亮）
  useEffect(() => {
    useShellStore.getState().setActivePage(currentPageId ?? '');
  }, [currentPageId]);

  const closeDrawer = () => setDrawer((prev) => ({ ...prev, open: false }));

  const openImportedPage = async (result: ReverseImportResult, next: AfterImport) => {
    const imported = result.pages[0];
    if (!imported) return;
    const editor = useEditorStore.getState();
    try {
      await Promise.all([editor.loadProject(), useShellStore.getState().loadAppShell(), refreshSiteTree()]);
      await editor.loadPage(imported.pageId);
    } catch {
      await editor.loadPage(imported.pageId);
    }
    const ui = useUiStore.getState();
    ui.setMainView('canvas');
    ui.setShellConfigOpen(false);
    if (result.shellUpdated) ui.setShellEnabled(true);
    if (next === 'marks') ui.setShowMarks(true);
    const doc = useEditorStore.getState().currentPage;
    const loaded = doc?.id === imported.pageId && !useEditorStore.getState().loadError;
    if (loaded && imported.derivedVariantId) editor.setActiveVariant(imported.derivedVariantId);
    ui.setCompareMode(loaded && next === 'compare');
    useTemplateStore.getState().setSelectMode(false);
    setReverseImportFile(null);
    setImportNotice(loaded ? `已导入 ${result.pages.length} 个页面并保存原版基线` : '页面已导入，请从页面菜单重新打开');
  };

  const exitPreview = useCallback(() => {
    if (usePreviewStore.getState().saving) return;
    usePreviewStore.getState().close();
    if (document.fullscreenElement === document.documentElement) {
      void document.exitFullscreen?.().catch(() => undefined);
    }
  }, []);

  const enterPreview = () => {
    const { currentPage, activeVariantId, loading } = useEditorStore.getState();
    if (!currentPage || loading || usePreviewStore.getState().session) return;
    const { appShell } = useShellStore.getState();
    const showShell = shellEnabled || appShell.sidebar.items.length > 0 ||
      appShell.header.actions.length > 0 || Object.keys(appShell.pageOverrides).length > 0;
    usePreviewStore.getState().start(currentPage, activeVariantId, {
      shell: showShell ? appShell : undefined,
      tree: useSiteTreeStore.getState().siteTree,
    });
    // Fullscreen must be requested synchronously from the toolbar click. CSS covers rejection or native exit.
    const id = usePreviewStore.getState().session?.id;
    void document.documentElement.requestFullscreen?.().then(() => {
      if (!usePreviewStore.getState().session && id && document.fullscreenElement === document.documentElement) {
        return document.exitFullscreen?.();
      }
    }).catch(() => undefined);
  };

  const handleJumpToPage = async (pageId: string, blockId?: string) => {
    useUiStore.getState().setMainView('canvas');
    useUiStore.getState().setCompareMode(false);
    useUiStore.getState().setShellConfigOpen(false);
    if (useEditorStore.getState().currentPage?.id !== pageId) {
      await useEditorStore.getState().loadPage(pageId);
    }
    if (blockId) useEditorStore.getState().selectBlock(blockId);
  };

  const canvasStage = shellEnabled && !compareMode ? (
    <AppShellFrame
      className="min-w-0 flex-1"
      onSelectPage={(pageId) => void useEditorStore.getState().loadPage(pageId)}
    >
      <CanvasStage embeddedInShell />
    </AppShellFrame>
  ) : (
    <CanvasStage />
  );

  if (previewOpen) return <FullscreenPreview initialWidth={viewportWidth} onExit={exitPreview} />;

  const showSidePanels = !compareMode && mainView === 'canvas';
  const showSelectionToolbar = selectMode && showSidePanels;

  return (
    <div className="flex h-full flex-col bg-fill-disabled text-sm text-ink">
      <TopToolbar onEnterPreview={enterPreview} onOpenSnapshots={(mode) => setDrawer({ open: true, mode })} />
      <WorkspaceToolbar onReverseImport={() => setReverseImportFile('')} />
      {importNotice && (
        <p role="status" className="fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-md bg-ink/85 px-3 py-2 text-xs text-white">
          {importNotice}
        </p>
      )}
      <CanvasDndProvider>
        <div className="relative flex min-h-0 flex-1">
          {showSidePanels && (
            <EditorSidebar
              side="left"
              widthClass="w-60"
              label="积木库"
              collapsed={paletteCollapsed}
              onToggle={togglePaletteCollapsed}
            >
              <BlockPalette />
            </EditorSidebar>
          )}
          {mainView === 'sitemap' ? (
            <SiteTreeWorkspace onJumpToPage={handleJumpToPage} onReverseImport={setReverseImportFile} className="min-h-0 flex-1" />
          ) : mainView === 'explore' ? (
            <ExploreWorkspace className="min-h-0 flex-1" />
          ) : compareMode ? (
            <CompareView />
          ) : (
            canvasStage
          )}
          {showSidePanels &&
            (shellConfigOpen ? (
              <ShellConfigPanel pages={project?.pages ?? []} />
            ) : (
              <EditorSidebar
                side="right"
                widthClass="w-72"
                label="属性面板"
                collapsed={propsPanelCollapsed}
                onToggle={togglePropsPanelCollapsed}
              >
                <PropertyPanel />
              </EditorSidebar>
            ))}
          {showSelectionToolbar && <SelectionToolbar onSaveAsTemplate={() => setSaveTemplateOpen(true)} />}
        </div>
      </CanvasDndProvider>
      <SnapshotDrawer open={drawer.open} mode={drawer.mode} onClose={closeDrawer} />
      {reverseImportFile !== null && (
        <ReverseImportDialog
          initialFile={reverseImportFile}
          onClose={() => setReverseImportFile(null)}
          onBeforeRequest={flushBeforeImport}
          onImported={openImportedPage}
        />
      )}
      <SaveTemplateModal open={saveTemplateOpen} onClose={() => setSaveTemplateOpen(false)} />
      <TemplateLibraryDrawer open={templateLibraryOpen} onClose={() => setTemplateLibraryOpen(false)} />
      {loadError && (
        <div className="shrink-0 border-t border-danger-line bg-danger-soft px-4 py-2 text-xs text-danger">
          加载失败：{loadError}
        </div>
      )}

    </div>
  );
}
