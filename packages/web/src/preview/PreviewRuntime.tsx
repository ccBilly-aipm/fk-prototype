import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { createId, findBlock } from '@fk/shared';
import type { ActionItem, BlockNode, DataRow, FilterItem, SiteTreeSchema } from '@fk/shared';
import { buildExcelCsv, downloadExcelAsset, resolveExcelDownloadName, triggerBrowserDownload } from './download';
import { bindingFromRule, resolveInteractionRule } from './previewActions';
import type { PreviewEvent, RowOrigin } from './previewActions';
import {
  filterRows, filterStatus, initialInteractions, isAllTab, modalFieldColumn, modalFields, statusColumn, visiblePageBlocks,
} from '../features/preview/filterRows';
import type { FilterValues, ModalBlock, PreviewInteractionState, RowPatch, TableBlock, TabsBlock } from '../features/preview/filterRows';

export type UpdateInteractions = (update: (state: PreviewInteractionState) => PreviewInteractionState, record: boolean) => void;

interface Overlay {
  block: ModalBlock;
  row?: RowOrigin;
}

interface PreviewRuntime {
  dispatch: (event: PreviewEvent, fallback?: () => void) => Promise<void>;
  notify: (message: string, error?: boolean) => void;
  openOverlay: (id: string, row?: RowOrigin) => boolean;
  overlay?: Overlay;
  closeOverlay: () => void;
  initialValues: (overlay: Overlay) => RowPatch;
  submit: (overlay: Overlay, values: RowPatch) => boolean;
  tooltipId?: string;
  closeTooltip: () => void;
  dropdownValues: (id: string) => string[] | undefined;
  changeDropdown: (id: string, values: string[]) => void;
  filterValues: (id: string, items: FilterItem[]) => FilterValues;
  setFilterValue: (id: string, key: string, value: string) => void;
  query: (id: string, values: FilterValues) => void;
  resetFilters: () => void;
  activeTab: (tabs: TabsBlock) => string | undefined;
  selectTab: (tabs: TabsBlock, id: string) => void;
  tabCount: (tabs: TabsBlock, id: string) => number | undefined;
  tableRows: (table: TableBlock) => DataRow[];
}

const PreviewContext = createContext<PreviewRuntime | null>(null);

export const usePreviewRuntime = () => useContext(PreviewContext);

export function usePreviewButton(enabled: boolean, blockId: string) {
  const runtime = usePreviewRuntime();
  return enabled && runtime
    ? (action: ActionItem) => void runtime.dispatch({ control: action, blockId })
    : undefined;
}

