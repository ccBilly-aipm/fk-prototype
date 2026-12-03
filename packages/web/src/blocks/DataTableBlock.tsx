import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { createId } from '@fk/shared';
import type { CellValue, DataColumn, DataRow, StatusOption } from '@fk/shared';
import { usePreviewRuntime } from '../preview/PreviewRuntime';
import { usePreviewPage } from '../features/preview/previewContext';
import { usePreviewStore } from '../store/previewStore';
import type { BlockComponentProps } from './types';
import { InlineText, MiniIconButton, TableCheckbox, TONE_TAG_CLASS, stopCanvasGesture } from './ui';

interface EditingCell {
  rowId: string;
  columnId: string;
}

function isBlank(value: CellValue | undefined): boolean {
  return value === null || value === undefined || value === '';
}

function displayText(value: CellValue | undefined): string {
  if (isBlank(value)) return '—';
  if (typeof value === 'boolean') return value ? '是' : '否';
  return String(value);
}

function displayNumber(value: CellValue | undefined): string {
  if (isBlank(value)) return '—';
  return typeof value === 'number' ? value.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) : String(value);
}

function StatusTag({ option, value }: { option?: StatusOption; value: CellValue | undefined }) {
  if (isBlank(value) && !option) {
    return <span className="text-line-strong">—</span>;
  }
  const tone = option?.tone ?? 'default';
  const label = option?.label ?? displayText(value);
  return (
    <span
      className={`inline-flex h-[22px] items-center justify-center whitespace-nowrap rounded border px-2 text-xs leading-none ${TONE_TAG_CLASS[tone]}`}
    >
      {label}
    </span>
  );
}

function isDangerAction(label: string): boolean {
  return /删除|停权|取消|驳回/.test(label);
}

