export const BLOCK_TYPES = [
  'PageHeader',
  'KpiGroup',
  'Chart',
  'ActionBar',
  'Notice',
  'StatusTabs',
  'FilterBar',
  'DataTable',
  'FormSection',
  'GridContainer',
  'FreeHtmlBlock',
  'modal-drawer',
  'dropdown-select',
  'tooltip-field',
  'excel-action',
] as const;

export type BlockType = (typeof BLOCK_TYPES)[number];

export type Tone = 'default' | 'success' | 'warning' | 'danger' | 'info';

export interface Option {
  label: string;
  value: string;
}

export interface ActionItem extends AppShellHeaderAction {
  variant?: 'primary' | 'default' | 'danger';
  binding?: ActionBinding;
}

export interface PageHeaderProps {
  breadcrumb: string[];
  title: string;
  description?: string;
  actions: ActionItem[];
}

export interface KpiItem {
  id: string;
  label: string;
  value: string;
  unit?: string;
  delta?: string;
  deltaTone?: Tone;
  tone?: Tone;
}

export interface KpiGroupProps {
  columns: 2 | 3 | 4 | 5 | 6;
  items: KpiItem[];
}

export const CHART_KINDS = ['bar', 'line'] as const;
export const NOTICE_KINDS = ['info', 'success', 'warning', 'danger', 'empty'] as const;

export interface ChartPoint {
  id: string;
  label: string;
  value: number;
}

export interface ChartProps {
  kind: (typeof CHART_KINDS)[number];
  title: string;
  unit?: string;
  points: ChartPoint[];
}

export interface ActionBarProps {
  actions: ActionItem[];
}

export interface NoticeProps {
  kind: (typeof NOTICE_KINDS)[number];
  title: string;
  description?: string;
}

export interface StatusTab {
  id: string;
  label: string;
  count?: number;
  /** Status value or label. Use "*" to include all rows. */
  statusValue?: string;
}

export interface StatusTabsProps {
  tabs: StatusTab[];
  activeTabId: string;
  actions?: ActionItem[];
  statusKey?: string;
}

export type ControlType = 'input' | 'select' | 'date' | 'radioCards';

export interface FilterItem {
  id: string;
  label: string;
  controlType: ControlType;
  placeholder?: string;
  value?: string;
  options?: Option[];
  columnKey?: string;
}

export interface FilterBarProps {
  items: FilterItem[];
  showQuery?: boolean;
  showReset?: boolean;
}

export type ColumnType = 'text' | 'number' | 'status' | 'action';

export interface StatusOption {
  value: string;
  label: string;
  tone: Tone;
}

export interface DataColumn {
  id: string;
  key: string;
  title: string;
  type: ColumnType;
  width?: number;
  align?: 'left' | 'center' | 'right';
  statusMap?: StatusOption[];
  actions?: Array<string | ActionItem>;
}

export type CellValue = string | number | boolean | null;

export interface DataRow {
  id: string;
  cells: Record<string, CellValue>;
}

export interface DataTableProps {
  columns: DataColumn[];
  rows: DataRow[];
  selectable?: boolean;
  showPagination?: boolean;
  total?: number;
  pageSize?: number;
  emptyText?: string;
}

export type FieldType = 'input' | 'textarea' | 'number' | 'select' | 'date' | 'radioCards' | 'switch';

export interface FormField {
  id: string;
  label: string;
  controlType: FieldType;
  required?: boolean;
  placeholder?: string;
  value?: CellValue;
  options?: Option[];
  span?: 1 | 2 | 3;
  hint?: string;
}

export interface FormSectionProps {
  title?: string;
  columns: 1 | 2 | 3;
  fields: FormField[];
}

export type GridLayout = 'two-col' | 'three-col' | 'left-wide' | 'right-wide';

export interface GridContainerProps {
  layout: GridLayout;
  gap?: number;
}

export interface FreeHtmlBlockProps {
  mode: 'inline' | 'file';
  html?: string;
  filename?: string;
  height?: number;
  sandboxed?: boolean;
}

export interface ModalDrawerProps {
  mode: 'modal' | 'drawer';
  triggerLabel: string;
  title: string;
  width?: number;
  description?: string;
  content?: string;
  fields?: FormField[];
  submit?: ModalSubmit;
}

export type ModalSubmit =
  | { kind: 'toast'; message?: string }
  | { kind: 'write-row'; message?: string; tableId?: string; fieldMap?: Record<string, string> };

export interface DropdownOption {
  label: string;
  value: string;
  children?: DropdownOption[];
}

export interface DropdownSelectProps {
  label: string;
  placeholder?: string;
  multiple: boolean;
  searchable: boolean;
  value?: string | string[];
  options: DropdownOption[];
}

export interface TooltipFieldProps {
  label: string;
  value: string;
  trigger: 'hover' | 'click';
  popoverTitle?: string;
  popoverContent: string;
  required?: boolean;
}

export interface ExcelColumn {
  key: string;
  title: string;
  width?: number;
}

export interface ExcelActionProps {
  buttonText: string;
  fileName: string;
  columns: ExcelColumn[];
  sampleRows: Array<Record<string, CellValue>>;
  templateAssetPath?: string;
}

