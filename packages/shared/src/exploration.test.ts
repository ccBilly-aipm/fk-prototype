import { describe, expect, it } from 'vitest';
import { createBlock } from './defaults';
import {
  buildCherryPickBlocks,
  cherryPickMergeRequestSchema,
  createExplorationBatch,
  ExplorationMergeError,
  explorationBatchSchema,
  mergeCherryPicksIntoPage,
  summarizeExploration,
} from './exploration';
import type { CherryPickMergeRequest, ExplorationBatchSchema } from './exploration';
import type { PageDocument } from './schema';

function sampleBatch(): ExplorationBatchSchema {
  return {
    id: 'exp-kpi-explore',
    title: '首页数据概览区探索',
    prompt: '想加一块数据概览区',
    targetPageId: 'page-a',
    variants: [
      {
        variantId: 'v1',
        label: '方案 A · 紧凑数据流',
        blocks: [createBlock('KpiGroup'), createBlock('DataTable')],
      },
      {
        variantId: 'v2',
        label: '方案 B · 卡片看板',
        blocks: [createBlock('StatusTabs'), createBlock('FilterBar')],
      },
      {
        variantId: 'v3',
        label: '方案 C · 任务驱动',
        blocks: [createBlock('FormSection')],
      },
    ],
    createdAt: '2026-12-02T10:00:00.000Z',
  };
}

