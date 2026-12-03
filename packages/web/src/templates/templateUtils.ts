import { TEMPLATE_CATEGORIES, walkBlocks } from '@fk/shared';
import type { BlockNode, BlockType, TemplateCategory, TemplateListItem } from '@fk/shared';

export type TemplateCategoryFilter = 'all' | TemplateCategory;

export const TEMPLATE_CATEGORY_LABELS: Record<TemplateCategory, string> = {
  shell: '壳层',
  'module-group': '模块组合',
  'page-skeleton': '整页骨架',
};

export interface TemplateCategoryOption {
  value: TemplateCategoryFilter;
  label: string;
}

export const TEMPLATE_CATEGORY_FILTERS: readonly TemplateCategoryOption[] = [
  { value: 'all', label: '全部' },
  ...TEMPLATE_CATEGORIES.map((value) => ({ value, label: TEMPLATE_CATEGORY_LABELS[value] })),
];

export const BLOCK_TYPE_LABELS: Record<BlockType, string> = {
  PageHeader: '页面标题',
  KpiGroup: '指标卡组',
  Chart: '图表',
  ActionBar: '操作按钮组',
  Notice: '提示与空态',
  StatusTabs: '状态页签',
  FilterBar: '筛选栏',
  DataTable: '数据表格',
  FormSection: '表单区',
  GridContainer: '栅格容器',
  FreeHtmlBlock: '自由 HTML 块',
  'modal-drawer': '弹窗 / 抽屉',
  'dropdown-select': '下拉选择',
  'tooltip-field': '悬浮字段',
  'excel-action': 'Excel 下载',
};

export function blockTypeLabel(type: string): string {
  return BLOCK_TYPE_LABELS[type as BlockType] ?? type;
}

export function templateCategoryLabel(category: TemplateCategory): string {
  return TEMPLATE_CATEGORY_LABELS[category] ?? category;
}

export function blockDisplayName(block: BlockNode): string {
  const base = blockTypeLabel(block.type);
  if (block.type === 'PageHeader') return `${base}「${block.props.title}」`;
  if (block.type === 'FormSection' && block.props.title) return `${base}「${block.props.title}」`;
  return base;
}

export function filterTemplates(
  templates: readonly TemplateListItem[],
  categoryFilter: TemplateCategoryFilter,
  keyword: string,
): TemplateListItem[] {
  const needle = keyword.trim().toLowerCase();
  return templates.filter((template) => {
    if (categoryFilter !== 'all' && template.category !== categoryFilter) return false;
    if (!needle) return true;
    const haystack = [
      template.name,
      template.description ?? '',
      templateCategoryLabel(template.category),
      ...(template.tags ?? []),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(needle);
  });
}

export function collectBlockIds(blocks: readonly BlockNode[]): string[] {
  const ids: string[] = [];
  walkBlocks(blocks as BlockNode[], (block) => {
    ids.push(block.id);
  });
  return ids;
}

// 父节点未被勾选但子节点被勾选时保留父级外壳，避免栅格等布局信息丢失
export function extractSelectedBlocks(
  blocks: readonly BlockNode[],
  selectedBlockIds: Iterable<string>,
): BlockNode[] {
  const selected = new Set(selectedBlockIds);
  const visit = (list: readonly BlockNode[]): BlockNode[] => {
    const result: BlockNode[] = [];
    for (const block of list) {
      if (selected.has(block.id)) {
        result.push(JSON.parse(JSON.stringify(block)) as BlockNode);
        continue;
      }
      if (block.children?.length) {
        const children = visit(block.children);
        if (children.length) result.push({ ...block, children });
      }
    }
    return result;
  };
  return visit(blocks);
}

export function formatTemplateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('zh-CN', { hour12: false });
}

export function slotPositionLabel(insertIndex: number, blockCount: number): string {
  if (insertIndex <= 0) return '最前';
  if (insertIndex >= blockCount) return '末尾';
  return `第 ${insertIndex + 1} 个模块前`;
}