export function PreviewRuntimeProvider({
  pageId, blocks, tree, navigate, state, onUpdate, children,
}: {
  pageId: string;
  blocks: BlockNode[];
  tree: SiteTreeSchema;
  navigate: (id: string, navId?: string) => Promise<boolean>;
  state?: PreviewInteractionState;
  onUpdate?: UpdateInteractions;
  children: ReactNode;
}) {
  const [localState, setLocalState] = useState(initialInteractions);
  const { drafts, applied, filtersReset, selectedTabs, dropdowns, rowEdits } = state ?? localState;
  const updateInteractions: UpdateInteractions = onUpdate ?? ((update) => setLocalState(update));
  const [overlay, setOverlay] = useState<{ id: string; row?: RowOrigin }>();
  const [tooltipId, setTooltipId] = useState<string>();
  const [toast, setToast] = useState<{ message: string; error: boolean }>();

  const visible = useMemo(() => visiblePageBlocks(blocks), [blocks]);
  const tables = visible.filter((block): block is TableBlock => block.type === 'DataTable');
  const tabGroups = visible.filter((block): block is TabsBlock => block.type === 'StatusTabs');
  const criteria = visible.flatMap((block) => block.type === 'FilterBar'
    ? block.props.items.flatMap((item) => {
        const value = applied[block.id]?.[item.id];
        return value?.trim() ? [{ item, value }] : [];
      })
    : []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(undefined), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (message: string, error = false) => setToast({ message, error });
  const openOverlay = (id: string, row?: RowOrigin) => {
    if (findBlock(blocks, id)?.type !== 'modal-drawer') return false;
    setOverlay({ id, row });
    return true;
  };
  const overlayBlock = overlay && findBlock(blocks, overlay.id);
  const activeOverlay = overlayBlock?.type === 'modal-drawer' ? { block: overlayBlock, row: overlay?.row } : undefined;

  const activeTab = (tabs: TabsBlock) => selectedTabs[tabs.id] ??
    (filtersReset ? tabs.props.tabs.find(isAllTab)?.id : undefined) ?? tabs.props.activeTabId;
  const selectTab = (tabs: TabsBlock, id: string) => {
    if (id !== activeTab(tabs)) updateInteractions((current) => ({
      ...current, selectedTabs: { ...current.selectedTabs, [tabs.id]: id },
    }), true);
  };
  const tableData = (table: TableBlock): DataRow[] => {
    const patches = rowEdits[table.id];
    if (!patches) return table.props.rows;
    const ids = new Set(table.props.rows.map(({ id }) => id));
    return [
      ...table.props.rows.map((row) => patches[row.id] ? { ...row, cells: { ...row.cells, ...patches[row.id] } } : row),
      ...Object.entries(patches).flatMap(([id, cells]) => ids.has(id) ? [] : [{ id, cells }]),
    ];
  };
  const tableRows = (table: TableBlock, skipTabs?: string): DataRow[] =>
    tabGroups.reduce((rows, tabs) => tabs.id === skipTabs ? rows : filterStatus(
      rows, statusColumn(table, tabs), tabs.props.tabs.find((tab) => tab.id === activeTab(tabs)),
    ), filterRows(table, tableData(table), criteria));

  const dispatch: PreviewRuntime['dispatch'] = async (event, fallback) => {
    const rule = resolveInteractionRule(tree, pageId, event);
    const binding = (event.control as ActionItem | undefined)?.binding ?? (rule && bindingFromRule(tree, rule));
    if (!binding) {
      if (fallback) fallback();
      else if (event.control) notify(`已点击「${event.control.label}」`);
      return;
    }
    const { payload = {} } = binding;
    switch (binding.action) {
      case 'show-toast':
        notify(payload.message?.trim() || `已点击「${event.control?.label ?? '按钮'}」`);
        return;
      case 'navigate-page':
        if (payload.pageId && ((payload.pageId === pageId && !event.navId) ||
          await navigate(payload.pageId, event.navId))) return;
        notify('无法打开目标页面', true);
        return;
      case 'switch-tab': {
        const tabs = tabGroups.find((tabGroup) => tabGroup.id === event.blockId &&
          tabGroup.props.tabs.some(({ id }) => id === payload.tabId)) ??
          tabGroups.find((tabGroup) => tabGroup.props.tabs.some(({ id }) => id === payload.tabId));
        if (tabs && payload.tabId) selectTab(tabs, payload.tabId);
        else notify('找不到目标页签', true);
        return;
      }
      case 'show-state':
        if (fallback) fallback();
        else if (event.control) notify(`已点击「${event.control.label}」`);
        return;
      case 'open-modal':
      case 'open-drawer': {
        const id = binding.action === 'open-modal' ? payload.modalBlockId : payload.drawerBlockId;
        const target = id && findBlock(blocks, id);
        if (target && target.type === 'modal-drawer' && target.props.mode === (binding.action === 'open-modal' ? 'modal' : 'drawer')) {
          openOverlay(target.id, event.row);
        } else notify('找不到当前页面的目标弹窗或抽屉', true);
        return;
      }
      case 'show-tooltip': {
        const target = visible.find(({ id }) => id === payload.tooltipBlockId);
        if (target?.type === 'tooltip-field') setTooltipId(target.id);
        else notify('找不到目标字段说明', true);
        return;
      }
      case 'download-excel': {
        const target = payload.excelBlockId && findBlock(blocks, payload.excelBlockId);
        const asset = target && target.type === 'excel-action' ? target.props.templateAssetPath : undefined;
        try {
          const path = payload.templateAssetPath || asset;
          let name: string;
          if (path) {
            name = await downloadExcelAsset(path, payload.fileName);
          } else if (target && target.type === 'excel-action') {
            name = resolveExcelDownloadName(payload.fileName || target.props.fileName);
            const csv = buildExcelCsv(target.props.columns, target.props.sampleRows);
            triggerBrowserDownload(name, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
          } else {
            notify('请配置下载文件', true);
            return;
          }
          notify(`已下载 ${name}`);
        } catch {
          notify('下载失败，请检查文件是否可用', true);
        }
      }
    }
  };

  const writeTarget = ({ block, row }: Overlay) => {
    const submit = block.props.submit;
    if (submit?.kind !== 'write-row') return undefined;
    const id = submit.tableId || row?.tableId;
    return id ? tables.find((table) => table.id === id) : tables[0];
  };

  const initialValues = (opened: Overlay): RowPatch => {
    const table = writeTarget(opened);
    const { row, block } = opened;
    const existing = table && row?.tableId === table.id ? tableData(table).find(({ id }) => id === row.rowId) : undefined;
    const fieldMap = block.props.submit?.kind === 'write-row' ? block.props.submit.fieldMap : undefined;
    return Object.fromEntries(modalFields(block).map((field) => {
      const column = table && modalFieldColumn(table, field, fieldMap);
      return [field.id, (column && existing?.cells[column.key]) ?? field.value ?? (field.controlType === 'switch' ? false : '')];
    }));
  };

  const submit: PreviewRuntime['submit'] = (opened, values) => {
    const config = opened.block.props.submit;
    const fields = modalFields(opened.block);
    const missing = fields.find((field) => {
      const value = values[field.id];
      return field.required && (value === undefined || value === null || (typeof value === 'string' && !value.trim()));
    });
    if (missing) {
      notify(`请填写「${missing.label}」`, true);
      return false;
    }
    if (config?.kind === 'write-row') {
      const table = writeTarget(opened);
      if (!table) {
        notify('找不到提交目标表格', true);
        return false;
      }
      const patch = Object.fromEntries(fields.flatMap((field) => {
        const column = modalFieldColumn(table, field, config.fieldMap);
        return column && values[field.id] !== undefined ? [[column.key, values[field.id]]] : [];
      }));
      if (Object.keys(patch).length === 0) {
        notify('请为提交字段配置表格列', true);
        return false;
      }
      const rowId = opened.row?.tableId === table.id ? opened.row.rowId : createId('row');
      updateInteractions((current) => ({
        ...current,
        rowEdits: {
          ...current.rowEdits,
          [table.id]: {
            ...current.rowEdits[table.id],
            [rowId]: { ...current.rowEdits[table.id]?.[rowId], ...patch },
          },
        },
      }), true);
    }
    notify(config?.message?.trim() || '提交成功');
    setOverlay(undefined);
    return true;
  };

  return (
    <PreviewContext.Provider value={{
      dispatch, notify, openOverlay, overlay: activeOverlay, closeOverlay: () => setOverlay(undefined),
      initialValues, submit, tooltipId, closeTooltip: () => setTooltipId(undefined),
      dropdownValues: (id) => dropdowns[id],
      changeDropdown: (id, values) => {
        updateInteractions((current) => ({
          ...current, dropdowns: { ...current.dropdowns, [id]: values },
        }), true);
        void dispatch({ blockId: id, trigger: 'change', values });
      },
      filterValues: (id, items) => Object.fromEntries(items.map((item) => [
        item.id, drafts[id]?.[item.id] ?? (filtersReset ? '' : item.value ?? ''),
      ])),
      setFilterValue: (id, key, value) => updateInteractions((current) => ({
        ...current, drafts: { ...current.drafts, [id]: { ...current.drafts[id], [key]: value } },
      }), false),
      query: (id, values) => {
        updateInteractions((current) => ({ ...current, applied: { ...current.applied, [id]: values } }), true);
        notify('已应用筛选');
      },
      resetFilters: () => {
        updateInteractions((current) => ({
          ...current, drafts: {}, applied: {}, filtersReset: true, selectedTabs: {},
        }), true);
        notify('已重置筛选');
      },
      activeTab, selectTab, tableRows,
      tabCount: (tabs, id) => {
        const linked = tables.filter((table) => statusColumn(table, tabs));
        const tab = tabs.props.tabs.find((entry) => entry.id === id);
        return linked.length ? linked.reduce((sum, table) =>
          sum + filterStatus(tableRows(table, tabs.id), statusColumn(table, tabs), tab).length, 0) : undefined;
      },
    }}>
      {children}
      {toast && createPortal(
        <div className="pointer-events-none fixed left-1/2 top-12 z-[100] max-w-[calc(100vw-2rem)] -translate-x-1/2">
          <div role={toast.error ? 'alert' : 'status'} className={`rounded-md px-4 py-2 text-sm text-white shadow-md ${toast.error ? 'bg-danger' : 'bg-ink/90'}`}>
            {toast.message}
          </div>
        </div>,
        document.body,
      )}
    </PreviewContext.Provider>
  );
}
