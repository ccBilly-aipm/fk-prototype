import type { ReactNode } from 'react';
import type { BlockNode } from '@fk/shared';
import type { BlockComponentProps } from './types';
import { useBlockSlotApi } from './blockSlots';

const LAYOUT_CLASS: Record<'two-col' | 'three-col' | 'left-wide' | 'right-wide', string> = {
  'two-col': 'grid-cols-1 @min-[680px]:grid-cols-2',
  'three-col': 'grid-cols-1 @min-[680px]:grid-cols-2 @min-[920px]:grid-cols-3',
  'left-wide': 'grid-cols-1 @min-[760px]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]',
  'right-wide': 'grid-cols-1 @min-[760px]:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]',
};

const LAYOUT_SLOTS: Record<'two-col' | 'three-col' | 'left-wide' | 'right-wide', number> = {
  'two-col': 2,
  'three-col': 3,
  'left-wide': 2,
  'right-wide': 2,
};

export interface GridContainerBlockProps extends BlockComponentProps<'GridContainer'> {
  renderBlock?: (block: BlockNode) => ReactNode;
  renderChildren?: (children: BlockNode[]) => ReactNode;
}

export function GridContainerBlock({
  block,
  previewMode,
  renderBlock,
  renderChildren,
}: GridContainerBlockProps) {
  const slotApi = useBlockSlotApi();
  const children = block.children ?? [];
  const layoutClass = LAYOUT_CLASS[block.props.layout] ?? LAYOUT_CLASS['two-col'];
  const gap = Math.max(0, block.props.gap ?? 16);
  const renderChild = renderBlock ?? slotApi?.renderBlock;

  if (children.length === 0) {
    if (previewMode) return null;
    return (
      <div className="@container">
        <section
          className={`grid rounded-md border border-dashed border-line bg-white/50 p-3 ${layoutClass}`}
          style={{ gap }}
        >
          {Array.from({ length: LAYOUT_SLOTS[block.props.layout] ?? 2 }).map((_, index) => (
            <div
              key={index}
              className="flex h-24 items-center justify-center rounded border border-dashed border-line bg-white/60 text-xs text-line-strong"
            >
              拖入积木
            </div>
          ))}
        </section>
      </div>
    );
  }

  return (
    <div className="@container">
      <section className={`grid ${layoutClass}`} style={{ gap, alignItems: 'start' }}>
        {renderChildren
          ? renderChildren(children)
          : children.map((child) => (
              <div key={child.id} className="min-w-0">
                {renderChild ? renderChild(child) : null}
              </div>
            ))}
      </section>
    </div>
  );
}

export default GridContainerBlock;
