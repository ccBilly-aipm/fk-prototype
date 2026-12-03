import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  Columns2,
  Copy,
  Delete,
  Eye,
  Highlighter,
  ListClock,
  Loader2,
  Pencil,
  Redo2,
  Undo2,
} from 'lucide-react';
import { useEditorStore } from '../store/editorStore';
import type { SaveStatus } from '../store/editorStore';
import { VIEWPORT_OPTIONS, useUiStore } from '../store/uiStore';
import { deleteVariant, duplicateVariant, renameVariant } from './variantOps';
import type { SnapshotDrawerMode } from './SnapshotDrawer';

export interface TopToolbarProps {
  onOpenSnapshots: (mode: SnapshotDrawerMode) => void;
  onEnterPreview?: () => void;
}

const SAVE_LABEL: Record<SaveStatus, string> = {
  idle: '',
  saving: '保存中…',
  saved: '已保存',
  error: '保存失败',
};

const WS_LABEL = {
  open: '实时同步',
  connecting: '连接中',
  closed: '未连接',
} as const;

const WS_DOT = {
  open: 'bg-success',
  connecting: 'bg-warning-icon',
  closed: 'bg-line-strong',
} as const;

function ToggleButton({
  active,
  onClick,
  icon,
  label,
  title,
  disabled,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
  title?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title ?? label}
      disabled={disabled}
      className={`flex h-7 items-center gap-1 rounded-md px-2 text-[12px] transition-colors disabled:opacity-40 ${
        active ? 'bg-brand-muted text-brand' : 'text-ink-3 hover:bg-fill'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

export function TopToolbar({ onOpenSnapshots, onEnterPreview }: TopToolbarProps) {
  const project = useEditorStore((s) => s.project);
  const page = useEditorStore((s) => s.currentPage);
  const activeVariantId = useEditorStore((s) => s.activeVariantId);
  const saveStatus = useEditorStore((s) => s.saveStatus);
  const wsStatus = useEditorStore((s) => s.wsStatus);
  const canUndo = useEditorStore((s) => s.past.length > 0);
  const canRedo = useEditorStore((s) => s.future.length > 0);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const loadPage = useEditorStore((s) => s.loadPage);
  const setActiveVariant = useEditorStore((s) => s.setActiveVariant);

  const viewportWidth = useUiStore((s) => s.viewportWidth);
  const setViewportWidth = useUiStore((s) => s.setViewportWidth);
  const compareMode = useUiStore((s) => s.compareMode);
  const toggleCompareMode = useUiStore((s) => s.toggleCompareMode);
  const showMarks = useUiStore((s) => s.showMarks);
  const toggleMarks = useUiStore((s) => s.toggleMarks);
  const loading = useEditorStore((s) => s.loading);

  const [openMenu, setOpenMenu] = useState<'page' | 'variant' | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [busy, setBusy] = useState(false);
  const [variantError, setVariantError] = useState<string | null>(null);
  const leftRef = useRef<HTMLDivElement>(null);

  const activeVariant = page?.variants.find((variant) => variant.id === activeVariantId) ?? page?.variants[0];

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!leftRef.current?.contains(event.target as Node)) {
        setOpenMenu(null);
        setRenaming(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenu(null);
        setRenaming(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const closeMenu = () => {
    setOpenMenu(null);
    setRenaming(false);
    setVariantError(null);
  };

  const switchPage = (pageId: string) => {
    closeMenu();
    if (pageId !== page?.id) void loadPage(pageId);
  };

  const startRename = () => {
    if (!activeVariant) return;
    setDraftName(activeVariant.name);
    setVariantError(null);
    setRenaming(true);
  };

  const commitRename = async () => {
    if (!activeVariant) return;
    const name = draftName.trim();
    if (!name) return;
    if (name === activeVariant.name) {
      setRenaming(false);
      return;
    }
    setBusy(true);
    const ok = await renameVariant(activeVariant.id, name);
    setBusy(false);
    if (ok) {
      setRenaming(false);
      closeMenu();
    } else {
      setVariantError('重命名失败，请重试');
    }
  };

  const handleDuplicate = async () => {
    if (!activeVariant || busy) return;
    setBusy(true);
    setVariantError(null);
    const id = await duplicateVariant(activeVariant.id, { activate: true });
    setBusy(false);
    if (id) closeMenu();
    else setVariantError('复制方案失败，请重试');
  };

  const handleDelete = async () => {
    if (!activeVariant || busy) return;
    if (!page || page.variants.length <= 1) return;
    const confirmed = window.confirm(`确定删除「${activeVariant.name}」？该方案下的积木会一并移除。`);
    if (!confirmed) return;
    setBusy(true);
    setVariantError(null);
    const ok = await deleteVariant(activeVariant.id);
    setBusy(false);
    if (ok) closeMenu();
    else setVariantError('删除方案失败，请重试');
  };

  return (
    <header className="flex h-11 shrink-0 select-none items-center justify-between gap-3 border-b border-line bg-white px-3">
      <div ref={leftRef} className="flex min-w-0 flex-1 items-center gap-1.5">
        <span className="min-w-0 max-w-[190px] shrink truncate text-[13px] font-semibold text-ink">
          {project?.name ?? '未加载项目'}
        </span>
        <span className="shrink-0 text-[12px] text-line-strong">/</span>

        <div className="relative min-w-0">
          <button
            type="button"
            title="切换页面"
            onClick={() => {
              setOpenMenu(openMenu === 'page' ? null : 'page');
              setRenaming(false);
            }}
            className={`flex h-7 min-w-0 items-center gap-1 rounded-md px-2 text-[12px] ${
              openMenu === 'page' ? 'bg-fill text-ink' : 'text-ink hover:bg-fill'
            }`}
          >
            <span className="min-w-0 max-w-[160px] truncate">{page?.title ?? '未选择页面'}</span>
            <ChevronDown size={13} className="shrink-0 text-ink-4" />
          </button>
          {openMenu === 'page' && (
            <div className="absolute left-0 top-full z-50 mt-1 w-64 rounded-lg border border-line bg-white py-1 shadow-lg">
              <div className="px-2.5 py-1.5 text-[11px] font-medium text-ink-4">切换页面</div>
              {(project?.pages ?? []).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchPage(item.id)}
                  className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[13px] text-ink hover:bg-fill"
                >
                  <span className="truncate">{item.title}</span>
                  {item.id === page?.id && <Check size={14} className="shrink-0 text-brand" />}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="relative min-w-0">
          <button
            type="button"
            title="切换方案"
            onClick={() => {
              setOpenMenu(openMenu === 'variant' ? null : 'variant');
              setRenaming(false);
              setVariantError(null);
            }}
            className={`flex h-7 min-w-0 max-w-[240px] items-center gap-1 rounded-md px-2 text-[12px] ${
              openMenu === 'variant' ? 'bg-fill text-brand' : 'text-brand hover:bg-fill'
            }`}
          >
            <span className="min-w-0 truncate">{activeVariant?.name ?? '未选择方案'}</span>
            <ChevronDown size={13} className="shrink-0 text-brand" />
          </button>
          {openMenu === 'variant' && (
            <div className="absolute left-0 top-full z-50 mt-1 w-72 rounded-lg border border-line bg-white py-1 shadow-lg">
              {renaming ? (
                <div className="px-2.5 py-2">
                  <div className="mb-1 text-[11px] font-medium text-ink-4">方案名称</div>
                  <input
                    autoFocus
                    value={draftName}
                    onChange={(event) => setDraftName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void commitRename();
                      if (event.key === 'Escape') setRenaming(false);
                    }}
                    disabled={busy}
                    className="h-8 w-full rounded-md border border-line px-2 text-[13px] text-ink outline-none focus:border-brand"
                  />
                  {variantError && <div className="mt-1 text-[11px] text-danger">{variantError}</div>}
                  <div className="mt-2 flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRenaming(false)}
                      className="h-7 rounded-md px-2.5 text-[12px] text-ink-3 hover:bg-fill"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={() => void commitRename()}
                      disabled={!draftName.trim() || busy}
                      className="flex h-7 items-center gap-1 rounded-md bg-brand px-2.5 text-[12px] font-medium text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:bg-brand-disabled"
                    >
                      {busy && <Loader2 size={12} className="animate-spin" />}
                      保存
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="px-2.5 py-1.5 text-[11px] font-medium text-ink-4">切换方案</div>
                  {(page?.variants ?? []).map((variant) => (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => {
                        setActiveVariant(variant.id);
                        closeMenu();
                      }}
                      className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[13px] text-ink hover:bg-fill"
                    >
                      <span className="truncate">{variant.name}</span>
                      <span className="flex shrink-0 items-center gap-1">
                        {variant.id === page?.activeVariantId && (
                          <span className="rounded-sm bg-brand-soft px-1 text-[10px] leading-4 text-brand">
                            主方案
                          </span>
                        )}
                        {variant.id === activeVariantId && <Check size={14} className="text-brand" />}
                      </span>
                    </button>
                  ))}
                  <div className="my-1 border-t border-fill" />
                  <button
                    type="button"
                    onClick={() => void handleDuplicate()}
                    disabled={busy || !activeVariant}
                    className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[13px] text-ink hover:bg-fill disabled:text-ink-disabled"
                  >
                    <Copy size={14} className="text-ink-3" /> 复制为新方案
                  </button>
                  <button
                    type="button"
                    onClick={startRename}
                    disabled={busy || !activeVariant}
                    className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[13px] text-ink hover:bg-fill disabled:text-ink-disabled"
                  >
                    <Pencil size={14} className="text-ink-3" /> 重命名方案
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete()}
                    disabled={busy || !activeVariant || (page?.variants.length ?? 0) <= 1}
                    className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[13px] text-ink hover:bg-danger-soft hover:text-danger disabled:text-ink-disabled disabled:hover:bg-transparent"
                  >
                    <Delete size={14} className="text-ink-3" /> 删除方案
                  </button>
                  {variantError && (
                    <div className="px-2.5 pb-1 pt-0.5 text-[11px] text-danger">{variantError}</div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <div className="flex items-center rounded-md border border-line bg-fill-disabled p-0.5">
          {VIEWPORT_OPTIONS.map((width) => (
            <button
              key={width}
              type="button"
              onClick={() => setViewportWidth(width)}
              title={`视口 ${width}px`}
              className={`h-6 min-w-[46px] rounded px-1.5 text-[12px] transition-colors ${
                viewportWidth === width
                  ? 'bg-white text-ink shadow-sm'
                  : 'text-ink-3 hover:text-ink'
              }`}
            >
              {width}
            </button>
          ))}
        </div>
        <ToggleButton
          active={compareMode}
          onClick={toggleCompareMode}
          icon={<Columns2 size={14} />}
          label="并排对比"
          title="开启/关闭多方案并排对比"
        />
        <ToggleButton
          active={showMarks}
          onClick={toggleMarks}
          icon={<Highlighter size={14} />}
          label="改版标注"
          title="显示/隐藏积木改版红虚线标注"
        />
        <ToggleButton
          active={false}
          onClick={() => onEnterPreview?.()}
          disabled={!page || loading || !onEnterPreview}
          icon={<Eye size={14} />}
          label="预览"
          title="进入成品预览模式"
        />
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {saveStatus !== 'idle' && (
          <span className={`mr-0.5 text-[11px] ${saveStatus === 'error' ? 'text-danger' : 'text-ink-4'}`}>
            {SAVE_LABEL[saveStatus]}
          </span>
        )}
        <button
          type="button"
          onClick={undo}
          disabled={!canUndo}
          title="撤销 (Ctrl/Cmd+Z)"
          className="flex h-7 w-7 items-center justify-center rounded-md text-ink-3 hover:bg-fill disabled:cursor-not-allowed disabled:text-line-strong disabled:hover:bg-transparent"
        >
          <Undo2 size={15} />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={!canRedo}
          title="重做 (Ctrl/Cmd+Shift+Z)"
          className="flex h-7 w-7 items-center justify-center rounded-md text-ink-3 hover:bg-fill disabled:cursor-not-allowed disabled:text-line-strong disabled:hover:bg-transparent"
        >
          <Redo2 size={15} />
        </button>
        <div className="mx-0.5 h-4 w-px bg-fill" />
        <button
          type="button"
          onClick={() => onOpenSnapshots('save')}
          title="保存当前页快照"
          className="flex h-7 items-center gap-1 rounded-md border border-line px-2 text-[12px] text-ink hover:border-brand hover:text-brand"
        >
          <Camera size={14} /> 快照
        </button>
        <button
          type="button"
          onClick={() => onOpenSnapshots('history')}
          title="历史快照"
          className="flex h-7 w-7 items-center justify-center rounded-md text-ink-3 hover:bg-fill"
        >
          <ListClock size={15} />
        </button>
        <div className="mx-0.5 h-4 w-px bg-fill" />
        <div
          title={`WebSocket ${WS_LABEL[wsStatus]}`}
          className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[12px] text-ink-3"
        >
          <span
            className={`h-2 w-2 rounded-full ${WS_DOT[wsStatus]} ${
              wsStatus === 'open' ? 'shadow-[0_0_0_3px_rgba(52,199,36,0.16)]' : ''
            }`}
          />
          {WS_LABEL[wsStatus]}
        </div>
      </div>
    </header>
  );
}

export default TopToolbar;
