import { activeVariantOf } from '@fk/shared';
import { Eye, RotateCcw, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BlockContent } from '../../canvas/BlockContent';
import { AppShellFrame } from '../../shell/AppShellFrame';
import { changedPreviewPages, usePreviewStore } from '../../store/previewStore';
import { VIEWPORT_OPTIONS } from '../../store/uiStore';
import type { ViewportWidth } from '../../store/uiStore';
import { PreviewRuntimeProvider } from '../../preview/PreviewRuntime';
import { PreviewModal } from '../../blocks/enhanced/ModalDrawerBlock';
import { PreviewContext } from './previewContext';

const buttonClass = 'inline-flex min-h-8 items-center justify-center gap-1 rounded-md px-2.5 text-xs font-medium hover:bg-fill disabled:opacity-40 disabled:hover:bg-transparent';
const primaryClass = 'inline-flex min-h-8 items-center justify-center rounded-md bg-brand px-3 text-xs font-medium text-white hover:bg-brand-strong disabled:opacity-40';

export function shouldExitPreviewOnEscape(event: KeyboardEvent): boolean {
  return event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('[data-enhanced-overlay]');
}

export function FullscreenPreview({ initialWidth, onExit }: { initialWidth: ViewportWidth; onExit: () => void }) {
  const session = usePreviewStore((state) => state.session);
  const loading = usePreviewStore((state) => state.loading);
  const saving = usePreviewStore((state) => state.saving);
  const error = usePreviewStore((state) => state.error);
  const [width, setWidth] = useState(initialWidth);
  const [editCopy, setEditCopy] = useState(false);
  const [hover, setHover] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [confirmation, setConfirmation] = useState<'save' | 'exit' | null>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const recallRef = useRef<HTMLButtonElement>(null);
  const confirmationWasOpen = useRef(false);
  const visible = hover || revealed;
  const dirtyPages = useMemo(() => changedPreviewPages(session), [session]);

  useEffect(() => {
    if (confirmation) confirmRef.current?.focus();
    else if (confirmationWasOpen.current) recallRef.current?.focus();
    confirmationWasOpen.current = !!confirmation;
  }, [confirmation]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === 'KeyP' && !event.repeat) {
        event.preventDefault();
        setRevealed((value) => !value);
        return;
      }
      if (!shouldExitPreviewOnEscape(event) || usePreviewStore.getState().saving) return;
      event.preventDefault();
      if (confirmation) {
        setConfirmation(null);
      } else {
        // An input may commit on blur. Read the sandbox after that commit.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        if (changedPreviewPages(usePreviewStore.getState().session).length) setConfirmation('exit');
        else onExit();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [confirmation, onExit]);

  useEffect(() => {
    const onFullscreenChange = () => {
      // The browser may consume Esc to exit native fullscreen before the app receives it.
      if (!document.fullscreenElement && document.querySelector('[data-enhanced-overlay]')) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  if (!session) return null;
  const entry = session.pages.get(session.pageId)!;
  const blocks = activeVariantOf(entry.draft.doc, entry.variantId)?.blocks ?? [];
  const reset = () => {
    usePreviewStore.getState().reset();
    setEditCopy(false);
  };

  const save = async () => {
    const ok = await usePreviewStore.getState().save();
    if (!ok) return;
    if (confirmation === 'exit') onExit();
    else {
      setConfirmation(null);
    }
  };

  const page = (
    <main key={session.pageId} className="min-h-0 min-w-0 flex-1 space-y-3 overflow-auto bg-fill-faint p-4">
      {blocks.map((block) => <BlockContent key={block.id} block={block} isSelected={false} previewMode />)}
    </main>
  );

  return (
    <div data-testid="fullscreen-preview" className="fixed inset-0 z-50 flex bg-fill text-sm text-ink">
      <div className="flex min-w-0 flex-1 overflow-auto" inert={!!confirmation || saving} aria-busy={loading}>
        <div
          key={session.resetVersion}
          data-testid="preview-viewport"
          className="mx-auto flex h-full shrink-0 flex-col bg-white"
          style={{ width }}
        >
          <PreviewRuntimeProvider
            key={session.pageId}
            pageId={session.pageId}
            blocks={blocks}
            tree={session.tree}
            state={entry.draft.interactions}
            onUpdate={(update, record) =>
              usePreviewStore.getState().updateInteractions(session.id, session.pageId, update, record)}
            navigate={async (pageId, navId) => {
              await usePreviewStore.getState().navigate(pageId, navId);
              return usePreviewStore.getState().session?.pageId === pageId;
            }}
          >
            <PreviewContext.Provider value={{ sessionId: session.id, pageId: session.pageId, draft: entry.draft, blocks, editCopy }}>
              {session.shell ? (
                <AppShellFrame
                  preview={{
                    shell: session.shell,
                    pageId: session.pageId,
                    navId: session.navId,
                    sidebarCollapsed: session.sidebarCollapsed ?? session.shell.sidebar.collapsed,
                    onToggleSidebar: () => usePreviewStore.getState().toggleSidebar(),
                    onSelect: (pageId, navId) => void usePreviewStore.getState().navigate(pageId, navId),
                  }}
                >
                  {page}
                </AppShellFrame>
              ) : page}
              <PreviewModal renderBlock={(block) => <BlockContent key={block.id} block={block} isSelected={false} previewMode />} />
            </PreviewContext.Provider>
          </PreviewRuntimeProvider>
        </div>
      </div>

      <div
        className="absolute right-2 top-0 z-[60] flex max-w-[calc(100%-1rem)] flex-col items-end"
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        inert={!!confirmation}
      >
        <button
          ref={recallRef}
          type="button"
          aria-label="预览控制（Alt+P）"
          aria-keyshortcuts="Alt+P"
          aria-expanded={visible}
          aria-controls="preview-controls"
          title="预览控制（Alt+P）"
          className="flex h-5 w-12 items-center justify-center rounded-b-md bg-ink/15 text-ink-2 transition-colors hover:bg-white focus-visible:bg-white"
          onClick={() => setRevealed((value) => !value)}
        >
          <Eye size={13} />
        </button>
        <div
          id="preview-controls"
          role="toolbar"
          aria-label="预览控制"
          hidden={!visible}
          className="mt-1 rounded-lg border border-line bg-white p-1.5 shadow-lg"
          onBlur={(event) => {
            if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) setRevealed(false);
          }}
        >
          <div className="flex flex-wrap items-center justify-end gap-1">
            <div role="group" aria-label="视口宽度" className="flex rounded-md bg-fill/60">
              {VIEWPORT_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={option === width}
                  className={`${buttonClass} ${option === width ? 'bg-brand-soft text-brand' : ''}`}
                  onClick={() => setWidth(option)}
                >
                  {option}
                </button>
              ))}
            </div>
            <button type="button" className={buttonClass} aria-pressed={editCopy} onClick={() => setEditCopy(!editCopy)}>
              微调文案
            </button>
            <button type="button" className={buttonClass} disabled={!session.history.length || saving} onClick={() => usePreviewStore.getState().undo()}>
              <Undo2 size={14} /> 撤回上一步
            </button>
            <button type="button" className={buttonClass} disabled={saving} onClick={reset}>
              <RotateCcw size={14} /> 一键回档
            </button>
            <button
              type="button"
              className={dirtyPages.length ? primaryClass : buttonClass}
              disabled={!dirtyPages.length || saving}
              onClick={() => setConfirmation('save')}
            >
              保存改动到正式稿
            </button>
            <button type="button" className={buttonClass} disabled={saving} onClick={() => {
              if (changedPreviewPages(usePreviewStore.getState().session).length) setConfirmation('exit');
              else onExit();
            }}>
              <X size={14} /> 退出预览
            </button>
          </div>
        </div>
      </div>

      {confirmation && (
        <div className="absolute inset-0 z-[70] grid place-items-center bg-black/40 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="preview-confirm-title" className="w-full max-w-md rounded-xl bg-white p-5 shadow-2xl">
            <h2 id="preview-confirm-title" className="text-base font-semibold">
              {confirmation === 'exit' ? '退出预览？' : '保存改动到正式稿？'}
            </h2>
            <p className="mt-2 text-xs leading-5 text-ink-3">
              {dirtyPages.length ? `将写入 ${dirtyPages.length} 个页面（${dirtyPages.map(({ draft }) => draft.doc.title).join('、')}）。` : '页面改动已写入正式稿。'}
            </p>
            {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button ref={confirmRef} type="button" className={buttonClass} disabled={saving} onClick={() => {
                setConfirmation(null);
              }}>
                继续预览
              </button>
              {confirmation === 'exit' && (
                <button type="button" className={`${buttonClass} text-danger`} disabled={saving} onClick={onExit}>
                  丢弃并退出
                </button>
              )}
              <button type="button" className={primaryClass} disabled={saving} onClick={() => void save()}>
                {saving ? '保存中…' : confirmation === 'exit' ? '保存并退出' : '确认保存'}
              </button>
            </div>
          </section>
        </div>
      )}
      {!confirmation && (error || loading) && (
        <p role={error ? 'alert' : 'status'} className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-md bg-white px-3 py-2 shadow">
          {error ?? '加载页面…'}
        </p>
      )}
    </div>
  );
}
