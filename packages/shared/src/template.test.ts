import { describe, expect, it } from 'vitest';
import { createBlock } from './defaults';
import type { BlockNode } from './schema';
import {
  applyTemplateRequestSchema,
  createTemplate,
  createTemplateRequestSchema,
  instantiateTemplateBlocks,
  summarizeTemplate,
  templateSchema,
  templateSlotSchema,
} from './template';

function sampleBlocks(): BlockNode[] {
  const grid = createBlock('GridContainer');
  grid.children = [createBlock('KpiGroup'), createBlock('DataTable')];
  return [createBlock('PageHeader'), createBlock('FilterBar'), grid];
}

function sampleShellSnapshot() {
  return {
    header: {
      visible: true,
      height: 56,
      title: '客户经营工作台',
      actions: [{ id: 'hd-export', label: '导出' }],
      allowPageOverride: true,
    },
    sidebar: {
      visible: true,
      width: 240,
      collapsedWidth: 64,
      collapsed: false,
      collapsible: true,
      items: [{ id: 'nav-crm', label: '客户管理', pageId: 'account-claim' }],
    },
    viewport: { preset: '1440x900' as const, width: 1440, height: 900 },
  };
}

describe('template zod contracts', () => {
  it('accepts a template produced by createTemplate', () => {
    const template = createTemplate({
      name: '内部 CRM 列表底板',
      category: 'page-skeleton',
      tags: ['CRM'],
      shellSnapshot: sampleShellSnapshot(),
      blocks: sampleBlocks(),
      slots: [{ id: 'slot-kpi', label: 'KPI 区', insertIndex: 1 }],
    });
    const parsed = templateSchema.safeParse(template);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.category).toBe('page-skeleton');
      expect(parsed.data.blocks).toHaveLength(3);
      expect(parsed.data.slots?.[0]?.insertIndex).toBe(1);
    }
  });

  it('rejects unknown categories, malformed blocks and broken children', () => {
    const template = createTemplate({ name: 'T', category: 'module-group', blocks: sampleBlocks() });
    expect(templateSchema.safeParse({ ...template, category: 'misc' }).success).toBe(false);
    expect(templateSchema.safeParse({ ...template, blocks: [{ id: 'x', type: 'Nope', props: {} }] }).success).toBe(
      false,
    );
    expect(
      templateSchema.safeParse({
        ...template,
        blocks: [{ id: 'x', type: 'DataTable', props: {}, children: [{ id: 'y', type: 'Bad', props: {} }] }],
      }).success,
    ).toBe(false);
  });

  it('validates slots and apply requests', () => {
    expect(templateSlotSchema.safeParse({ id: 's1', label: '留白', insertIndex: 0 }).success).toBe(true);
    expect(templateSlotSchema.safeParse({ id: 's1', label: '留白', insertIndex: -1 }).success).toBe(false);
    expect(templateSlotSchema.safeParse({ id: '', label: '留白', insertIndex: 0 }).success).toBe(false);

    expect(applyTemplateRequestSchema.safeParse({ pageId: 'p1', mode: 'append' }).success).toBe(true);
    expect(
      applyTemplateRequestSchema.safeParse({ pageId: 'p1', mode: 'replace', targetVariantId: 'v1', insertIndex: 2 })
        .success,
    ).toBe(true);
    expect(applyTemplateRequestSchema.safeParse({ pageId: 'p1', mode: 'merge' }).success).toBe(false);
    expect(applyTemplateRequestSchema.safeParse({ pageId: '', mode: 'append' }).success).toBe(false);
    expect(
      createTemplateRequestSchema.safeParse({ name: '  ', category: 'shell', blocks: [] }).success,
    ).toBe(false);
  });

  it('rejects a shell snapshot whose nav item misses pageId', () => {
    const template = createTemplate({ name: 'T', category: 'shell', blocks: [] });
    const bad = {
      ...template,
      shellSnapshot: {
        sidebar: {
          visible: true,
          width: 240,
          collapsedWidth: 64,
          collapsed: false,
          collapsible: true,
          items: [{ id: 'nav-x', label: '坏菜单' }],
        },
      },
    };
    expect(templateSchema.safeParse(bad).success).toBe(false);
  });
});

describe('createTemplate', () => {
  it('generates id and timestamps, trims the name and detaches blocks', () => {
    const blocks = sampleBlocks();
    const template = createTemplate({ name: '  列表底板  ', category: 'module-group', tags: ['列表'], blocks });

    expect(template.id).toMatch(/^tpl-/);
    expect(template.name).toBe('列表底板');
    expect(template.tags).toEqual(['列表']);
    expect(template.createdAt).toBe(template.updatedAt);

    expect(template.blocks[0]!.id).not.toBe(blocks[0]!.id);
    expect(template.blocks[2]!.children).toHaveLength(2);
    expect(template.blocks[2]!.id).not.toBe(blocks[2]!.id);

    (template.blocks[0] as { props: { title: string } }).props.title = '被修改';
    expect((blocks[0] as { props: { title: string } }).props.title).toBe('页面标题');
  });

  it('deep copies the shell snapshot and slots', () => {
    const shellSnapshot = sampleShellSnapshot();
    const slots = [{ id: 'slot-1', label: '留白', insertIndex: 1 }];
    const template = createTemplate({
      name: '骨架',
      category: 'page-skeleton',
      blocks: [],
      shellSnapshot,
      slots,
    });

    template.shellSnapshot!.header!.title = '变了';
    template.slots![0]!.label = '变了';
    expect(shellSnapshot.header.title).toBe('客户经营工作台');
    expect(slots[0]!.label).toBe('留白');
  });

  it('keeps a client-provided id', () => {
    const template = createTemplate({ id: 'tpl-crm-list', name: '底板', category: 'shell', blocks: [] });
    expect(template.id).toBe('tpl-crm-list');
  });
});

describe('instantiateTemplateBlocks', () => {
  it('regenerates ids across nested blocks and deep clones props', () => {
    const blocks = sampleBlocks();
    let counter = 0;
    const cloned = instantiateTemplateBlocks(blocks, (prefix) => `${prefix}-new-${++counter}`);

    expect(cloned).toHaveLength(blocks.length);
    expect(cloned[0]!.id).toBe('PageHeader-new-1');
    expect(cloned[2]!.children?.map((child) => child.id)).toEqual([
      'KpiGroup-new-4',
      'DataTable-new-5',
    ]);
    expect(cloned[2]!.children![0]!.id).not.toBe(blocks[2]!.children![0]!.id);

    const sourceKpi = blocks[2]!.children![0] as { props: { items: unknown[] } };
    const clonedKpi = cloned[2]!.children![0] as { props: { items: unknown[] } };
    clonedKpi.props.items.push({ id: 'x', label: '新增', value: '1' });
    expect(sourceKpi.props.items).toHaveLength(0);
  });
});

describe('summarizeTemplate', () => {
  it('counts nested blocks and slots', () => {
    const template = createTemplate({
      name: '底板',
      category: 'page-skeleton',
      blocks: sampleBlocks(),
      slots: [
        { id: 's1', label: '留白 1', insertIndex: 0 },
        { id: 's2', label: '留白 2', insertIndex: 2 },
      ],
    });
    const summary = summarizeTemplate(template);
    expect(summary.blockCount).toBe(5);
    expect(summary.slotCount).toBe(2);
    expect(summary.id).toBe(template.id);
  });
});
