import { z } from 'zod';
import { activeVariantOf, createId } from './defaults.js';
import { isBlockTree } from './schema.js';
import type { BlockNode, PageDocument, SnapshotMeta } from './schema.js';
import { cloneBlocksWithIds, findBlock, updateBlock, walkBlocks } from './tree.js';

export const CHERRY_PICK_INSERT_MODES = ['append', 'replace-slot', 'replace-page'] as const;

export type CherryPickInsertMode = (typeof CHERRY_PICK_INSERT_MODES)[number];

export interface ExplorationVariant {
  variantId: string;
  label: string;
  summary?: string;
  blocks: BlockNode[];
}

export interface ExplorationBatchSchema {
  id: string;
  title: string;
  prompt: string;
  targetPageId: string;
  targetSlotId?: string;
  variants: ExplorationVariant[];
  createdAt: string;
}

export interface ExplorationListItem extends ExplorationBatchSchema {
  variantCount: number;
  blockCount: number;
}

export interface CreateExplorationRequest {
  id?: string;
  title: string;
  prompt: string;
  targetPageId: string;
  targetSlotId?: string;
  variants: ExplorationVariant[];
}

export interface CherryPickItem {
  variantId: string;
  blockId: string;
  order: number;
}

export interface CherryPickMergeRequest {
  batchId: string;
  targetPageId: string;
  targetContainerId?: string;
  insertMode: CherryPickInsertMode;
  picks: CherryPickItem[];
}

export interface CherryPickMergeResponse {
  batchId: string;
  page: PageDocument;
  snapshot: SnapshotMeta;
  mergedBlockCount: number;
}

export type ExplorationMergeErrorCode =
  | 'batch-mismatch'
  | 'empty-picks'
  | 'duplicate-pick'
  | 'unknown-variant'
  | 'unknown-block'
  | 'invalid-target';

export class ExplorationMergeError extends Error {
  readonly code: ExplorationMergeErrorCode;

  constructor(code: ExplorationMergeErrorCode, message: string) {
    super(message);
    this.name = 'ExplorationMergeError';
    this.code = code;
  }
}

const blockTreeSchema = z.custom<BlockNode>(isBlockTree, '积木节点不合法：需要 id/type/props，children 必须是合法积木数组');

export const explorationVariantSchema = z.looseObject({
  variantId: z.string().min(1),
  label: z.string().min(1),
  summary: z.string().optional(),
  blocks: z.array(blockTreeSchema),
});

export const explorationBatchSchema = z.looseObject({
  id: z.string().min(1),
  title: z.string().min(1),
  prompt: z.string(),
  targetPageId: z.string().min(1),
  targetSlotId: z.string().min(1).optional(),
  variants: z.array(explorationVariantSchema).min(1),
  createdAt: z.string().min(1),
});

export const createExplorationRequestSchema = z.looseObject({
  id: z.string().min(1).optional(),
  title: z.string().trim().min(1),
  prompt: z.string(),
  targetPageId: z.string().min(1),
  targetSlotId: z.string().min(1).optional(),
  variants: z.array(explorationVariantSchema).min(1),
});

export const cherryPickItemSchema = z.looseObject({
  variantId: z.string().min(1),
  blockId: z.string().min(1),
  order: z.number().int(),
});

export const cherryPickMergeRequestSchema = z.looseObject({
  batchId: z.string().min(1),
  targetPageId: z.string().min(1),
  targetContainerId: z.string().min(1).optional(),
  insertMode: z.enum(CHERRY_PICK_INSERT_MODES),
  picks: z.array(cherryPickItemSchema).min(1),
});

function cloneDeep<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createExplorationBatch(input: CreateExplorationRequest): ExplorationBatchSchema {
  const batch: ExplorationBatchSchema = {
    id: input.id?.trim() || createId('exp'),
    title: input.title.trim(),
    prompt: input.prompt,
    targetPageId: input.targetPageId.trim(),
    variants: cloneDeep(input.variants),
    createdAt: new Date().toISOString(),
  };
  if (input.targetSlotId) batch.targetSlotId = input.targetSlotId;
  return batch;
}

