import type {
  DropdownSelectProps,
  ExcelActionProps,
  ModalDrawerProps,
  TooltipFieldProps,
} from '@fk/shared';
import type { BlockMeta } from '../registry';
import { ModalDrawerBlock } from './ModalDrawerBlock';
import { DropdownSelectBlock } from './DropdownSelectBlock';
import { TooltipFieldBlock } from './TooltipFieldBlock';
import { ExcelActionBlock } from './ExcelActionBlock';

export const ENHANCED_BLOCK_TYPES = [
  'modal-drawer',
  'dropdown-select',
  'tooltip-field',
  'excel-action',
] as const;

export type EnhancedBlockType = (typeof ENHANCED_BLOCK_TYPES)[number];

export function isEnhancedBlockType(value: unknown): value is EnhancedBlockType {
  return typeof value === 'string' && (ENHANCED_BLOCK_TYPES as readonly string[]).includes(value);
}

const MODAL_DRAWER_DEMO: ModalDrawerProps = {
  mode: 'drawer',
  triggerLabel: '新增调度规则',
  title: '新增车辆调度规则',
  width: 520,
  description: '为班次指定服务片区和排班方式。',
  content: '',
  fields: [
    {
      id: 'fld-md-account',
      label: '班次',
      controlType: 'select',
      required: true,
      placeholder: '请选择班次',
      value: 'car-river-01',
      options: [
        { label: '河岸分站服务车', value: 'car-river-01' },
        { label: '总馆物资补给车', value: 'car-center-01' },
        { label: '白桥分站补给车', value: 'car-river-02' },
      ],
    },
    {
      id: 'fld-md-org',
      label: '服务片区',
      controlType: 'select',
      required: true,
      placeholder: '请选择服务片区',
      value: 'river',
      options: [
        { label: '河岸片区', value: 'river' },
        { label: '西湾片区', value: 'bay' },
        { label: '松丘片区', value: 'hill' },
      ],
    },
    {
      id: 'fld-md-method',
      label: '排班方式',
      controlType: 'radioCards',
      value: 'by-dept',
      options: [
        { label: '按片区排班', value: 'by-dept' },
        { label: '按项目编号', value: 'by-project' },
      ],
    },
    {
      id: 'fld-md-owner',
      label: '调度组',
      controlType: 'input',
      required: true,
      placeholder: '请输入调度组姓名',
      value: '调度戊组',
    },
    {
      id: 'fld-md-reason',
      label: '规则说明',
      controlType: 'textarea',
      placeholder: '请说明排班依据与适用站点',
      value: '优先使用本站可用车辆，并避开已有预约。',
    },
  ],
};

const DROPDOWN_DEMO: DropdownSelectProps = {
  label: '服务片区',
  placeholder: '请选择服务片区',
  multiple: false,
  searchable: true,
  value: '',
  options: [
    {
      label: '河岸片区',
      value: 'river',
      children: [
        { label: '河岸白桥站', value: 'river-bridge' },
        { label: '河岸渡口站', value: 'river-ferry' },
      ],
    },
    {
      label: '西湾片区',
      value: 'bay',
      children: [
        { label: '西湾潮汐站', value: 'bay-tide' },
        { label: '西湾沙堤站', value: 'bay-dike' },
      ],
    },
    {
      label: '松丘片区',
      value: 'hill',
      children: [{ label: '松丘广场站', value: 'hill-square' }],
    },
  ],
};

const TOOLTIP_DEMO: TooltipFieldProps = {
  label: '预约装载（册）',
  value: '1,284',
  trigger: 'hover',
  popoverTitle: '库存口径说明',
  popoverContent:
    '统计完成分拣且可排入本周轮换计划的图书。',
  required: false,
};

