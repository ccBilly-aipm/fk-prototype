import { usePreviewRuntime } from '../preview/PreviewRuntime';
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import {
  BadgeCheck,
  ChevronDown,
  Circle,
  ListChecks,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import type { AppShellHeaderAction, NavItem } from '@fk/shared';
import type { AppShellSchema } from '@fk/shared';
import {
  MIN_CONTENT_SLOT_HEIGHT,
  MIN_CONTENT_SLOT_WIDTH,
  defaultContentSlotSize,
  resolveActiveNavId,
  resolveHeaderTitle,
  useShellStore,
} from '../store/shellStore';

const NAV_ICONS: Record<string, typeof Circle> = {
  'badge-check': BadgeCheck,
  'shield-check': ShieldCheck,
  'list-checks': ListChecks,
};

function NavIcon({ name }: { name?: string }) {
  const Icon = (name && NAV_ICONS[name]) || Circle;
  return <Icon size={14} className="shrink-0" />;
}

function NavTree({
  items,
  depth,
  collapsed,
  activeNavId,
  onSelect,
}: {
  items: NavItem[];
  depth: number;
  collapsed: boolean;
  activeNavId?: string;
  onSelect: (item: NavItem) => void;
}) {
  return (
    <>
      {items.map((item) => {
        const active = item.id === activeNavId;
        const hasChildren = (item.children?.length ?? 0) > 0;
        return (
          <div key={item.id}>
            <button
              type="button"
              data-nav-id={item.id}
              data-active={active ? 'true' : 'false'}
              aria-current={active ? 'page' : undefined}
              title={collapsed ? item.label : undefined}
              onClick={() => onSelect(item)}
              className={`flex w-full items-center gap-2 rounded-md text-[13px] transition-colors ${
                collapsed ? 'h-9 justify-center' : 'h-8'
              } ${active ? 'bg-brand-soft font-medium text-brand' : 'text-ink-2 hover:bg-fill hover:text-ink'}`}
              style={collapsed ? undefined : { paddingLeft: 8 + depth * 14, paddingRight: 8 }}
            >
              <NavIcon name={item.icon} />
              {!collapsed && <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>}
              {!collapsed && item.badge && (
                <span className="shrink-0 rounded-full bg-fill px-1.5 text-[10px] leading-4 text-ink-3">
                  {item.badge}
                </span>
              )}
              {!collapsed && hasChildren && <ChevronDown size={12} className="shrink-0 text-ink-4" />}
            </button>
            {!collapsed && hasChildren && (
              <NavTree
                items={item.children ?? []}
                depth={depth + 1}
                collapsed={collapsed}
                activeNavId={activeNavId}
                onSelect={onSelect}
              />
            )}
          </div>
        );
      })}
    </>
  );
}

function ContentSlot({ children, previewMode, shell, activePageId }: {
  children?: ReactNode;
  previewMode?: boolean;
  shell: AppShellSchema;
  activePageId: string;
}) {
  const setContentSlotMode = useShellStore((s) => s.setContentSlotMode);
  const bodyRef = useRef<HTMLDivElement>(null);
  const { contentSlot } = shell;
  const custom = contentSlot.mode === 'custom';
  const fallback = defaultContentSlotSize(shell);
  const width = contentSlot.width ?? fallback.width;
  const height = contentSlot.height ?? fallback.height;

  // 切页后内容槽滚动条回到顶部
  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0;
      bodyRef.current.scrollLeft = 0;
    }
  }, [activePageId]);

  const beginResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    const onMove = (moveEvent: PointerEvent) => {
      setContentSlotMode('custom', {
        width: Math.max(MIN_CONTENT_SLOT_WIDTH, Math.round(width + moveEvent.clientX - startX)),
        height: Math.max(MIN_CONTENT_SLOT_HEIGHT, Math.round(height + moveEvent.clientY - startY)),
      });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      data-testid="shell-content-slot"
      data-slot-mode={contentSlot.mode}
      className={`relative flex min-h-0 flex-col overflow-hidden rounded-md bg-fill-faint ${
        custom ? 'shrink-0' : 'flex-1'
      } ${previewMode ? '' : 'border border-dashed border-brand-line'}`}
      style={custom ? { width, height, flex: '0 0 auto' } : { flex: '1 1 0%' }}
    >
      {!previewMode && (
        <div className="pointer-events-none absolute right-2 top-2 z-10 flex items-center gap-1.5">
          {custom && (
            <button
              type="button"
              data-testid="shell-slot-fill"
              title="重置为撑满剩余"
              className="pointer-events-auto flex h-5 items-center gap-1 rounded border border-line bg-white px-1.5 text-[10px] text-ink-3 transition-colors hover:border-brand hover:text-brand"
              onClick={(event) => {
                event.stopPropagation();
                setContentSlotMode('fill');
              }}
            >
              <RotateCcw size={10} /> 撑满剩余
            </button>
          )}
          <span className="rounded-sm border border-brand-line bg-brand-soft px-1.5 py-0.5 text-[10px] leading-4 text-brand">
            子页面容器
          </span>
        </div>
      )}
      <div ref={bodyRef} data-testid="shell-content-body" className="flex min-h-0 flex-1 flex-col overflow-auto">
        {children}
      </div>
      {custom && !previewMode && (
        <button
          type="button"
          data-testid="shell-slot-resize"
          aria-label="拖拽调整子容器尺寸"
          title="拖拽调整子容器尺寸"
          className="absolute bottom-0 right-0 z-10 flex h-4 w-4 cursor-nwse-resize items-end justify-end rounded-tl border-l border-t border-brand-line bg-brand-soft p-0.5 text-brand"
          onPointerDown={beginResize}
        >
          <svg width="6" height="6" viewBox="0 0 6 6" aria-hidden="true">
            <path d="M6 0v6H0z" fill="currentColor" />
          </svg>
        </button>
      )}
    </div>
  );
}

