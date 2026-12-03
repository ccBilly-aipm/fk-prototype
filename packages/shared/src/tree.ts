import type { ActionItem, BlockNode, InteractionPayload } from './schema';

export function walkBlocks(
  blocks: BlockNode[],
  visit: (block: BlockNode, parent: BlockNode | null, index: number) => void,
): void {
  const walk = (list: BlockNode[], parent: BlockNode | null) => {
    list.forEach((block, index) => {
      visit(block, parent, index);
      if (block.children) walk(block.children, block);
    });
  };
  walk(blocks, null);
}

export function findBlock(blocks: BlockNode[], id: string): BlockNode | undefined {
  for (const block of blocks) {
    if (block.id === id) return block;
    const hit = block.children ? findBlock(block.children, id) : undefined;
    if (hit) return hit;
  }
  return undefined;
}

export function updateBlock(
  blocks: BlockNode[],
  id: string,
  update: (block: BlockNode) => BlockNode,
): BlockNode[] | null {
  let changed = false;
  const next = blocks.map((block) => {
    if (block.id === id) {
      const result = update(block);
      if (result === block) return block;
      changed = true;
      return result;
    }
    if (block.children?.length) {
      const children = updateBlock(block.children, id, update);
      if (children) {
        changed = true;
        return { ...block, children };
      }
    }
    return block;
  });
  return changed ? next : null;
}

export function removeBlock(blocks: BlockNode[], id: string): BlockNode[] | null {
  let changed = false;
  const next = blocks.flatMap((block) => {
    if (block.id === id) {
      changed = true;
      return [];
    }
    if (block.children?.length) {
      const children = removeBlock(block.children, id);
      if (children) {
        changed = true;
        return [{ ...block, children }];
      }
    }
    return [block];
  });
  return changed ? next : null;
}

export function insertBlock(blocks: BlockNode[], block: BlockNode, index?: number): BlockNode[] {
  const at = index === undefined ? blocks.length : Math.max(0, Math.min(index, blocks.length));
  return [...blocks.slice(0, at), block, ...blocks.slice(at)];
}

export function cloneBlocksWithIds(blocks: BlockNode[], makeId: (prefix: string) => string): BlockNode[] {
  const copies = JSON.parse(JSON.stringify(blocks)) as BlockNode[];
  const ids = new Map<string, string>();
  walkBlocks(copies, (block) => {
    const oldId = block.id;
    block.id = makeId(block.type);
    ids.set(oldId, block.id);
  });

  const targetKeys = ['modalBlockId', 'drawerBlockId', 'tooltipBlockId', 'excelBlockId'] as const satisfies ReadonlyArray<keyof InteractionPayload>;
  const remapActions = (actions: Array<ActionItem | string> = []) => {
    for (const action of actions) {
      const payload = typeof action === 'string' ? undefined : action.binding?.payload;
      if (!payload) continue;
      for (const key of targetKeys) {
        const target = payload[key];
        if (target && ids.has(target)) payload[key] = ids.get(target);
      }
    }
  };
  walkBlocks(copies, (block) => {
    switch (block.type) {
      case 'PageHeader':
      case 'StatusTabs':
      case 'ActionBar':
        remapActions(block.props.actions);
        break;
      case 'DataTable':
        block.props.columns?.forEach(({ actions }) => remapActions(actions));
        break;
      case 'modal-drawer': {
        const submit = block.props.submit;
        if (submit?.kind === 'write-row' && submit.tableId) {
          submit.tableId = ids.get(submit.tableId) ?? submit.tableId;
        }
        break;
      }
    }
  });
  return copies;
}

export function countBlocks(blocks: BlockNode[]): number {
  let total = 0;
  walkBlocks(blocks, () => {
    total += 1;
  });
  return total;
}
