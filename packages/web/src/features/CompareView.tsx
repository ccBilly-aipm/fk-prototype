import { useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import type { BlockNode, PageVariant } from '@fk/shared';
import { Check, Columns2, Copy, Delete, Loader2, PenLine } from 'lucide-react';
import { BLOCK_REGISTRY } from '../blocks/registry';
import { GridContainerBlock } from '../blocks/GridContainerBlock';
import { useEditorStore } from '../store/editorStore';
import { useUiStore } from '../store/uiStore';
import { RevisionMark } from './RevisionMark';
import { deleteVariant, duplicateVariant } from './variantOps';

interface CompareRendererProps {
  block: BlockNode;
  isSelected: boolean;
  onUpdateProps: (patch: Record<string, unknown>) => void;
  previewMode: boolean;
  refreshKey?: number;
  renderChildren?: (children: BlockNode[]) => ReactNode;
}

const noop = () => undefined;

function CompareBlock({ block }: { block: BlockNode }) {
  const showMarks = useUiStore((state) => state.showMarks);
  const previewMode = useUiStore((state) => state.previewMode);
  const refreshKey = useEditorStore((state) =>
    block.type === 'FreeHtmlBlock' ? (state.htmlBlockVersion[block.props.filename ?? ''] ?? 0) : 0,
  );
  const Renderer = BLOCK_REGISTRY[block.type].renderer as ComponentType<CompareRendererProps>;
  const marksVisible = showMarks && !previewMode;

  const renderChildren = (children: BlockNode[]): ReactNode =>
    children
      .filter((child) => !child.hidden)
      .map((child) => (
        <div key={child.id} className="min-w-0">
          <RevisionMark marked={child.marked} show={marksVisible}>
            <CompareBlock block={child} />
          </RevisionMark>
        </div>
      ));

  if (block.type === 'GridContainer') {
    const visibleChildren = (block.children ?? []).filter((child) => !child.hidden);
    return (
      <GridContainerBlock
        block={{ ...block, children: visibleChildren }}
        isSelected={false}
        onUpdateProps={noop}
        previewMode
        renderChildren={() => renderChildren(block.children ?? [])}
      />
    );
  }

  return (
    <Renderer
      block={block}
      isSelected={false}
      onUpdateProps={noop}
      previewMode
      refreshKey={refreshKey}
      renderChildren={renderChildren}
    />
  );
}

function VariantColumn({
  variant,
  isPrimary,
  isEditing,
  busy,
  readOnly,
  canDelete,
  onSetPrimary,
  onDuplicate,
  onDelete,
  onEdit,
}: {
  variant: PageVariant;
  isPrimary: boolean;
  isEditing: boolean;
  busy: boolean;
  readOnly: boolean;
  canDelete: boolean;
  onSetPrimary: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onEdit: () => void;
}) {
  const showMarks = useUiStore((state) => state.showMarks);
  const visibleBlocks = variant.blocks.filter((block) => !block.hidden);

  return (
    <section className="flex min-h-0 min-w-[600px] flex-1 flex-col rounded-lg border border-line bg-white shadow-[0_1px_3px_rgba(31,35,41,0.05)]">
      {readOnly ? (
        <header className="flex shrink-0 items-center gap-1.5 border-b border-fill px-3 py-1.5">
          <span className="truncate text-[12px] font-medium text-ink-3">{variant.name}</span>
          {isPrimary && (
            <span className="shrink-0 rounded-sm bg-brand-soft px-1 text-[10px] leading-4 text-brand">
              主方案
            </span>
          )}
        </header>
      ) : (
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-fill px-3 py-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[13px] font-semibold text-ink">{variant.name}</span>
          {isPrimary && (
            <span className="shrink-0 rounded-sm bg-brand-soft px-1 text-[10px] font-medium leading-4 text-brand">
              主方案
            </span>
          )}
          {isEditing && (
            <span className="shrink-0 rounded-sm bg-success-soft px-1 text-[10px] font-medium leading-4 text-success">
              编辑中
            </span>
          )}
          <span className="shrink-0 text-[11px] text-ink-4">{visibleBlocks.length} 个积木</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onSetPrimary}
            disabled={isPrimary || busy}
            title={`将「${variant.name}」设为主方案`}
            className="flex h-6 items-center gap-1 rounded px-1.5 text-[11px] text-ink-3 hover:bg-fill hover:text-brand disabled:cursor-not-allowed disabled:text-line-strong disabled:hover:bg-transparent"
          >
            <Check size={12} /> 设为主方案
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            disabled={busy}
            title={`复制「${variant.name}」`}
            className="flex h-6 items-center gap-1 rounded px-1.5 text-[11px] text-ink-3 hover:bg-fill hover:text-brand disabled:cursor-not-allowed disabled:text-line-strong"
          >
            <Copy size={12} /> 复制
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={busy || !canDelete}
            title={canDelete ? `删除「${variant.name}」` : '至少保留一个方案'}
            className="flex h-6 items-center gap-1 rounded px-1.5 text-[11px] text-ink-3 hover:bg-danger-soft hover:text-danger disabled:cursor-not-allowed disabled:text-line-strong disabled:hover:bg-transparent disabled:hover:text-line-strong"
          >
            <Delete size={12} /> 删除
          </button>
          <button
            type="button"
            onClick={onEdit}
            disabled={busy}
            title={`独立编辑「${variant.name}」`}
            className="flex h-6 items-center gap-1 rounded px-1.5 text-[11px] text-brand hover:bg-brand-softer disabled:cursor-not-allowed disabled:text-line-strong"
          >
            <PenLine size={12} /> 独立编辑
          </button>
          {busy && <Loader2 size={12} className="animate-spin text-ink-4" />}
        </div>
      </header>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto bg-fill-faint px-3 py-3">
        <div className="rounded-md border border-fill bg-white px-4 py-4">
          {visibleBlocks.length === 0 ? (
            <div className="flex min-h-40 items-center justify-center rounded-md border border-dashed border-line text-[12px] text-ink-4">
              该方案还没有积木
            </div>
          ) : (
            <div className="space-y-2">
              {visibleBlocks.map((block) => (
                <RevisionMark key={block.id} marked={block.marked} show={showMarks && !readOnly}>
                  <CompareBlock block={block} />
                </RevisionMark>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function CompareView() {
  const page = useEditorStore((state) => state.currentPage);
  const activeVariantId = useEditorStore((state) => state.activeVariantId);
  const setPrimaryVariant = useEditorStore((state) => state.setPrimaryVariant);
  const setActiveVariant = useEditorStore((state) => state.setActiveVariant);
  const setCompareMode = useUiStore((state) => state.setCompareMode);
  const previewMode = useUiStore((state) => state.previewMode);
  const [busyVariantId, setBusyVariantId] = useState<string | null>(null);

  if (!page) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center bg-fill text-[12px] text-ink-4">
        页面未加载
      </div>
    );
  }

  const run = async (variantId: string, task: () => Promise<unknown>) => {
    setBusyVariantId(variantId);
    try {
      await task();
    } finally {
      setBusyVariantId(null);
    }
  };

  const handleDelete = (variant: PageVariant) => {
    if (page.variants.length <= 1) return;
    const confirmed = window.confirm(`确定删除「${variant.name}」？该方案下的积木会一并移除。`);
    if (!confirmed) return;
    void run(variant.id, () => deleteVariant(variant.id));
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-fill">
      {!previewMode && (
        <div className="flex h-8 shrink-0 items-center gap-1.5 border-b border-line bg-white px-4 text-[12px] text-ink-3">
          <Columns2 size={13} className="text-brand" />
          <span className="font-medium text-ink">多方案对比</span>
          <span className="text-line-strong">·</span>
          <span className="truncate">{page.title}</span>
          <span className="text-line-strong">·</span>
          <span>共 {page.variants.length} 个方案，可独立滚动查看</span>
        </div>
      )}
      <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto p-4">
        {page.variants.map((variant) => (
          <VariantColumn
            key={variant.id}
            variant={variant}
            isPrimary={variant.id === page.activeVariantId}
            isEditing={variant.id === activeVariantId}
            busy={busyVariantId === variant.id}
            readOnly={previewMode}
            canDelete={page.variants.length > 1}
            onSetPrimary={() => setPrimaryVariant(variant.id)}
            onDuplicate={() => void run(variant.id, () => duplicateVariant(variant.id))}
            onDelete={() => handleDelete(variant)}
            onEdit={() => {
              setActiveVariant(variant.id);
              setCompareMode(false);
            }}
          />
        ))}
      </div>
    </div>
  );
}

export default CompareView;