export function DataTableBlock({ block, isSelected, onUpdateProps, previewMode }: BlockComponentProps<'DataTable'>) {
  const { columns, selectable = false, showPagination = true, emptyText = '暂无数据' } = block.props;
  const preview = usePreviewPage();
  const context = usePreviewRuntime();
  const runtime = previewMode ? context : null;
  const rows = runtime?.tableRows(block) ?? block.props.rows;
  const pageSize = Math.max(1, runtime && !showPagination ? rows.length : block.props.pageSize ?? 10);
  const totalCount = runtime ? rows.length : block.props.total ?? rows.length;
  const editable = isSelected && !previewMode;

  const [editing, setEditing] = useState<EditingCell | null>(null);
  const [draft, setDraft] = useState('');
  const [localPage, setLocalPage] = useState(1);
  const page = preview ? preview.draft.tablePages.get(block.id) ?? 1 : localPage;
  const [selectedRows, setSelectedRows] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setLocalPage(1);
  }, [totalCount, pageSize]);

  const setPage = (next: number) => {
    if (preview) usePreviewStore.getState().setTablePage(preview.sessionId, preview.pageId, block.id, next);
    else setLocalPage(next);
  };
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const visibleRows = useMemo(
    () => rows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [rows, safePage, pageSize],
  );
  const visibleIds = visibleRows.map((row) => row.id);
  const allChecked = visibleIds.length > 0 && visibleIds.every((id) => selectedRows.has(id));
  const totalColumnWidth = Math.max(
    1,
    columns.reduce((sum, column) => sum + (column.width ?? 140), 0) +
      (selectable ? 44 : 0) +
      (editable ? 140 : 0),
  );
  const columnPercent = (width: number) => `${((width / totalColumnWidth) * 100).toFixed(3)}%`;

  const toggleAll = (checked: boolean) => {
    setSelectedRows((previous) => {
      const next = new Set(previous);
      visibleIds.forEach((id) => {
        if (checked) next.add(id);
        else next.delete(id);
      });
      return next;
    });
  };

  const toggleRow = (rowId: string, checked: boolean) => {
    setSelectedRows((previous) => {
      const next = new Set(previous);
      if (checked) next.add(rowId);
      else next.delete(rowId);
      return next;
    });
  };

  const updateRows = (nextRows: DataRow[]) => {
    onUpdateProps({ rows: nextRows });
  };

  const addColumn = () => {
    const existingKeys = new Set(columns.map((column) => column.key));
    let suffix = columns.length + 1;
    while (existingKeys.has(`custom${suffix}`)) suffix += 1;
    const column: DataColumn = {
      id: createId('col'),
      key: `custom${suffix}`,
      title: `自定义列 ${suffix}`,
      type: 'text',
      width: 140,
    };
    onUpdateProps({ columns: [...columns, column] });
  };

  const moveColumn = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= columns.length) return;
    const next = [...columns];
    const [column] = next.splice(index, 1);
    if (!column) return;
    next.splice(target, 0, column);
    onUpdateProps({ columns: next });
  };

  const removeColumn = (column: DataColumn) => {
    onUpdateProps({
      columns: columns.filter((item) => item.id !== column.id),
      rows: rows.map((row) => {
        const cells = { ...row.cells };
        delete cells[column.key];
        return { ...row, cells };
      }),
    });
  };

  const addRow = () => {
    const cells: Record<string, CellValue> = {};
    columns.forEach((column) => {
      cells[column.key] = '';
    });
    const total = block.props.total;
    onUpdateProps({
      rows: [...rows, { id: createId('row'), cells }],
      ...(total !== undefined ? { total: total + 1 } : {}),
    });
  };

  const removeRow = (rowId: string) => {
    const total = block.props.total;
    onUpdateProps({
      rows: rows.filter((row) => row.id !== rowId),
      ...(total !== undefined ? { total: Math.max(0, total - 1) } : {}),
    });
  };

  const startEditing = (row: DataRow, column: DataColumn) => {
    if (!editable || column.type === 'action') return;
    setEditing({ rowId: row.id, columnId: column.id });
    setDraft(row.cells[column.key] === null || row.cells[column.key] === undefined ? '' : String(row.cells[column.key]));
  };

  const commitCell = (row: DataRow, column: DataColumn, raw: string) => {
    let nextValue: CellValue = raw.trim() === '' ? null : raw;
    if (column.type === 'number' && nextValue !== null) {
      const numeric = Number(String(nextValue).replace(/,/g, ''));
      if (Number.isFinite(numeric)) nextValue = numeric;
    }
    updateRows(
      rows.map((item) => (item.id === row.id ? { ...item, cells: { ...item.cells, [column.key]: nextValue } } : item)),
    );
    setEditing(null);
  };

  const editorInputClass =
    'h-7 w-full min-w-0 rounded border border-brand bg-white px-1.5 text-[13px] text-ink outline-none ring-2 ring-brand/15';

  const renderCellContent = (row: DataRow, column: DataColumn) => {
    const value = row.cells[column.key];
    if (column.type === 'number') {
      return <span className="tabular-nums">{displayNumber(value)}</span>;
    }
    if (column.type === 'status') {
      const option = column.statusMap?.find((item) => item.value === String(value));
      return <StatusTag option={option} value={value} />;
    }
    if (column.type === 'action') {
      if (!column.actions || column.actions.length === 0) return <span className="text-line-strong">—</span>;
      return (
        <span className="flex flex-wrap items-center gap-2">
          {column.actions.map((entry, index) => {
            const action = typeof entry === 'string' ? { id: entry, label: entry } : entry;
            return (
              <button
                key={typeof entry === 'string' ? `${column.id}-${index}` : action.id}
                type="button"
                className={`whitespace-nowrap text-xs hover:underline ${
                  action.variant === 'danger' || isDangerAction(action.label) ? 'text-danger' : 'text-brand'
                }`}
                onClick={runtime ? (event) => {
                  event.stopPropagation();
                  void runtime.dispatch({ control: action, blockId: block.id, row: { tableId: block.id, rowId: row.id } });
                } : undefined}
              >
                {action.label}
              </button>
            );
          })}
        </span>
      );
    }
    return <span className={`block max-w-full truncate ${isBlank(value) ? 'text-line-strong' : ''}`}>{displayText(value)}</span>;
  };

  if (columns.length === 0) {
    return (
      <section className="rounded-md border border-line bg-white">
        {editable ? (
          <div className="p-4">
            <button
              type="button"
              className="flex w-full items-center justify-center gap-1 rounded border border-dashed border-line-strong py-2 text-xs text-ink-2 transition-colors hover:border-brand hover:text-brand"
              onMouseDown={stopCanvasGesture}
              onPointerDown={stopCanvasGesture}
              onClick={addColumn}
            >
              <Plus size={12} />
              加一列
            </button>
          </div>
        ) : (
          <div className="px-4 py-12 text-center text-xs text-ink-4">{emptyText}</div>
        )}
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded-md border border-line bg-white">
      <div className="overflow-x-auto">
        <table
          className="w-full border-collapse text-[13px]"
          style={{ tableLayout: 'fixed', minWidth: Math.min(totalColumnWidth, 1180) }}
        >
          <colgroup>
            {selectable && <col style={{ width: columnPercent(44) }} />}
            {editable && <col style={{ width: columnPercent(36) }} />}
            {columns.map((column) => (
              <col key={column.id} style={{ width: columnPercent(column.width ?? 140) }} />
            ))}
            {editable && <col style={{ width: columnPercent(104) }} />}
          </colgroup>
          <thead>
            <tr className="bg-fill text-xs text-ink-4">
              {selectable && (
                <th className="border-b border-fill px-3 py-2">
                  <TableCheckbox checked={allChecked} onChange={toggleAll} label="全选当前页" />
                </th>
              )}
              {editable && <th className="border-b border-fill px-1 py-2" />}
              {columns.map((column, index) => {
                const align = column.align ?? (column.type === 'number' ? 'right' : 'left');
                return (
                  <th
                    key={column.id}
                    className={`group/th relative border-b border-fill px-3 py-2 font-medium ${
                      align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'
                    }`}
                  >
                    <InlineText
                      value={column.title}
                      editable={!previewMode}
                      onCommit={(value) =>
                        onUpdateProps({
                          columns: columns.map((item) => (item.id === column.id ? { ...item, title: value } : item)),
                        })
                      }
                      className="block truncate"
                    />
                    {editable && (
                      <span className="absolute right-1 top-1 hidden items-center gap-0.5 rounded border border-line bg-white px-0.5 py-0.5 shadow-sm group-hover/th:flex">
                        <MiniIconButton title="左移一列" disabled={index === 0} onClick={() => moveColumn(index, -1)}>
                          <ChevronLeft size={13} />
                        </MiniIconButton>
                        <MiniIconButton
                          title="右移一列"
                          disabled={index === columns.length - 1}
                          onClick={() => moveColumn(index, 1)}
                        >
                          <ChevronRight size={13} />
                        </MiniIconButton>
                        <MiniIconButton title="删除此列" danger onClick={() => removeColumn(column)}>
                          <X size={13} />
                        </MiniIconButton>
                      </span>
                    )}
                  </th>
                );
              })}
              {editable && (
                <th className="border-b border-fill px-1.5 py-1.5">
                  <button
                    type="button"
                    className="flex w-full items-center justify-center gap-1 rounded border border-dashed border-line-strong px-2 py-1 text-xs text-ink-2 transition-colors hover:border-brand hover:text-brand"
                    onMouseDown={stopCanvasGesture}
                    onPointerDown={stopCanvasGesture}
                    onClick={addColumn}
                  >
                    <Plus size={12} />
                    加一列
                  </button>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {visibleRows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (selectable ? 1 : 0) + (editable ? 2 : 0)}
                  className="px-4 py-12 text-center text-xs text-ink-4"
                >
                  {emptyText}
                </td>
              </tr>
            ) : (
              visibleRows.map((row) => (
                <tr key={row.id} className="group/row border-b border-fill last:border-b-0 hover:bg-fill-faint">
                  {selectable && (
                    <td className="px-3 py-2.5">
                      <TableCheckbox
                        checked={selectedRows.has(row.id)}
                        onChange={(checked) => toggleRow(row.id, checked)}
                        label="选择此行"
                      />
                    </td>
                  )}
                  {editable && (
                    <td className="px-1 py-2.5">
                      <button
                        type="button"
                        title="删除此行"
                        aria-label="删除此行"
                        className="inline-flex h-5 w-5 items-center justify-center rounded text-ink-4 opacity-0 transition-opacity hover:bg-danger-soft hover:text-danger group-hover/row:opacity-100"
                        onMouseDown={stopCanvasGesture}
                        onPointerDown={stopCanvasGesture}
                        onClick={(event) => {
                          event.stopPropagation();
                          removeRow(row.id);
                        }}
                      >
                        <X size={13} />
                      </button>
                    </td>
                  )}
                  {columns.map((column) => {
                    const align = column.align ?? (column.type === 'number' ? 'right' : 'left');
                    const alignClass =
                      align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left';
                    const isEditing = editing?.rowId === row.id && editing.columnId === column.id;
                    const justifyClass =
                      align === 'right' ? 'justify-end' : align === 'center' ? 'justify-center' : 'justify-start';
                    return (
                      <td
                        key={column.id}
                        className={`overflow-hidden border-b border-fill px-3 py-2.5 align-middle ${alignClass}`}
                        onDoubleClick={(event) => {
                          if (!editable || column.type === 'action') return;
                          event.stopPropagation();
                          startEditing(row, column);
                        }}
                      >
                        {isEditing ? (
                          column.type === 'status' ? (
                            <select
                              autoFocus
                              value={draft}
                              className={editorInputClass}
                              onMouseDown={stopCanvasGesture}
                              onPointerDown={stopCanvasGesture}
                              onChange={(event) => commitCell(row, column, event.target.value)}
                              onBlur={() => setEditing(null)}
                            >
                              <option value="">未设置</option>
                              {(column.statusMap ?? []).map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              autoFocus
                              value={draft}
                              type="text"
                              inputMode={column.type === 'number' ? 'decimal' : 'text'}
                              className={`${editorInputClass} ${align === 'right' ? 'text-right' : ''}`}
                              onMouseDown={stopCanvasGesture}
                              onPointerDown={stopCanvasGesture}
                              onChange={(event) => setDraft(event.target.value)}
                              onBlur={() => commitCell(row, column, draft)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                  event.preventDefault();
                                  commitCell(row, column, draft);
                                } else if (event.key === 'Escape') {
                                  event.preventDefault();
                                  setEditing(null);
                                }
                              }}
                            />
                          )
                        ) : (
                          <div className={`flex min-w-0 items-center ${justifyClass}`}>
                            {renderCellContent(row, column)}
                          </div>
                        )}
                      </td>
                    );
                  })}
                  {editable && <td className="border-b border-fill" />}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {(showPagination || editable || runtime) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-fill px-4 py-2.5 text-xs text-ink-4">
          <div className="flex items-center gap-3">
            <span>共 {totalCount} 条</span>
            {editable && (
              <button
                type="button"
                className="inline-flex h-6 items-center gap-1 rounded border border-dashed border-line-strong px-2 text-xs text-ink-2 transition-colors hover:border-brand hover:text-brand"
                onMouseDown={stopCanvasGesture}
                onPointerDown={stopCanvasGesture}
                onClick={addRow}
              >
                <Plus size={12} />
                加一行
              </button>
            )}
          </div>
          {showPagination && (
            <div className="flex items-center gap-2">
              <span className="tabular-nums">{pageSize} 条/页</span>
              <span className="tabular-nums">
                {safePage} / {pageCount}
              </span>
              <button
                type="button"
                title="上一页"
                aria-label="上一页"
                disabled={safePage <= 1}
                className="inline-flex h-6 w-6 items-center justify-center rounded border border-line bg-white text-ink-2 transition-colors hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:opacity-40"
                onMouseDown={stopCanvasGesture}
                onPointerDown={stopCanvasGesture}
                onClick={() => setPage(Math.max(1, safePage - 1))}
              >
                <ChevronLeft size={13} />
              </button>
              <button
                type="button"
                title="下一页"
                aria-label="下一页"
                disabled={safePage >= pageCount}
                className="inline-flex h-6 w-6 items-center justify-center rounded border border-line bg-white text-ink-2 transition-colors hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:opacity-40"
                onMouseDown={stopCanvasGesture}
                onPointerDown={stopCanvasGesture}
                onClick={() => setPage(Math.min(pageCount, safePage + 1))}
              >
                <ChevronRight size={13} />
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default DataTableBlock;