export interface AppShellFrameProps {
  children?: ReactNode;
  onSelectPage?: (pageId: string) => void;
  onHeaderAction?: (action: AppShellHeaderAction) => void;
  className?: string;
  preview?: {
    shell: AppShellSchema;
    pageId: string;
    navId?: string;
    sidebarCollapsed: boolean;
    onToggleSidebar: () => void;
    onSelect: (pageId: string, navId: string) => void;
  };
}

export function AppShellFrame({ children, onSelectPage, onHeaderAction, className, preview }: AppShellFrameProps) {
  const officialShell = useShellStore((s) => s.appShell);
  const officialPageId = useShellStore((s) => s.activePageId);
  const loading = useShellStore((s) => s.loading);
  const loadError = useShellStore((s) => s.loadError);
  const toggleSidebar = useShellStore((s) => s.toggleSidebar);
  const setActivePage = useShellStore((s) => s.setActivePage);
  const updatePageOverride = useShellStore((s) => s.updatePageOverride);
  const [notice, setNotice] = useState<string | null>(null);
  const runtime = usePreviewRuntime();
  const shell = preview
    ? { ...preview.shell, sidebar: { ...preview.shell.sidebar, collapsed: preview.sidebarCollapsed } }
    : officialShell;
  const activePageId = preview?.pageId ?? officialPageId;

  const title = resolveHeaderTitle(shell, activePageId);
  const activeNavId = preview?.navId ?? resolveActiveNavId(shell, activePageId);
  const sidebarWidth = shell.sidebar.collapsed ? shell.sidebar.collapsedWidth : shell.sidebar.width;

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 1800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const selectNav = (item: NavItem) => {
    if (preview) {
      const select = () => { if (item.pageId) preview.onSelect(item.pageId, item.id); };
      if (runtime) void runtime.dispatch({ control: item, navId: item.id }, select);
      else select();
      return;
    }
    setActivePage(item.pageId);
    updatePageOverride(item.pageId, { activeNavId: item.id });
    onSelectPage?.(item.pageId);
  };

  const handleHeaderAction = (action: AppShellHeaderAction) => {
    if (preview && runtime) {
      void runtime.dispatch({ control: action });
      return;
    }
    if (onHeaderAction) {
      onHeaderAction(action);
      return;
    }
    if (preview) setNotice(`已点击「${action.label}」`);
    else setNotice(`「${action.label}」为原型演示动作，未绑定行为`);
  };

  return (
    <section
      data-testid="app-shell-frame"
      data-viewport-preset={shell.viewport.preset}
      className={`flex h-full min-h-0 flex-col bg-fill-disabled ${className ?? ''}`}
    >
      {/* 不用 justify-center：舞台宽于可视区时会把左侧推出滚动可达范围，改用 margin auto 居中 */}
      <div className={`flex min-h-0 flex-1 items-start overflow-auto ${preview ? '' : 'p-4'}`}>
        <div
          data-testid="shell-stage"
          className={`relative mx-auto flex shrink-0 flex-col overflow-hidden bg-white ${preview ? '' : 'rounded-lg border border-line shadow-sm'}`}
          style={preview ? { width: '100%', height: '100%' } : { width: shell.viewport.width, height: shell.viewport.height }}
        >
          {shell.header.visible && (
            <header
              data-testid="shell-header"
              className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-white px-4"
              style={{ height: shell.header.height }}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-brand" />
                <h1 data-testid="shell-header-title" className="truncate text-[15px] font-semibold text-ink">
                  {title}
                </h1>
              </div>
              {shell.header.actions.length > 0 && (
                <div className="flex shrink-0 items-center gap-2">
                  {shell.header.actions.map((action) => (
                    <button
                      key={action.id}
                      type="button"
                      data-action-id={action.id}
                      className="flex h-7 shrink-0 items-center rounded-md border border-line bg-white px-2.5 text-[12px] text-ink-2 transition-colors hover:border-brand hover:text-brand"
                      onClick={() => handleHeaderAction(action)}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              )}
            </header>
          )}

          <div className="flex min-h-0 flex-1">
            {shell.sidebar.visible && (
              <aside
                data-testid="shell-sidebar"
                data-collapsed={shell.sidebar.collapsed ? 'true' : 'false'}
                className="flex shrink-0 flex-col border-r border-line bg-white transition-[width] duration-200"
                style={{ width: sidebarWidth }}
              >
                <div
                  className={`flex h-10 shrink-0 items-center border-b border-fill px-2 ${
                    shell.sidebar.collapsed ? 'justify-center' : 'justify-between'
                  }`}
                >
                  {!shell.sidebar.collapsed && (
                    <span className="px-1 text-[11px] font-medium text-ink-4">功能菜单</span>
                  )}
                  {shell.sidebar.collapsible && (
                    <button
                      type="button"
                      data-testid="shell-sidebar-toggle"
                      title={shell.sidebar.collapsed ? '展开侧边栏' : '收起侧边栏'}
                      aria-label={shell.sidebar.collapsed ? '展开侧边栏' : '收起侧边栏'}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-fill hover:text-brand"
                      onClick={preview?.onToggleSidebar ?? toggleSidebar}
                    >
                      {shell.sidebar.collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
                    </button>
                  )}
                </div>
                <nav
                  data-testid="shell-nav"
                  className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-1.5"
                >
                  {shell.sidebar.items.length === 0 ? (
                    !shell.sidebar.collapsed && (
                      <div className="px-2 py-3 text-[12px] text-ink-4">暂无菜单项</div>
                    )
                  ) : (
                    <NavTree
                      items={shell.sidebar.items}
                      depth={0}
                      collapsed={shell.sidebar.collapsed}
                      activeNavId={activeNavId}
                      onSelect={selectNav}
                    />
                  )}
                </nav>
              </aside>
            )}

            <div
              className="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto"
              style={{ padding: shell.contentSlot.padding }}
            >
              <ContentSlot previewMode={!!preview} shell={shell} activePageId={activePageId}>{children}</ContentSlot>
            </div>
          </div>

          {notice && (
            <div
              data-testid="shell-notice"
              role="status"
              className="pointer-events-none absolute left-1/2 top-12 -translate-x-1/2 rounded-md border border-line bg-ink/85 px-2.5 py-1 text-[11px] text-white shadow-sm"
            >
              {notice}
            </div>
          )}

          {!preview && loading && (
            <div
              data-testid="shell-loading"
              className="absolute right-3 top-3 rounded-md border border-line bg-white px-2 py-1 text-[11px] text-ink-3 shadow-sm"
            >
              加载壳层…
            </div>
          )}
          {!preview && loadError && (
            <div
              data-testid="shell-load-error"
              className="absolute inset-x-3 bottom-3 rounded-md border border-danger-line bg-danger-soft px-2 py-1 text-[11px] text-danger"
            >
              壳层加载失败：{loadError}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default AppShellFrame;
