import { useTemplateStore } from '../store/templateStore';
import { useUiStore } from '../store/uiStore';
import type { MainView } from '../store/uiStore';

const TOOLBAR_BTN =
  'flex h-6 items-center rounded-md border border-transparent px-2 text-[12px] text-ink-3 transition-colors hover:bg-fill hover:text-ink aria-pressed:border-line aria-pressed:bg-white aria-pressed:font-medium aria-pressed:text-brand';

const VIEW_BUTTONS: Array<{ view: MainView; label: string; testId: string }> = [
  { view: 'canvas', label: '画布', testId: 'nav-view-canvas' },
  { view: 'sitemap', label: '页面树', testId: 'nav-view-sitemap' },
  { view: 'explore', label: '方案探索', testId: 'nav-view-explore' },
];

export function WorkspaceToolbar({ className = '', onReverseImport }: { className?: string; onReverseImport?: () => void }) {
  const mainView = useUiStore((s) => s.mainView);
  const setMainView = useUiStore((s) => s.setMainView);
  const shellEnabled = useUiStore((s) => s.shellEnabled);
  const toggleShellEnabled = useUiStore((s) => s.toggleShellEnabled);
  const shellConfigOpen = useUiStore((s) => s.shellConfigOpen);
  const toggleShellConfigOpen = useUiStore((s) => s.toggleShellConfigOpen);
  const setTemplateLibraryOpen = useUiStore((s) => s.setTemplateLibraryOpen);
  const selectMode = useTemplateStore((s) => s.selectMode);

  const switchView = (view: MainView) => {
    if (view !== 'canvas') useTemplateStore.getState().setSelectMode(false);
    setMainView(view);
  };

  const handleToggleShell = () => {
    if (!shellEnabled) {
      useUiStore.getState().setMainView('canvas');
      useUiStore.getState().setCompareMode(false);
    }
    toggleShellEnabled();
  };

  const handleToggleSelectMode = () => {
    const next = !selectMode;
    if (next) {
      useUiStore.getState().setMainView('canvas');
      useUiStore.getState().setCompareMode(false);
    }
    useTemplateStore.getState().setSelectMode(next);
  };

  return (
    <div
      data-testid="workspace-toolbar"
      className={`flex h-9 shrink-0 items-center justify-between gap-3 border-b border-line bg-fill-faint px-2 ${className}`}
    >
      <div className="flex min-w-0 items-center gap-1">
        {VIEW_BUTTONS.map((item) => (
          <button
            key={item.view}
            type="button"
            data-testid={item.testId}
            aria-pressed={mainView === item.view}
            onClick={() => switchView(item.view)}
            className={TOOLBAR_BTN}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {onReverseImport && <button type="button" className={TOOLBAR_BTN} onClick={onReverseImport}>逆向导入</button>}
        <button
          type="button"
          data-testid="toggle-shell"
          aria-pressed={shellEnabled}
          onClick={handleToggleShell}
          className={TOOLBAR_BTN}
        >
          壳层
        </button>
        <button
          type="button"
          data-testid="toggle-shell-config"
          aria-pressed={shellConfigOpen}
          onClick={toggleShellConfigOpen}
          className={TOOLBAR_BTN}
        >
          壳层配置
        </button>
        <button
          type="button"
          data-testid="open-template-library"
          onClick={() => setTemplateLibraryOpen(true)}
          className={TOOLBAR_BTN}
        >
          模板库
        </button>
        <button
          type="button"
          data-testid="toggle-select-mode"
          aria-pressed={selectMode}
          onClick={handleToggleSelectMode}
          className={TOOLBAR_BTN}
        >
          多选
        </button>
      </div>
    </div>
  );
}

export default WorkspaceToolbar;
