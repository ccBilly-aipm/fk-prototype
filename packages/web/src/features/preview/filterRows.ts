import type { BlockNode, CellValue, DataColumn, DataRow, FilterItem, FormField, StatusTab } from '@fk/shared';

export type TableBlock = Extract<BlockNode, { type: 'DataTable' }>;
export type TabsBlock = Extract<BlockNode, { type: 'StatusTabs' }>;
export type ModalBlock = Extract<BlockNode, { type: 'modal-drawer' }>;
export type FilterValues = Record<string, string>;
export type RowPatch = Record<string, CellValue>;
export interface PreviewInteractionState {
  drafts: Record<string, FilterValues>;
  applied: Record<string, FilterValues>;
  filtersReset: boolean;
  selectedTabs: Record<string, string>;
  dropdowns: Record<string, string[]>;
  rowEdits: Record<string, Record<string, RowPatch>>;
}

export const initialInteractions: PreviewInteractionState = {
  drafts: {}, applied: {}, filtersReset: false, selectedTabs: {}, dropdowns: {}, rowEdits: {},
};
export interface FilterCriterion {
  item: FilterItem;
  value: string;
}

const normalized = (value: CellValue | undefined) => String(value ?? '').trim().toLowerCase();
const withoutPrefix = (id: string) => id.replace(/^(?:f|filter|tab|fld|field|col)-/i, '');

function columnFor(columns: DataColumn[], id: string, label: string) {
  return columns.find((column) =>
    [id, withoutPrefix(id)].some((key) => key === column.key || key === column.id) ||
    normalized(label) === normalized(column.title));
}

function cellTexts(row: DataRow, column: DataColumn) {
  const raw = normalized(row.cells[column.key]);
  return [raw, ...column.statusMap?.filter((status) => normalized(status.value) === raw).map((status) => normalized(status.label)) ?? []];
}

export function filterRows(table: TableBlock, rows: DataRow[], criteria: FilterCriterion[]): DataRow[] {
  const columns = table.props.columns.filter((column) => column.type !== 'action');
  return rows.filter((row) =>
    criteria.every(({ item, value }) => {
      const column = item.columnKey
        ? columns.find(({ key }) => key === item.columnKey)
        : columnFor(columns, item.id, item.label);
      const search = normalized(value);
      if (item.controlType === 'input') {
        if (item.columnKey && !column) return true;
        const texts = column ? cellTexts(row, column) : [row.id.toLowerCase(), ...columns.flatMap((entry) => cellTexts(row, entry))];
        return texts.some((text) => text.includes(search));
      }
      if (!column) return true;
      const option = normalized(item.options?.find((entry) => entry.value === value)?.label);
      return cellTexts(row, column).some((text) =>
        item.controlType === 'date'
          ? text === search || text.startsWith(`${search}-`)
          : text === search || (option !== '' && text === option));
    }));
}

export function isAllTab(tab: StatusTab): boolean {
  return tab.statusValue !== undefined
    ? tab.statusValue === '*'
    : /^(all|全部(?:状态)?|所有(?:状态)?)$/i.test(withoutPrefix(tab.id)) ||
      /^(all|全部(?:状态)?|所有(?:状态)?)$/i.test(tab.label);
}

export function statusColumn(table: TableBlock, tabs: TabsBlock) {
  return tabs.props.statusKey
    ? table.props.columns.find((column) => column.key === tabs.props.statusKey && column.type !== 'action')
    : table.props.columns.find((column) => column.type === 'status') ??
      table.props.columns.find((column) => column.key === 'status');
}

export function filterStatus(rows: DataRow[], column: DataColumn | undefined, tab: StatusTab | undefined): DataRow[] {
  if (!column || !tab || isAllTab(tab)) return rows;
  const matches = tab.statusValue === undefined
    ? [tab.id, withoutPrefix(tab.id), tab.label].map(normalized)
    : [normalized(tab.statusValue)];
  return rows.filter((row) => cellTexts(row, column).some((text) => matches.includes(text)));
}

export function visiblePageBlocks(blocks: BlockNode[]): BlockNode[] {
  return blocks.flatMap((block) => block.hidden ? [] : [
    block,
    ...(block.type === 'modal-drawer' ? [] : visiblePageBlocks(block.children ?? [])),
  ]);
}

export function modalFields(block: ModalBlock): FormField[] {
  return [...block.props.fields ?? [], ...visiblePageBlocks(block.children ?? []).flatMap((child) =>
    child.type === 'FormSection' ? child.props.fields : [])];
}

export function modalFieldColumn(table: TableBlock, field: FormField, fieldMap?: Record<string, string>) {
  const columns = table.props.columns.filter((column) => column.type !== 'action');
  const key = fieldMap?.[field.id];
  return key !== undefined ? columns.find((column) => column.key === key) : columnFor(columns, field.id, field.label);
}
