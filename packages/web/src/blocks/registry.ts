import type { ComponentType } from 'react';
import {
  ChartNoAxesCombined,
  CodeXml,
  Funnel,
  LayoutDashboard,
  LayoutGrid,
  ListFilter,
  MessageSquareText,
  MousePointer2,
  PanelTop,
  Table2,
  TextCursorInput,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { BLOCK_TYPES, DEFAULT_BLOCK_PROPS } from '@fk/shared';
import type { BlockPropsMap, BlockType } from '@fk/shared';
import type { BlockComponentProps } from './types';
import { PageHeaderBlock } from './PageHeaderBlock';
import { KpiGroupBlock } from './KpiGroupBlock';
import { StatusTabsBlock } from './StatusTabsBlock';
import { FilterBarBlock } from './FilterBarBlock';
import { DataTableBlock } from './DataTableBlock';
import { FormSectionBlock } from './FormSectionBlock';
import { GridContainerRenderer } from './GridContainerRenderer';
import { FreeHtmlBlock } from './FreeHtmlBlock';
import { ENHANCED_BLOCK_DEFINITIONS } from './enhanced';
import { ActionBarBlock, ChartBlock, NoticeBlock } from './BasicBlocks';

export const BLOCK_CATEGORIES = ['页面结构', '数据展示', '数据筛选', '表单', '布局', '自由内容'] as const;
export type BlockCategory = (typeof BLOCK_CATEGORIES)[number];

export const BLOCK_ICON_NAMES = [
  'PanelTop',
  'LayoutDashboard',
  'ListFilter',
  'Funnel',
  'Table2',
  'TextCursorInput',
  'LayoutGrid',
  'CodeXml',
  'ChartNoAxesCombined',
  'MousePointer2',
  'MessageSquareText',
] as const;
export type BlockIconName = (typeof BLOCK_ICON_NAMES)[number];

export const BLOCK_ICONS: Record<BlockIconName, LucideIcon> = {
  PanelTop,
  LayoutDashboard,
  ListFilter,
  Funnel,
  Table2,
  TextCursorInput,
  LayoutGrid,
  CodeXml,
  ChartNoAxesCombined,
  MousePointer2,
  MessageSquareText,
};

export interface BlockMeta<T extends BlockType> {
  type: T;
  label: string;
  category: BlockCategory;
  iconName: BlockIconName;
  description: string;
  defaultProps: BlockPropsMap[T];
  renderer: ComponentType<BlockComponentProps<T>>;
}

export const BLOCK_REGISTRY = {
  Chart: {
    type: 'Chart', label: '图表', category: '数据展示', iconName: 'ChartNoAxesCombined',
    description: '柱状图对比分类，折线图观察趋势', defaultProps: DEFAULT_BLOCK_PROPS.Chart, renderer: ChartBlock,
  },
  ActionBar: {
    type: 'ActionBar', label: '操作按钮组', category: '页面结构', iconName: 'MousePointer2',
    description: '主按钮、普通按钮与危险按钮，支持配置点击动作',
    defaultProps: DEFAULT_BLOCK_PROPS.ActionBar, renderer: ActionBarBlock,
  },
  Notice: {
    type: 'Notice', label: '提示与空态', category: '页面结构', iconName: 'MessageSquareText',
    description: '信息、成功、警告、错误与无数据占位', defaultProps: DEFAULT_BLOCK_PROPS.Notice, renderer: NoticeBlock,
  },
  PageHeader: {
    type: 'PageHeader',
    label: '页面标题',
    category: '页面结构',
    iconName: 'PanelTop',
    description: '面包屑、页面标题与右侧操作按钮组',
    defaultProps: {
      breadcrumb: ['书车调度', '车辆与线路'],
      title: '车辆与线路',
      description:
        '查看车辆班次、站点覆盖与班次状态。',
      actions: [
        { id: 'act-create', label: '新增车辆', variant: 'primary' },
        { id: 'act-import', label: '批量导入班次' },
        { id: 'act-export', label: '导出班次明细' },
      ],
    },
    renderer: PageHeaderBlock,
  },
  KpiGroup: {
    type: 'KpiGroup',
    label: '指标卡组',
    category: '数据展示',
    iconName: 'LayoutDashboard',
    description: '2~6 列业务指标卡，支持增减卡片与语义色',
    defaultProps: {
      columns: 4,
      items: [
        { id: 'kpi-total', label: '当日服务车次', value: '186', unit: '个', delta: '较上月 +12', deltaTone: 'success' },
        {
          id: 'kpi-pending',
          label: '待确认班次',
          value: '7',
          unit: '个',
          delta: '需在 12 月 3 日前处理',
          deltaTone: 'warning',
          tone: 'warning',
        },
        {
          id: 'kpi-amount',
          label: '可用图书库存',
          value: '1,284',
          unit: '册',
          delta: '环比 +6.8%',
          deltaTone: 'warning',
        },
        {
          id: 'kpi-coverage',
          label: '班次确认率',
          value: '93.5',
          unit: '%',
          delta: '较上月 +1.2pp',
          deltaTone: 'success',
          tone: 'success',
        },
      ],
    },
    renderer: KpiGroupBlock,
  },
  StatusTabs: {
    type: 'StatusTabs',
    label: '状态页签',
    category: '页面结构',
    iconName: 'ListFilter',
    description: '带数量角标的状态页签栏与右侧操作按钮',
    defaultProps: {
      tabs: [
        { id: 'tab-all', label: '全部', count: 186 },
        { id: 'tab-confirmed', label: '已确认班次', count: 164 },
        { id: 'tab-pending', label: '待确认班次', count: 7 },
        { id: 'tab-missing', label: '缺少车辆', count: 15 },
      ],
      activeTabId: 'tab-all',
      actions: [{ id: 'act-sync', label: '同步当周班次' }],
    },
    renderer: StatusTabsBlock,
  },
  FilterBar: {
    type: 'FilterBar',
    label: '筛选栏',
    category: '数据筛选',
    iconName: 'Funnel',
    description: '输入框、下拉框、日期与查询/重置按钮',
    defaultProps: {
      showQuery: true,
      showReset: true,
      items: [
        {
          id: 'f-keyword',
          label: '关键字',
          controlType: 'input',
          placeholder: '班次名称 / 编号 / 调度组',
        },
        {
          id: 'f-org',
          label: '服务片区',
          controlType: 'select',
          placeholder: '请选择',
          options: [
            { label: '河岸片区', value: 'river' },
            { label: '西湾片区', value: 'bay' },
            { label: '松丘片区', value: 'hill' },
            { label: '北坡片区', value: 'ac' },
            { label: '总馆', value: 'hq' },
          ],
        },
        {
          id: 'f-source',
          label: '服务类型',
          controlType: 'select',
          placeholder: '请选择',
          options: [
            { label: '馆配车辆', value: 'bookvan' },
            { label: '物资补给', value: 'supplies' },
            { label: '分站支援', value: 'station-support' },
            { label: '巡回服务', value: 'mobile-service' },
            { label: '临时调度', value: 'on-demand' },
            { label: '预约配送', value: 'reservation' },
          ],
        },
        { id: 'f-period', label: '排班月份', controlType: 'date', value: '2026-11' },
      ],
    },
    renderer: FilterBarBlock,
  },
  DataTable: {
    type: 'DataTable',
    label: '数据表格',
    category: '数据展示',
    iconName: 'Table2',
    description: '列增删移、行增删、单元格双击改字与状态标签',
    defaultProps: {
      selectable: true,
      showPagination: true,
      total: 186,
      pageSize: 10,
      emptyText: '当前筛选条件下没有班次',
      columns: [
        { id: 'col-name', key: 'name', title: '班次名称', type: 'text', width: 200 },
        { id: 'col-source', key: 'source', title: '服务类型', type: 'text', width: 96 },
        { id: 'col-org', key: 'org', title: '服务片区', type: 'text', width: 140 },
        { id: 'col-cc', key: 'costCenter', title: '站点编号', type: 'text', width: 130 },
        { id: 'col-owner', key: 'owner', title: '调度组', type: 'text', width: 80 },
        {
          id: 'col-amount',
          key: 'amount',
          title: '预约装载（册）',
          type: 'number',
          width: 130,
          align: 'right',
        },
        { id: 'col-method', key: 'method', title: '排班方式', type: 'text', width: 120 },
        {
          id: 'col-status',
          key: 'status',
          title: '确认状态',
          type: 'status',
          width: 96,
          align: 'center',
          statusMap: [
            { value: 'confirmed', label: '已确认', tone: 'success' },
            { value: 'pending', label: '待确认', tone: 'warning' },
            { value: 'missing', label: '缺少车辆', tone: 'danger' },
          ],
        },
        {
          id: 'col-ops',
          key: 'ops',
          title: '操作',
          type: 'action',
          width: 180,
          actions: ['编辑班次', '调度规则', '明细'],
        },
      ],
      rows: [
        {
          id: 'row-1',
          cells: {
            name: '河岸分站服务车',
            source: '馆配车辆',
            org: '河岸片区',
            costCenter: 'ST-RIVER-01',
            owner: '调度甲组',
            amount: 420,
            method: '按片区排班',
            status: 'confirmed',
            ops: '',
          },
        },
        {
          id: 'row-2',
          cells: {
            name: '总馆物资补给车',
            source: '物资补给',
            org: '总馆',
            costCenter: 'ST-CENTER-01',
            owner: '支援乙组',
            amount: 305,
            method: '按站点单排班',
            status: 'confirmed',
            ops: '',
          },
        },
        {
          id: 'row-3',
          cells: {
            name: '松丘分站服务车',
            source: '分站支援',
            org: '松丘片区',
            costCenter: 'ST-HILL-01',
            owner: '服务丙组',
            amount: 380,
            method: '按预约人数',
            status: 'confirmed',
            ops: '',
          },
        },
        {
          id: 'row-4',
          cells: {
            name: '西湾巡回车辆',
            source: '巡回服务',
            org: '西湾片区',
            costCenter: 'ST-BAY-01',
            owner: '服务丁组',
            amount: 270,
            method: '按到站顺序',
            status: 'confirmed',
            ops: '',
          },
        },
        {
          id: 'row-5',
          cells: {
            name: '北坡分站服务车',
            source: '临时调度',
            org: '北坡片区',
            costCenter: 'ST-NORTH-01',
            owner: '调度戊组',
            amount: 185,
            method: '按服务类型',
            status: 'pending',
            ops: '',
          },
        },
        {
          id: 'row-6',
          cells: {
            name: '白桥分站补给车',
            source: '预约配送',
            org: '河岸片区',
            costCenter: 'ST-RIVER-02',
            owner: '调度甲组',
            amount: 240,
            method: '按预约人数',
            status: 'confirmed',
            ops: '',
          },
        },
        {
          id: 'row-7',
          cells: {
            name: '潮汐站服务车',
            source: '物资补给',
            org: '总馆',
            costCenter: 'ST-CENTER-01',
            owner: '巡回己组',
            amount: 190,
            method: '按站点单排班',
            status: 'missing',
            ops: '',
          },
        },
      ],
    },
    renderer: DataTableBlock,
  },
  FormSection: {
    type: 'FormSection',
    label: '表单区',
    category: '表单',
    iconName: 'TextCursorInput',
    description: '1/2/3 列网格表单，字段可增删与切换控件',
    defaultProps: {
      title: '调度变更申请',
      columns: 2,
      fields: [
        {
          id: 'fld-account',
          label: '班次',
          controlType: 'select',
          required: true,
          placeholder: '请选择班次',
          value: 'car-river-01',
          options: [
            { label: '河岸分站服务车', value: 'car-river-01' },
            { label: '总馆物资补给车', value: 'car-center-01' },
            { label: '松丘分站服务车', value: 'car-hill-01' },
          ],
        },
        {
          id: 'fld-from',
          label: '当前服务片区',
          controlType: 'input',
          value: '河岸片区',
          placeholder: '自动带出',
        },
        {
          id: 'fld-to',
          label: '变更后服务片区',
          controlType: 'select',
          required: true,
          placeholder: '请选择',
          value: 'ac',
          options: [
            { label: '河岸片区', value: 'river' },
            { label: '西湾片区', value: 'bay' },
            { label: '松丘片区', value: 'hill' },
            { label: '北坡片区', value: 'ac' },
            { label: '总馆', value: 'hq' },
          ],
        },
        {
          id: 'fld-cc',
          label: '目标站点编号',
          controlType: 'input',
          required: true,
          placeholder: '如 ST-NORTH-01',
          value: 'ST-NORTH-01',
        },
        {
          id: 'fld-date',
          label: '变更生效日期',
          controlType: 'date',
          required: true,
          value: '2027-01-01',
        },
        {
          id: 'fld-owner',
          label: '变更后调度组',
          controlType: 'input',
          required: true,
          placeholder: '请输入组名',
          value: '调度戊组',
        },
        {
          id: 'fld-reason',
          label: '变更原因',
          controlType: 'textarea',
          required: true,
          span: 2,
          placeholder: '请说明业务背景',
          value: '周末临时站点容量不足，新班次改由北坡片区支援。',
        },
      ],
    },
    renderer: FormSectionBlock,
  },
  GridContainer: {
    type: 'GridContainer',
    label: '栅格容器',
    category: '布局',
    iconName: 'LayoutGrid',
    description: '2 列 / 3 列 / 左宽右窄分栏布局，可放入任意子积木',
    defaultProps: {
      layout: 'left-wide',
      gap: 16,
    },
    renderer: GridContainerRenderer,
  },
  FreeHtmlBlock: {
    type: 'FreeHtmlBlock',
    label: '自由 HTML 块',
    category: '自由内容',
    iconName: 'CodeXml',
    description: '内联 HTML 或绑定本地 html-blocks 文件，样式隔离',
    defaultProps: {
      mode: 'inline',
      html: `<div style="display:flex;align-items:flex-start;gap:12px;padding:14px 16px;border:1px solid var(--color-brand-line);border-radius:8px;background:var(--color-brand-softer);color:var(--color-ink);font-size:13px;line-height:1.7;">
  <span style="flex:none;width:20px;height:20px;border-radius:50%;background:var(--color-brand);color:#fff;font-size:12px;font-weight:600;display:flex;align-items:center;justify-content:center;">i</span>
  <div style="flex:1;min-width:0;">
    <div style="font-weight:600;">周末班次调整</div>
    <div style="color:var(--color-ink-3);font-size:13px;">请在出发前确认临时站点开放时间，并更新受影响的班次。</div>
  </div>
  <span style="flex:none;color:var(--color-brand);font-size:13px;font-weight:500;">去处理</span>
</div>`,
    },
    renderer: FreeHtmlBlock,
  },
  ...ENHANCED_BLOCK_DEFINITIONS,
} satisfies { [T in BlockType]: BlockMeta<T> };

export type AnyBlockMeta = { [T in BlockType]: BlockMeta<T> }[BlockType];

export const BLOCK_LIST: readonly AnyBlockMeta[] = BLOCK_TYPES.map((type) => BLOCK_REGISTRY[type]);

export function getBlockMeta<T extends BlockType>(type: T): BlockMeta<T> {
  return BLOCK_REGISTRY[type] as unknown as BlockMeta<T>;
}

export function getDefaultBlockProps<T extends BlockType>(type: T): BlockPropsMap[T] {
  return JSON.parse(JSON.stringify(BLOCK_REGISTRY[type].defaultProps)) as BlockPropsMap[T];
}