export function summarizeExploration(batch: ExplorationBatchSchema): ExplorationListItem {
  let blocks = 0;
  for (const variant of batch.variants) {
    walkBlocks(variant.blocks, () => {
      blocks += 1;
    });
  }
  return { ...batch, variantCount: batch.variants.length, blockCount: blocks };
}

export function buildCherryPickBlocks(
  batch: ExplorationBatchSchema,
  picks: CherryPickItem[],
  makeId: (prefix: string) => string = createId,
): BlockNode[] {
  if (picks.length === 0) {
    throw new ExplorationMergeError('empty-picks', '至少需要勾选 1 个模块');
  }
  const seen = new Set<string>();
  return [...picks]
    .sort((a, b) => a.order - b.order)
    .map((pick) => {
      const key = `${pick.variantId}::${pick.blockId}`;
      if (seen.has(key)) {
        throw new ExplorationMergeError('duplicate-pick', `模块被重复勾选：${key}`);
      }
      seen.add(key);
      const variant = batch.variants.find((item) => item.variantId === pick.variantId);
      if (!variant) {
        throw new ExplorationMergeError('unknown-variant', `探索批次中不存在方案：${pick.variantId}`);
      }
      const block = findBlock(variant.blocks, pick.blockId);
      if (!block) {
        throw new ExplorationMergeError('unknown-block', `方案 ${pick.variantId} 中不存在模块：${pick.blockId}`);
      }
      const cloned = cloneBlocksWithIds([block], makeId)[0];
      if (!cloned) {
        throw new ExplorationMergeError('unknown-block', `模块克隆失败：${pick.blockId}`);
      }
      return cloned;
    });
}

export interface CherryPickMergeResult {
  page: PageDocument;
  blocks: BlockNode[];
}

export function mergeCherryPicksIntoPage(
  page: PageDocument,
  batch: ExplorationBatchSchema,
  request: CherryPickMergeRequest,
  makeId: (prefix: string) => string = createId,
): CherryPickMergeResult | null {
  if (request.batchId !== batch.id) {
    throw new ExplorationMergeError(
      'batch-mismatch',
      `batchId（${request.batchId}）与探索批次（${batch.id}）不一致`,
    );
  }
  const variant = activeVariantOf(page);
  if (!variant) return null;
  const picked = buildCherryPickBlocks(batch, request.picks, makeId);

  let nextBlocks: BlockNode[] | null = null;
  if (request.insertMode === 'replace-page') {
    nextBlocks = picked;
  } else if (request.insertMode === 'append') {
    if (request.targetContainerId) {
      const container = findBlock(variant.blocks, request.targetContainerId);
      if (!container) return null;
      nextBlocks = updateBlock(variant.blocks, request.targetContainerId, (block) => ({
        ...block,
        children: [...(block.children ?? []), ...picked],
      }));
    } else {
      nextBlocks = [...variant.blocks, ...picked];
    }
  } else {
    // replace-slot：targetContainerId 指向待替换的占位模块，按 picks 顺序原位替换
    if (!request.targetContainerId) {
      throw new ExplorationMergeError('invalid-target', 'replace-slot 模式需要指定 targetContainerId');
    }
    nextBlocks = replaceBlockWithBlocks(variant.blocks, request.targetContainerId, picked);
  }
  if (!nextBlocks) return null;

  const appliedBlocks = nextBlocks;
  const variants = page.variants.map((item) =>
    item.id === variant.id ? { ...item, blocks: appliedBlocks } : item,
  );
  return {
    page: { ...page, variants, updatedAt: new Date().toISOString() },
    blocks: picked,
  };
}

function replaceBlockWithBlocks(
  blocks: BlockNode[],
  id: string,
  replacements: BlockNode[],
): BlockNode[] | null {
  let changed = false;
  const next = blocks.flatMap((block) => {
    if (block.id === id) {
      changed = true;
      return replacements;
    }
    if (block.children?.length) {
      const children = replaceBlockWithBlocks(block.children, id, replacements);
      if (children) {
        changed = true;
        return [{ ...block, children }];
      }
    }
    return [block];
  });
  return changed ? next : null;
}