function samplePage(): PageDocument {
  const container = createBlock('GridContainer');
  container.id = 'container-1';
  container.children = [createBlock('KpiGroup')];
  const header = createBlock('PageHeader');
  header.id = 'block-header';
  const table = createBlock('DataTable');
  table.id = 'block-table';
  const slot = createBlock('FreeHtmlBlock');
  slot.id = 'slot-marker';
  return {
    id: 'page-a',
    title: '页面 A',
    breadcrumb: [],
    activeVariantId: 'v-a',
    variants: [{ id: 'v-a', name: '方案 A', blocks: [header, container, table, slot] }],
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function mergeRequest(patch: Partial<CherryPickMergeRequest> = {}): CherryPickMergeRequest {
  return {
    batchId: 'exp-kpi-explore',
    targetPageId: 'page-a',
    insertMode: 'append',
    picks: [{ variantId: 'v1', blockId: 'ignored', order: 1 }],
    ...patch,
  };
}

describe('exploration zod contracts', () => {
  it('accepts a batch with multiple variants', () => {
    const parsed = explorationBatchSchema.safeParse(sampleBatch());
    expect(parsed.success).toBe(true);
  });

  it('rejects an empty variant list and broken block trees', () => {
    const batch = sampleBatch();
    expect(explorationBatchSchema.safeParse({ ...batch, variants: [] }).success).toBe(false);
    expect(
      explorationBatchSchema.safeParse({
        ...batch,
        variants: [{ variantId: 'v1', label: '方案', blocks: [{ id: 'x', type: 'Bad', props: {} }] }],
      }).success,
    ).toBe(false);
  });

  it('validates cherry-pick requests', () => {
    expect(
      cherryPickMergeRequestSchema.safeParse(
        mergeRequest({ picks: [{ variantId: 'v1', blockId: 'b1', order: 1 }] }),
      ).success,
    ).toBe(true);
    expect(cherryPickMergeRequestSchema.safeParse(mergeRequest({ picks: [] })).success).toBe(false);
    expect(
      cherryPickMergeRequestSchema.safeParse(mergeRequest({ insertMode: 'sideways' as never })).success,
    ).toBe(false);
    expect(
      cherryPickMergeRequestSchema.safeParse(
        mergeRequest({ picks: [{ variantId: 'v1', blockId: 'b1', order: 1.5 }] }),
      ).success,
    ).toBe(false);
  });
});

describe('createExplorationBatch', () => {
  it('generates id, deep clones variants and keeps block ids', () => {
    const variantBlocks = [createBlock('KpiGroup')];
    const input = {
      title: '  概览探索  ',
      prompt: '想法',
      targetPageId: ' page-a ',
      variants: [{ variantId: 'v1', label: '方案 A', blocks: variantBlocks }],
    };
    const batch = createExplorationBatch(input);

    expect(batch.id).toMatch(/^exp-/);
    expect(batch.title).toBe('概览探索');
    expect(batch.targetPageId).toBe('page-a');
    expect(batch.variants[0]!.blocks[0]!.id).toBe(variantBlocks[0]!.id);

    batch.variants[0]!.label = '被修改';
    expect(input.variants[0]!.label).toBe('方案 A');
  });
});

describe('buildCherryPickBlocks', () => {
  it('orders picks by order and regenerates ids with deep-cloned props', () => {
    const batch = sampleBatch();
    const v1Table = batch.variants[0]!.blocks[1]!;
    const v2Tabs = batch.variants[1]!.blocks[0]!;
    let counter = 0;

    const blocks = buildCherryPickBlocks(
      batch,
      [
        { variantId: 'v2', blockId: v2Tabs.id, order: 2 },
        { variantId: 'v1', blockId: v1Table.id, order: 1 },
      ],
      (prefix) => `${prefix}-pick-${++counter}`,
    );

    expect(blocks.map((block) => block.type)).toEqual(['DataTable', 'StatusTabs']);
    expect(blocks[0]!.id).toBe('DataTable-pick-1');
    expect(blocks[1]!.id).toBe('StatusTabs-pick-2');
    expect(blocks[0]!.id).not.toBe(v1Table.id);

    (blocks[0] as { props: { rows: unknown[] } }).props.rows.push({ id: 'r', cells: {} });
    expect((v1Table as { props: { rows: unknown[] } }).props.rows).toHaveLength(0);
  });

  it('throws on unknown variants, unknown blocks, duplicates and empty picks', () => {
    const batch = sampleBatch();
    const blockId = batch.variants[0]!.blocks[0]!.id;

    expect(() =>
      buildCherryPickBlocks(batch, [{ variantId: 'v9', blockId, order: 1 }]),
    ).toThrowError(ExplorationMergeError);
    expect(() =>
      buildCherryPickBlocks(batch, [{ variantId: 'v1', blockId: 'missing', order: 1 }]),
    ).toThrowError(/不存在模块/);
    expect(() =>
      buildCherryPickBlocks(batch, [
        { variantId: 'v1', blockId, order: 1 },
        { variantId: 'v1', blockId, order: 2 },
      ]),
    ).toThrowError(/重复勾选/);
    expect(() => buildCherryPickBlocks(batch, [])).toThrowError(/至少需要勾选/);
  });
});

describe('mergeCherryPicksIntoPage', () => {
  it('appends picked modules to the active variant without touching the source page', () => {
    const page = samplePage();
    const batch = sampleBatch();
    const v1Kpi = batch.variants[0]!.blocks[0]!;
    const v2Filter = batch.variants[1]!.blocks[1]!;

    const result = mergeCherryPicksIntoPage(
      page,
      batch,
      mergeRequest({
        picks: [
          { variantId: 'v1', blockId: v1Kpi.id, order: 1 },
          { variantId: 'v2', blockId: v2Filter.id, order: 2 },
        ],
      }),
    );

    expect(result).not.toBeNull();
    const blocks = result!.page.variants[0]!.blocks;
    expect(blocks).toHaveLength(6);
    expect(blocks[4]!.type).toBe('KpiGroup');
    expect(blocks[5]!.type).toBe('FilterBar');
    expect(result!.blocks).toHaveLength(2);

    expect(page.variants[0]!.blocks).toHaveLength(4);
    expect(page.updatedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(result!.page.updatedAt).not.toBe(page.updatedAt);
  });

  it('appends into the target container when targetContainerId is provided', () => {
    const page = samplePage();
    const batch = sampleBatch();
    const kpi = batch.variants[0]!.blocks[0]!;

    const result = mergeCherryPicksIntoPage(
      page,
      batch,
      mergeRequest({
        targetContainerId: 'container-1',
        picks: [{ variantId: 'v1', blockId: kpi.id, order: 1 }],
      }),
    );

    const container = result!.page.variants[0]!.blocks[1]!;
    expect(container.id).toBe('container-1');
    expect(container.children).toHaveLength(2);
    expect(container.children![1]!.type).toBe('KpiGroup');
  });

  it('returns null when the target container does not exist', () => {
    const batch = sampleBatch();
    const result = mergeCherryPicksIntoPage(
      samplePage(),
      batch,
      mergeRequest({
        targetContainerId: 'missing-container',
        picks: [{ variantId: 'v1', blockId: batch.variants[0]!.blocks[0]!.id, order: 1 }],
      }),
    );
    expect(result).toBeNull();
  });

  it('replaces the slot marker block in place', () => {
    const page = samplePage();
    const batch = sampleBatch();
    const first = batch.variants[0]!.blocks[0]!;
    const second = batch.variants[0]!.blocks[1]!;

    const result = mergeCherryPicksIntoPage(
      page,
      batch,
      mergeRequest({
        insertMode: 'replace-slot',
        targetContainerId: 'slot-marker',
        picks: [
          { variantId: 'v1', blockId: first.id, order: 1 },
          { variantId: 'v1', blockId: second.id, order: 2 },
        ],
      }),
    );

    const blocks = result!.page.variants[0]!.blocks;
    expect(blocks).toHaveLength(5);
    expect(blocks.map((block) => block.type).slice(-2)).toEqual(['KpiGroup', 'DataTable']);
  });

  it('requires targetContainerId for replace-slot', () => {
    const batch = sampleBatch();
    expect(() =>
      mergeCherryPicksIntoPage(
        samplePage(),
        batch,
        mergeRequest({
          insertMode: 'replace-slot',
          picks: [{ variantId: 'v1', blockId: batch.variants[0]!.blocks[0]!.id, order: 1 }],
        }),
      ),
    ).toThrowError(/targetContainerId/);
  });

  it('replaces the whole page block list in replace-page mode', () => {
    const batch = sampleBatch();
    const result = mergeCherryPicksIntoPage(
      samplePage(),
      batch,
      mergeRequest({
        insertMode: 'replace-page',
        picks: [{ variantId: 'v3', blockId: batch.variants[2]!.blocks[0]!.id, order: 1 }],
      }),
    );
    expect(result!.page.variants[0]!.blocks).toHaveLength(1);
    expect(result!.page.variants[0]!.blocks[0]!.type).toBe('FormSection');
  });

  it('throws when the request batch does not match the batch document', () => {
    expect(() =>
      mergeCherryPicksIntoPage(samplePage(), sampleBatch(), mergeRequest({ batchId: 'other-batch' })),
    ).toThrowError(/不一致/);
  });
});

describe('summarizeExploration', () => {
  it('counts variants and nested blocks', () => {
    const batch = sampleBatch();
    const summary = summarizeExploration(batch);
    expect(summary.variantCount).toBe(3);
    expect(summary.blockCount).toBe(5);
    expect(summary.id).toBe(batch.id);
  });
});
