import { useDroppable } from '@dnd-kit/core';
import type { BlockNode, GridLayout } from '@fk/shared';
import { Fragment, useCallback, useMemo } from 'react';
import { useEditorStore } from '../store/editorStore';
import { usePreviewStore } from '../store/previewStore';
import { usePreviewPage } from '../features/preview/previewContext';
import { BlockSlotContext } from '../blocks/blockSlots';
import type { BlockSlotApi } from '../blocks/blockSlots';
import { BLOCK_SPECS } from './blockBridge';
import { gridSlotId, withoutHiddenBlocks } from './blockUtils';

type GridBlock = Extract<BlockNode, { type: 'GridContainer' }>;

const GRID_LAYOUT_CLASS: Record<GridLayout, string> = {
  'two-col': 'grid-cols-1 @min-[680px]:grid-cols-2',
  'three-col': 'grid-cols-1 @min-[680px]:grid-cols-2 @min-[920px]:grid-cols-3',
  'left-wide': 'grid-cols-1 @min-[760px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]',
  'right-wide': 'grid-cols-1 @min-[760px]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]',
};

const GRID_SLOTS: Record<GridLayout, number> = {
  'two-col': 2,
  'three-col': 3,
  'left-wide': 2,
  'right-wide': 2,
};

function GridSlotDropzone({ containerId, index }: { containerId: string; index: number }) {
  const { setNodeRef, isOver } = useDroppable({
    id: gridSlotId(containerId, index),
    data: { source: 'grid-slot', parentId: containerId, index },
  });
  return (
    <div
      ref={setNodeRef}
      className={`flex min-h-20 items-center justify-center rounded border border-dashed text-[11px] transition-colors ${
        isOver
          ? 'border-brand bg-brand-softer text-brand'
          : 'border-line bg-white/60 text-line-strong'
      }`}
    >
      拖入积木
    </div>
  );
}

function ChildBlock({ child, previewMode }: { child: BlockNode; previewMode: boolean }) {
  const selected = useEditorStore((state) => state.selectedBlockId === child.id) && !previewMode;
  const selectBlock = useEditorStore((state) => state.selectBlock);

  return (
    <div
      data-child-block-id={child.id}
      className={`relative rounded-md ${
        previewMode
          ? ''
          : selected
          ? 'outline outline-2 outline-offset-1 outline-brand'
          : 'outline outline-1 outline-offset-0 outline-transparent hover:outline-line-strong'
      }`}
      onClick={(event) => {
        event.stopPropagation();
        if (!previewMode) selectBlock(child.id);
      }}
    >
      <div className={child.hidden && !previewMode ? 'pointer-events-none opacity-40' : ''}>
        <BlockContent block={child} isSelected={selected} previewMode={previewMode} />
      </div>
      {child.hidden && !previewMode && (
        <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-ink/75 px-1 py-0.5 text-[10px] text-white">
          已隐藏
        </span>
      )}
    </div>
  );
}

function GridContainerView({ block, previewMode }: { block: GridBlock; previewMode: boolean }) {
  const children = block.children ?? [];
  const visibleChildren = previewMode ? withoutHiddenBlocks(children) : children;
  const layoutClass = GRID_LAYOUT_CLASS[block.props.layout] ?? GRID_LAYOUT_CLASS['two-col'];
  const slots = GRID_SLOTS[block.props.layout] ?? 2;
  const gap = Math.max(0, block.props.gap ?? 16);

  if (previewMode && visibleChildren.length === 0) return null;

  const emptySlots = Math.max(0, slots - visibleChildren.length);

  return (
    <div className="@container">
      <section
        className={`grid ${previewMode ? '' : 'rounded-md border border-dashed border-line bg-white/60 p-2'} ${layoutClass}`}
        style={{ gap, alignItems: 'start' }}
      >
        {visibleChildren.map((child) => (
          <div key={child.id} className="min-w-0">
            <ChildBlock child={child} previewMode={previewMode} />
          </div>
        ))}
        {!previewMode &&
          Array.from({ length: Math.max(emptySlots, 1) }).map((_, index) => (
            <div key={`grid-slot-${index}`} className="min-w-0">
              <GridSlotDropzone containerId={block.id} index={visibleChildren.length + index} />
            </div>
          ))}
      </section>
    </div>
  );
}

function FallbackBlock({ block }: { block: BlockNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 rounded-md border border-dashed border-line bg-white px-4 py-8 text-center">
      <span className="text-xs font-medium text-ink-3">{BLOCK_SPECS[block.type].label}</span>
      <span className="text-[11px] text-ink-4">未找到该积木的渲染器</span>
    </div>
  );
}

export function BlockContent({
  block,
  isSelected,
  previewMode,
}: {
  block: BlockNode;
  isSelected: boolean;
  previewMode: boolean;
}) {
  const updateBlockProps = useEditorStore((state) => state.updateBlockProps);
  const preview = usePreviewPage();
  const sessionId = preview?.sessionId;
  const pageId = preview?.pageId;
  const filename = block.type === 'FreeHtmlBlock' ? block.props.filename : undefined;
  const refreshKey = useEditorStore((state) => (filename ? (state.htmlBlockVersion[filename] ?? 0) : 0));
  const selectedChildId = useEditorStore((state) => {
    if (previewMode || !state.selectedBlockId || !block.children?.length) return null;
    return block.children.some((child) => child.id === state.selectedBlockId) ? state.selectedBlockId : null;
  });

  const handleUpdate = useCallback(
    (patch: Record<string, unknown>) => {
      if (sessionId && pageId) usePreviewStore.getState().updateProps(sessionId, pageId, block.id, patch);
      else if (!previewMode) updateBlockProps(block.id, patch);
    },
    [block.id, pageId, previewMode, sessionId, updateBlockProps],
  );

  const renderChild = useCallback(
    (child: BlockNode) => (
      <Fragment key={child.id}>
        <BlockContent block={child} isSelected={child.id === selectedChildId} previewMode={previewMode} />
      </Fragment>
    ),
    [previewMode, selectedChildId],
  );
  const slotApi = useMemo<BlockSlotApi>(() => ({ renderBlock: renderChild }), [renderChild]);

  if (previewMode && block.hidden) return null;

  if (block.type === 'GridContainer') {
    return <GridContainerView block={block} previewMode={previewMode} />;
  }

  const spec = BLOCK_SPECS[block.type];
  const Renderer = spec?.renderer;
  if (!Renderer) return <FallbackBlock block={block} />;

  return (
    <BlockSlotContext.Provider value={slotApi}>
      <Renderer
        block={block}
        isSelected={isSelected}
        onUpdateProps={handleUpdate}
        previewMode={previewMode}
        refreshKey={refreshKey}
        {...(block.children?.length
          ? { renderChildren: (children: BlockNode[]) => <div className="space-y-3">{children.map(renderChild)}</div> }
          : {})}
      />
    </BlockSlotContext.Provider>
  );
}