export interface BlockPropsMap {
  PageHeader: PageHeaderProps;
  KpiGroup: KpiGroupProps;
  Chart: ChartProps;
  ActionBar: ActionBarProps;
  Notice: NoticeProps;
  StatusTabs: StatusTabsProps;
  FilterBar: FilterBarProps;
  DataTable: DataTableProps;
  FormSection: FormSectionProps;
  GridContainer: GridContainerProps;
  FreeHtmlBlock: FreeHtmlBlockProps;
  'modal-drawer': ModalDrawerProps;
  'dropdown-select': DropdownSelectProps;
  'tooltip-field': TooltipFieldProps;
  'excel-action': ExcelActionProps;
}

export interface BlockLayout {
  fillRemaining?: boolean;
  minHeight?: number;
  colSpan?: number;
  responsive?: boolean;
}

export interface BlockNodeBase {
  id: string;
  hidden?: boolean;
  marked?: boolean;
  locked?: boolean;
  layout?: BlockLayout;
  children?: BlockNode[];
}

export type TypedBlockNode<T extends BlockType> = BlockNodeBase & {
  type: T;
  props: BlockPropsMap[T];
};

export type BlockNode = {
  [T in BlockType]: TypedBlockNode<T>;
}[BlockType];

export interface PageVariant {
  id: string;
  name: string;
  blocks: BlockNode[];
}

export interface PageDocument {
  id: string;
  title: string;
  breadcrumb: string[];
  activeVariantId: string;
  variants: PageVariant[];
  updatedAt: string;
}

export interface ProjectPageMeta {
  id: string;
  title: string;
  path: string;
}

export interface MenuItem {
  id: string;
  label: string;
  pageId: string;
}

export interface MenuGroup {
  id: string;
  label: string;
  items: MenuItem[];
}

export interface ProjectDocument {
  name: string;
  description?: string;
  pages: ProjectPageMeta[];
  menu: MenuGroup[];
  createdAt?: string;
  updatedAt: string;
}

export interface SnapshotMeta {
  id: string;
  pageId: string;
  name: string;
  note?: string;
  createdAt: string;
}

export const VIEWPORT_PRESETS = ['1440x900', '1280x800', 'custom'] as const;

export type ViewportPreset = (typeof VIEWPORT_PRESETS)[number];

export interface AppShellViewport {
  preset: ViewportPreset;
  width: number;
  height: number;
}

export interface AppShellHeaderAction {
  id: string;
  label: string;
  actionId?: string;
}

export interface AppShellHeader {
  visible: boolean;
  height: number;
  title: string;
  actions: AppShellHeaderAction[];
  allowPageOverride: boolean;
}

export interface NavItem {
  id: string;
  label: string;
  icon?: string;
  pageId: string;
  badge?: string;
  children?: NavItem[];
}

export interface AppShellSidebar {
  visible: boolean;
  width: number;
  collapsedWidth: number;
  collapsed: boolean;
  collapsible: boolean;
  items: NavItem[];
}

export interface ContentSlotConfig {
  mode: 'fill' | 'custom';
  width?: number;
  height?: number;
  padding: number;
}

export interface PageOverride {
  headerTitle?: string;
  activeNavId?: string;
}

export interface AppShellSchema {
  viewport: AppShellViewport;
  header: AppShellHeader;
  sidebar: AppShellSidebar;
  contentSlot: ContentSlotConfig;
  pageOverrides: Record<string, PageOverride>;
}

export const SITE_NODE_KINDS = ['app', 'nav', 'page', 'tab', 'block', 'overlay'] as const;

export type SiteNodeKind = (typeof SITE_NODE_KINDS)[number];

export interface SiteTreeNode {
  id: string;
  kind: SiteNodeKind;
  label: string;
  refId?: string;
  children?: SiteTreeNode[];
}

export const INTERACTION_TRIGGERS = ['click', 'hover', 'change'] as const;

export type InteractionTrigger = (typeof INTERACTION_TRIGGERS)[number];

export const INTERACTION_ACTIONS = [
  'navigate-page',
  'switch-tab',
  'show-state',
  'open-modal',
  'open-drawer',
  'show-tooltip',
  'download-excel',
  'show-toast',
] as const;

export type InteractionAction = (typeof INTERACTION_ACTIONS)[number];

export interface InteractionPayload {
  pageId?: string;
  tabId?: string;
  modalBlockId?: string;
  drawerBlockId?: string;
  tooltipBlockId?: string;
  excelBlockId?: string;
  templateAssetPath?: string;
  fileName?: string;
  message?: string;
  /** Optional selector for an event emitted by a block with several controls. */
  sourceActionId?: string;
  sourceValue?: string;
  note?: string;
}

export interface ActionBinding {
  action: InteractionAction;
  payload?: InteractionPayload;
}

export interface InteractionRule extends ActionBinding {
  id: string;
  sourceNodeId: string;
  trigger: InteractionTrigger;
  targetNodeId?: string;
}

export interface SiteTreeSchema {
  nodes: SiteTreeNode[];
  interactions: InteractionRule[];
}

export function isBlockType(value: unknown): value is BlockType {
  return typeof value === 'string' && (BLOCK_TYPES as readonly string[]).includes(value);
}

export function isBlockNode(value: unknown): value is BlockNode {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as BlockNode).id === 'string' &&
    isBlockType((value as BlockNode).type) &&
    typeof (value as BlockNode).props === 'object' &&
    (value as BlockNode).props !== null
  );
}

export function isBlockTree(value: unknown): value is BlockNode {
  if (!isBlockNode(value)) return false;
  const children = (value as BlockNode).children;
  if (children === undefined) return true;
  return Array.isArray(children) && children.every(isBlockTree);
}
