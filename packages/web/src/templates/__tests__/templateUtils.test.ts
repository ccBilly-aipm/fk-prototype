import type { BlockNode, TemplateListItem } from '@fk/shared';
import { describe, expect, it } from 'vitest';
import {
  blockDisplayName,
  collectBlockIds,
  extractSelectedBlocks,
  filterTemplates,
  slotPositionLabel,
} from '../templateUtils';

const NOW = '2026-12-02T10:00:00.000Z';

function makeBlock(id: string, type: BlockNode['type'] = 'PageHeader', children?: BlockNode[]): BlockNode {
  const base = children ? { children } : {};
  if (type === 'GridContainer') {
    return { id, type, props: { layout: 'two-col' }, ...base };
  }
  return { id, type: 'PageHeader', props: { breadcrumb: [], title: id, actions: [] }, ...base };
}

function makeTemplate(overrides: Partial<TemplateListItem> = {}): TemplateListItem {
  return {
    id: 'tpl-1',
    name: 'CRM 列表底板',
    description: '固定壳层 + 筛选表格',
    category: 'page-skeleton',
    tags: ['CRM', '列表页'],
    blocks: [makeBlock('b1')],
    createdAt: NOW,
    updatedAt: NOW,
    blockCount: 1,
    slotCount: 0,
    ...overrides,
  };
}

describe('filterTemplates', () => {
  const templates = [
    makeTemplate(),
    makeTemplate({
      id: 'tpl-2',
      name: '筛选组合',
      description: '筛选栏 + 表格',
      category: 'module-group',
      tags: ['筛选'],
    }),
    makeTemplate({ id: 'tpl-3', name: '顶栏壳层', description: '仅公共壳层', category: 'shell', tags: [] }),
  ];

  it('按分类过滤', () => {
    expect(filterTemplates(templates, 'module-group', '').map((template) => template.id)).toEqual(['tpl-2']);
  });

  it('按名称、描述与标签关键词过滤（忽略大小写）', () => {
    expect(filterTemplates(templates, 'all', 'crm').map((template) => template.id)).toEqual(['tpl-1']);
    expect(filterTemplates(templates, 'all', '筛选栏').map((template) => template.id)).toEqual(['tpl-2']);
    expect(filterTemplates(templates, 'all', '仅公共').map((template) => template.id)).toEqual(['tpl-3']);
  });

  it('分类与关键词同时生效', () => {
    expect(filterTemplates(templates, 'shell', 'CRM')).toEqual([]);
  });
});

describe('extractSelectedBlocks', () => {
  const blocks = [
    makeBlock('header'),
    makeBlock('grid', 'GridContainer', [makeBlock('child-a'), makeBlock('child-b')]),
    makeBlock('table'),
  ];

  it('按 ID 提取顶层模块并保持顺序', () => {
    expect(extractSelectedBlocks(blocks, ['table', 'header']).map((block) => block.id)).toEqual([
      'header',
      'table',
    ]);
  });

  it('勾选父模块时保留完整子树', () => {
    const picked = extractSelectedBlocks(blocks, ['grid']);
    expect(picked).toHaveLength(1);
    expect(picked[0]!.children?.map((child) => child.id)).toEqual(['child-a', 'child-b']);
  });

  it('只勾选子模块时保留父级布局壳层', () => {
    const picked = extractSelectedBlocks(blocks, ['child-b']);
    expect(picked).toHaveLength(1);
    expect(picked[0]!.id).toBe('grid');
    expect(picked[0]!.children?.map((child) => child.id)).toEqual(['child-b']);
  });

  it('返回的节点是深拷贝，修改不会影响原树', () => {
    const picked = extractSelectedBlocks(blocks, ['grid']);
    picked[0]!.props = { layout: 'three-col' } as never;
    expect(blocks[1]!.props).toEqual({ layout: 'two-col' });
  });
});

describe('collectBlockIds', () => {
  it('深度收集所有模块 ID', () => {
    const blocks = [makeBlock('a'), makeBlock('grid', 'GridContainer', [makeBlock('b'), makeBlock('c')])];
    expect(collectBlockIds(blocks)).toEqual(['a', 'grid', 'b', 'c']);
  });
});

describe('展示辅助', () => {
  it('模块展示名带标题', () => {
    const header: BlockNode = {
      id: 'h1',
      type: 'PageHeader',
      props: { breadcrumb: [], title: '客户列表', actions: [] },
    };
    expect(blockDisplayName(header)).toContain('客户列表');
    expect(blockDisplayName(makeBlock('grid', 'GridContainer'))).toBe('栅格容器');
  });

  it('槽位位置文案', () => {
    expect(slotPositionLabel(0, 3)).toBe('最前');
    expect(slotPositionLabel(1, 3)).toBe('第 2 个模块前');
    expect(slotPositionLabel(3, 3)).toBe('末尾');
  });
});
