import { useDraggable } from '@dnd-kit/core';
import {
  AppWindow,
  BarChart3,
  ChartNoAxesCombined,
  ChevronsUpDown,
  ClipboardList,
  Code2,
  FileSpreadsheet,
  FileText,
  Filter,
  Info,
  LayoutGrid,
  LayoutTemplate,
  List,
  MessageSquareText,
  MousePointer2,
  Plus,
  Table2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { ComponentType } from 'react';
import type { BlockType } from '@fk/shared';
import { api } from '../api/client';
import { useEditorStore } from '../store/editorStore';
import { buildBlockLibrary } from './blockBridge';
import type { BlockSpec } from './blockBridge';

const PALETTE_ICONS: Record<BlockType, ComponentType<{ size?: number; className?: string }>> = {
  PageHeader: LayoutTemplate,
  KpiGroup: BarChart3,
  Chart: ChartNoAxesCombined,
  ActionBar: MousePointer2,
  Notice: MessageSquareText,
  StatusTabs: List,
  FilterBar: Filter,
  DataTable: Table2,
  FormSection: ClipboardList,
  GridContainer: LayoutGrid,
  FreeHtmlBlock: Code2,
  'modal-drawer': AppWindow,
  'dropdown-select': ChevronsUpDown,
  'tooltip-field': Info,
  'excel-action': FileSpreadsheet,
};

function PaletteItem({ spec }: { spec: BlockSpec }) {
  const addBlock = useEditorStore((state) => state.addBlock);
  const hasPage = useEditorStore((state) => state.currentPage !== null);
  const Icon = PALETTE_ICONS[spec.type];
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `palette:${spec.type}`,
    data: { source: 'palette', blockType: spec.type, label: spec.label, defaultProps: spec.defaultProps },
    disabled: !hasPage,
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      disabled={!hasPage}
      onClick={() => addBlock(spec.type, undefined, spec.defaultProps)}
      title={spec.description ?? `点击追加「${spec.label}」到页面末尾，或拖拽到画布指定位置`}
      className={`flex w-full touch-none items-center gap-1.5 rounded-md border border-transparent px-1.5 py-1 text-left text-xs text-ink transition-colors hover:border-line hover:bg-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-transparent ${
        isDragging ? 'opacity-40' : ''
      }`}
    >
      <Icon size={13} className="shrink-0 text-brand" />
      <span className="min-w-0 flex-1 truncate">{spec.label}</span>
      <Plus size={11} className="shrink-0 text-line-strong" />
    </button>
  );
}

function PageList() {
  const project = useEditorStore((state) => state.project);
  const currentPageId = useEditorStore((state) => state.currentPage?.id ?? null);
  const loadPage = useEditorStore((state) => state.loadPage);
  const [creating, setCreating] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [creatingBusy, setCreatingBusy] = useState(false);

  const submitCreate = async () => {
    const title = draftTitle.trim();
    if (!title || creatingBusy) return;
    setCreatingBusy(true);
    setError(null);
    const id = `page-${Date.now().toString(36)}`;
    try {
      await api.createPage({ id, title });
      await useEditorStore.getState().loadProject();
      await useEditorStore.getState().loadPage(id);
      setCreating(false);
      setDraftTitle('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreatingBusy(false);
    }
  };

  return (
    <section className="px-2 py-2.5">
      <div className="mb-1.5 flex items-center justify-between px-1">
        <h2 className="text-[11px] font-semibold tracking-wide text-ink-4">页面</h2>
        <span className="text-[10px] text-line-strong">{project?.pages.length ?? 0} 个</span>
      </div>
      <div className="space-y-0.5">
        {project?.pages.map((page) => {
          const active = page.id === currentPageId;
          return (
            <button
              key={page.id}
              type="button"
              onClick={() => {
                if (!active) void loadPage(page.id);
              }}
              className={`flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-xs transition-colors ${
                active
                  ? 'bg-brand-softer font-medium text-brand'
                  : 'text-ink hover:bg-fill-disabled'
              }`}
              title={page.title}
            >
              <FileText size={12} className={active ? 'text-brand' : 'text-ink-4'} />
              <span className="min-w-0 flex-1 truncate">{page.title}</span>
            </button>
          );
        })}
        {!project && <div className="px-1.5 py-1 text-[11px] text-ink-4">项目未加载</div>}
      </div>

      {creating ? (
        <div className="mt-1.5 rounded-md border border-line bg-white p-1.5">
          <input
            autoFocus
            value={draftTitle}
            onChange={(event) => setDraftTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void submitCreate();
              }
              if (event.key === 'Escape') {
                setCreating(false);
                setDraftTitle('');
                setError(null);
              }
            }}
            placeholder="页面标题，回车创建"
            className="w-full rounded border border-line px-1.5 py-1 text-xs outline-none focus:border-brand"
          />
          <div className="mt-1 flex items-center justify-between">
            <span className="text-[10px] text-danger">{error ?? ''}</span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                title="取消"
                onClick={() => {
                  setCreating(false);
                  setDraftTitle('');
                  setError(null);
                }}
                className="flex h-5 w-5 items-center justify-center rounded text-ink-3 hover:bg-fill"
              >
                <X size={11} />
              </button>
              <button
                type="button"
                title="创建页面"
                disabled={!draftTitle.trim() || creatingBusy}
                onClick={() => void submitCreate()}
                className="flex h-5 w-5 items-center justify-center rounded text-brand hover:bg-brand-softer disabled:text-line-strong"
              >
                <Plus size={12} />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="mt-1.5 flex w-full items-center justify-center gap-1 rounded-md border border-dashed border-line-strong px-1.5 py-1 text-[11px] text-ink-3 transition-colors hover:border-brand hover:text-brand"
        >
          <Plus size={11} />
          新建页面
        </button>
      )}
    </section>
  );
}

export function BlockPalette({ className = '' }: { className?: string }) {
  const [query, setQuery] = useState('');
  const keyword = query.trim().toLowerCase();
  const groups = buildBlockLibrary().map(({ category, blocks }) => ({
    category,
    blocks: blocks.filter((block) => [block.label, block.description, block.type, category]
      .some((value) => value.toLowerCase().includes(keyword))),
  })).filter(({ blocks }) => blocks.length > 0);

  return (
    <div className={`flex h-full min-h-0 flex-col overflow-y-auto ${className}`}>
      <PageList />
      <section className="flex-1 border-t border-fill px-2 py-2.5">
        <div className="mb-1.5 flex items-center justify-between px-1">
          <h2 className="text-[11px] font-semibold tracking-wide text-ink-4">积木库</h2>
          <span className="text-[10px] text-line-strong">拖拽 / 点击</span>
        </div>
        <input
          type="search"
          aria-label="搜索积木"
          placeholder="搜索积木"
          className="mb-2 w-full rounded-md border border-line bg-white px-2 py-1.5 text-xs text-ink outline-none focus:border-brand"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {groups.length === 0 && <p className="px-1 py-1 text-xs text-ink-4">没有匹配的积木</p>}
        <div className="space-y-2.5">
          {groups.map((group) => (
            <div key={group.category}>
              <div className="mb-1 px-1 text-[10px] font-medium text-placeholder">{group.category}</div>
              <div className="space-y-0.5">
                {group.blocks.map((spec) => (
                  <PaletteItem key={spec.type} spec={spec} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export default BlockPalette;
