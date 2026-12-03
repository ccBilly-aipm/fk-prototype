import type {
  AppShellSchema,
  BlockPropsMap,
  BlockNode,
  BlockType,
  DropdownSelectProps,
  ExcelActionProps,
  ModalDrawerProps,
  PageDocument,
  PageVariant,
  SiteTreeSchema,
  TooltipFieldProps,
  TypedBlockNode,
} from './schema';

export const DEFAULT_BLOCK_PROPS: { [T in BlockType]: BlockPropsMap[T] } = {
  PageHeader: { breadcrumb: [], title: '页面标题', description: '', actions: [] },
  KpiGroup: { columns: 4, items: [] },
  Chart: {
    kind: 'bar', title: '近四周处理量', unit: '件',
    points: [18, 25, 22, 31].map((value, index) => ({ id: `week-${index + 1}`, label: `第 ${index + 1} 周`, value })),
  },
  ActionBar: { actions: [
    { id: 'action-primary', label: '确认', variant: 'primary', binding: { action: 'show-toast', payload: { message: '已确认' } } },
    { id: 'action-cancel', label: '取消', binding: { action: 'show-toast', payload: { message: '已取消' } } },
  ] },
  Notice: { kind: 'info', title: '数据更新提示', description: '数据每日更新，可在明细页查看最新记录。' },
  StatusTabs: { tabs: [], activeTabId: '', actions: [] },
  FilterBar: { items: [], showQuery: true, showReset: true },
  DataTable: {
    columns: [],
    rows: [],
    selectable: false,
    showPagination: true,
    pageSize: 10,
    emptyText: '暂无数据',
  },
  FormSection: { title: '', columns: 2, fields: [] },
  GridContainer: { layout: 'two-col', gap: 16 },
  FreeHtmlBlock: { mode: 'inline', html: '<div style="padding:16px;color:#646a73;">自由 HTML 内容</div>' },
  'modal-drawer': {
    mode: 'modal',
    triggerLabel: '打开弹窗',
    title: '弹窗标题',
    width: 520,
    description: '',
    content: '在这里配置弹窗或抽屉的内容，也可以放入子积木。',
    fields: [],
  },
  'dropdown-select': {
    label: '下拉选择',
    placeholder: '请选择',
    multiple: false,
    searchable: false,
    value: '',
    options: [
      { label: '选项一', value: 'option-1' },
      { label: '选项二', value: 'option-2' },
    ],
  },
  'tooltip-field': {
    label: '字段名称',
    value: '字段值',
    trigger: 'hover',
    popoverTitle: '字段说明',
    popoverContent: '在这里说明字段的口径与计算规则。',
    required: false,
  },
  'excel-action': {
    buttonText: '下载 Excel',
    fileName: '导出数据.xlsx',
    columns: [
      { key: 'name', title: '名称', width: 180 },
      { key: 'amount', title: '金额（元）', width: 140 },
    ],
    sampleRows: [{ name: '示例数据', amount: 0 }],
    templateAssetPath: '',
  },
};

let idCounter = 0;

export function createId(prefix = 'id'): string {
  idCounter = (idCounter + 1) % 1_000_000;
  const time = Date.now().toString(36);
  const seq = idCounter.toString(36).padStart(4, '0');
  const rand = Math.random().toString(36).slice(2, 6);
  return `${prefix}-${time}${seq}${rand}`;
}

export function createBlock<T extends BlockType>(
  type: T,
  props?: Partial<BlockPropsMap[T]>,
): TypedBlockNode<T>;
export function createBlock(type: BlockType, props?: Record<string, unknown>): BlockNode;
export function createBlock(type: BlockType, props?: Record<string, unknown>): BlockNode {
  return {
    id: createId(type),
    type,
    // 深拷贝：默认值里的数组/对象不能在多个积木之间共享引用
    props: JSON.parse(JSON.stringify({ ...DEFAULT_BLOCK_PROPS[type], ...props })),
  } as BlockNode;
}

export function createVariant(name: string, blocks: BlockNode[] = [], id: string = createId('v')): PageVariant {
  return { id, name, blocks };
}

export function createPageDocument(input: {
  id: string;
  title: string;
  breadcrumb?: string[];
  variantName?: string;
  blocks?: BlockNode[];
}): PageDocument {
  const variant = createVariant(input.variantName ?? '方案 A', input.blocks ?? []);
  return {
    id: input.id,
    title: input.title,
    breadcrumb: input.breadcrumb ?? [],
    activeVariantId: variant.id,
    variants: [variant],
    updatedAt: new Date().toISOString(),
  };
}

export function activeVariantOf(doc: PageDocument, variantId?: string | null): PageVariant | undefined {
  const target = variantId ?? doc.activeVariantId;
  return doc.variants.find((variant) => variant.id === target) ?? doc.variants[0];
}

function cloneDefaults<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createDefaultModalDrawerProps(): ModalDrawerProps {
  return cloneDefaults(DEFAULT_BLOCK_PROPS['modal-drawer']);
}

export function createDefaultDropdownSelectProps(): DropdownSelectProps {
  return cloneDefaults(DEFAULT_BLOCK_PROPS['dropdown-select']);
}

export function createDefaultTooltipFieldProps(): TooltipFieldProps {
  return cloneDefaults(DEFAULT_BLOCK_PROPS['tooltip-field']);
}

export function createDefaultExcelActionProps(): ExcelActionProps {
  return cloneDefaults(DEFAULT_BLOCK_PROPS['excel-action']);
}

export function createDefaultAppShell(): AppShellSchema {
  return {
    viewport: { preset: '1440x900', width: 1440, height: 900 },
    header: { visible: true, height: 56, title: '原型工作台', actions: [], allowPageOverride: true },
    sidebar: {
      visible: true,
      width: 240,
      collapsedWidth: 64,
      collapsed: false,
      collapsible: true,
      items: [],
    },
    contentSlot: { mode: 'fill', padding: 24 },
    pageOverrides: {},
  };
}

export function createDefaultSiteTree(): SiteTreeSchema {
  return {
    nodes: [{ id: 'site-app', kind: 'app', label: '原型项目', children: [] }],
    interactions: [],
  };
}
