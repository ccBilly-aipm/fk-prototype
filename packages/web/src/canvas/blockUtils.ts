import type { BlockNode } from '@fk/shared';

const GRID_SLOT_PREFIX = 'grid-slot';

export function gridSlotId(containerId: string, index: number): string {
  return `${GRID_SLOT_PREFIX}:${containerId}:${index}`;
}

export interface GridSlotTarget {
  parentId: string;
  index: number;
}

export function parseGridSlotId(id: string | number): GridSlotTarget | null {
  if (typeof id !== 'string' || !id.startsWith(`${GRID_SLOT_PREFIX}:`)) return null;
  const rest = id.slice(GRID_SLOT_PREFIX.length + 1);
  const split = rest.lastIndexOf(':');
  if (split <= 0) return null;
  const index = Number(rest.slice(split + 1));
  if (!Number.isInteger(index) || index < 0) return null;
  return { parentId: rest.slice(0, split), index };
}

/** 预览模式使用：递归剔除隐藏积木；无隐藏时返回原数组引用。 */
export function withoutHiddenBlocks(blocks: BlockNode[]): BlockNode[] {
  let changed = false;
  const next: BlockNode[] = [];
  for (const block of blocks) {
    if (block.hidden) {
      changed = true;
      continue;
    }
    if (block.children && block.children.length > 0) {
      const children = withoutHiddenBlocks(block.children);
      if (children !== block.children) {
        changed = true;
        next.push({ ...block, children });
        continue;
      }
    }
    next.push(block);
  }
  return changed ? next : blocks;
}