const EXCEL_DEMO: ExcelActionProps = {
  buttonText: '导出班次明细',
  fileName: '书车调度明细.xlsx',
  columns: [
    { key: 'name', title: '班次名称', width: 200 },
    { key: 'source', title: '服务类型', width: 110 },
    { key: 'org', title: '服务片区', width: 150 },
    { key: 'costCenter', title: '站点编号', width: 150 },
    { key: 'owner', title: '调度组', width: 90 },
    { key: 'amount', title: '预约装载（册）', width: 130 },
    { key: 'method', title: '排班方式', width: 130 },
    { key: 'status', title: '确认状态', width: 100 },
  ],
  sampleRows: [
    {
      name: '河岸分站服务车',
      source: '馆配车辆',
      org: '河岸片区',
      costCenter: 'ST-RIVER-01',
      owner: '调度甲组',
      amount: 420,
      method: '按片区排班',
      status: '已确认',
    },
    {
      name: '总馆物资补给车',
      source: '物资补给',
      org: '总馆',
      costCenter: 'ST-CENTER-01',
      owner: '支援乙组',
      amount: 305,
      method: '按站点单排班',
      status: '已确认',
    },
    {
      name: '白桥分站补给车',
      source: '预约配送',
      org: '河岸片区',
      costCenter: 'ST-RIVER-02',
      owner: '调度甲组',
      amount: 240,
      method: '按预约人数',
      status: '已确认',
    },
  ],
  templateAssetPath: '',
};

/**
 * R19 增强型积木注册表。
 * 阶段 3 接入 blocks/registry.ts 时按下面方式展开即可：
 * `...ENHANCED_BLOCK_DEFINITIONS`
 */
export const ENHANCED_BLOCK_DEFINITIONS = {
  'modal-drawer': {
    type: 'modal-drawer',
    label: '弹窗 / 抽屉',
    category: '页面结构',
    iconName: 'LayoutGrid',
    description: '弹窗与抽屉双模式，编辑态可折叠预览，预览态点击按钮真实弹出遮罩层',
    defaultProps: MODAL_DRAWER_DEMO,
    renderer: ModalDrawerBlock,
  },
  'dropdown-select': {
    type: 'dropdown-select',
    label: '下拉选择',
    category: '数据筛选',
    iconName: 'Funnel',
    description: '单选/多选标签、搜索过滤与多级级联，支持画布内选项快编',
    defaultProps: DROPDOWN_DEMO,
    renderer: DropdownSelectBlock,
  },
  'tooltip-field': {
    type: 'tooltip-field',
    label: '悬浮字段',
    category: '表单',
    iconName: 'TextCursorInput',
    description: '带悬浮说明的表单/展示字段，支持 hover 或 click 触发说明卡片',
    defaultProps: TOOLTIP_DEMO,
    renderer: TooltipFieldBlock,
  },
  'excel-action': {
    type: 'excel-action',
    label: 'Excel 下载',
    category: '数据展示',
    iconName: 'Table2',
    description: '按列头与示例行生成 CSV 下载，或上传模板后按模板文件下载',
    defaultProps: EXCEL_DEMO,
    renderer: ExcelActionBlock,
  },
} satisfies { [T in EnhancedBlockType]: BlockMeta<T> };

export {
  ModalDrawerBlock,
  DropdownSelectBlock,
  TooltipFieldBlock,
  ExcelActionBlock,
};
export {
  ADAPTIVE_MAX_COL_SPAN,
  clampColSpan,
  createAdaptiveGridStyle,
  createFillContainerStyle,
  normalizeMinHeight,
  resolveAdaptiveLayout,
} from './adaptiveLayout';
export type { AdaptiveBlockLayout } from './adaptiveLayout';
export { AdaptiveBlockShell } from './AdaptiveBlockShell';
export {
  addChildAt,
  findDropdownOptionPath,
  flattenDropdownOptions,
  normalizeDropdownValues,
  optionPathLabel,
  patchOptionAt,
  removeOptionAt,
} from './dropdownOptions';
export type { DropdownLeaf } from './dropdownOptions';
export {
  buildExcelCsv,
  resolveExcelDownloadName,
  triggerBrowserDownload,
} from './ExcelActionBlock';
export {
  ENHANCED_PROPERTY_EDITORS,
  EnhancedLayoutEditor,
  EnhancedPropertyEditor,
} from './EnhancedPropertyEditors';
export {
  ModalDrawerEditor,
  DropdownSelectEditor,
  TooltipFieldEditor,
  ExcelActionEditor,
} from './EnhancedPropertyEditors';
