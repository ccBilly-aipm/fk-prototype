import { useRef, useState } from 'react';
import { Download, FileSpreadsheet, Plus, Upload, X } from 'lucide-react';
import { API_ROUTES } from '@fk/shared';
import type { ExcelColumn } from '@fk/shared';
import type { BlockComponentProps } from '../types';
import { DraftInput, MiniIconButton, stopCanvasGesture } from '../ui';
import { AdaptiveBlockShell } from './AdaptiveBlockShell';

import { buildExcelCsv, downloadExcelAsset, resolveExcelDownloadName, templateNameOf, triggerBrowserDownload } from '../../preview/download';

export { buildExcelCsv, resolveExcelDownloadName, triggerBrowserDownload } from '../../preview/download';

export interface ExcelAssetMetaResponse {
  name?: string;
  path?: string;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : '');
    };
    reader.onerror = () => reject(reader.error ?? new Error('读取模板文件失败'));
    reader.readAsDataURL(file);
  });
}

const EDIT_INPUT_CLASS =
  'h-6 rounded border border-line bg-white px-1 text-[11px] text-ink outline-none transition-colors focus:border-brand';

export function ExcelActionBlock({
  block,
  isSelected,
  onUpdateProps,
  previewMode,
}: BlockComponentProps<'excel-action'>) {
  const { buttonText, fileName, columns, sampleRows, templateAssetPath } = block.props;
  const editable = isSelected && !previewMode;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const templateName = templateNameOf(templateAssetPath);

  const describeError = (cause: unknown): string =>
    cause instanceof Error ? cause.message : String(cause);

  const handleDownload = async () => {
    setError(null);
    setNotice(null);
    if (templateAssetPath && templateName) {
      setBusy(true);
      try {
        await downloadExcelAsset(templateAssetPath);
        return;
      } catch (cause) {
        setError(`模板下载失败，已改为按当前配置生成：${describeError(cause)}`);
      } finally {
        setBusy(false);
      }
    }
    const csv = buildExcelCsv(columns, sampleRows);
    const downloadName = resolveExcelDownloadName(fileName);
    triggerBrowserDownload(downloadName, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    setNotice(`已生成并下载 ${downloadName}`);
  };

  const handleUpload = async (file: File) => {
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const content = await readFileAsBase64(file);
      const response = await fetch(API_ROUTES.excelAssets, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ name: file.name, content, encoding: 'base64' }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const meta = (await response.json()) as ExcelAssetMetaResponse;
      const path = meta.path ?? `assets/excel/${meta.name ?? file.name}`;
      onUpdateProps({ templateAssetPath: path });
      setNotice(`模板已上传：${meta.name ?? file.name}`);
    } catch (cause) {
      setError(`模板上传失败：${describeError(cause)}`);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateColumns = (next: ExcelColumn[]) => onUpdateProps({ columns: next });

  const addColumn = () => {
    const used = new Set(columns.map((column) => column.key));
    let seq = columns.length + 1;
    while (used.has(`field${seq}`)) seq += 1;
    updateColumns([
      ...columns,
      { key: `field${seq}`, title: `列 ${seq}`, width: 120 },
    ]);
  };

  const removeColumn = (key: string) => {
    onUpdateProps({
      columns: columns.filter((column) => column.key !== key),
      sampleRows: sampleRows.map((row) => {
        const copy = { ...row };
        delete copy[key];
        return copy;
      }),
    });
  };

  const updateCell = (rowIndex: number, key: string, raw: string) => {
    onUpdateProps({
      sampleRows: sampleRows.map((row, index) => (index === rowIndex ? { ...row, [key]: raw } : row)),
    });
  };

  const summary = (
    <div className="flex flex-wrap items-center gap-2">
      <span className="flex items-center gap-1 rounded bg-success-soft px-1.5 py-0.5 text-[10px] font-medium text-success">
        <FileSpreadsheet size={11} />
        Excel
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-ink">{buttonText}</div>
        <div className="truncate text-xs text-ink-4">
          {templateAssetPath ? `模板：${templateName || templateAssetPath}` : `按 ${columns.length} 列生成 CSV 下载`}
        </div>
      </div>
      <button
        type="button"
        className="inline-flex h-8 shrink-0 items-center gap-1 rounded border border-brand bg-brand px-3 text-[13px] font-medium text-white transition-colors hover:border-brand-strong hover:bg-brand-strong disabled:cursor-not-allowed disabled:border-brand-disabled disabled:bg-brand-disabled"
        disabled={busy}
        onMouseDown={stopCanvasGesture}
        onPointerDown={stopCanvasGesture}
        onClick={(event) => {
          event.stopPropagation();
          void handleDownload();
        }}
      >
        <Download size={13} />
        {busy ? '下载中…' : buttonText}
      </button>
    </div>
  );

  if (!previewMode) {
    return (
      <AdaptiveBlockShell layout={block.layout} testId="enhanced-excel">
        <section className="rounded-md border border-line bg-white">
          <div className="border-b border-fill px-4 py-3">{summary}</div>
          {editable && (
            <div className="space-y-3 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-2">
                <span className="shrink-0 text-[11px] text-ink-3">导出文件名</span>
                <DraftInput
                  value={fileName}
                  placeholder="账号分摊明细.xlsx"
                  className={`${EDIT_INPUT_CLASS} w-56`}
                  onCommit={(value) => onUpdateProps({ fileName: value })}
                />
                <span className="text-[10px] text-ink-4">下载时自动转换为 .csv</span>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11px] font-medium text-ink-2">列头（{columns.length}）</span>
                  <button
                    type="button"
                    className="flex items-center gap-0.5 rounded border border-dashed border-brand px-1.5 py-0.5 text-[10px] text-brand transition-colors hover:bg-brand-softer"
                    onMouseDown={stopCanvasGesture}
                    onPointerDown={stopCanvasGesture}
                    onClick={addColumn}
                  >
                    <Plus size={10} />
                    加一列
                  </button>
                </div>
                <div className="space-y-1">
                  {columns.map((column) => (
                    <div key={column.key} className="flex items-center gap-1">
                      <DraftInput
                        value={column.title}
                        placeholder="列头文案"
                        className={`${EDIT_INPUT_CLASS} min-w-0 flex-1`}
                        onCommit={(title) =>
                          updateColumns(columns.map((item) => (item.key === column.key ? { ...item, title } : item)))
                        }
                      />
                      <DraftInput
                        value={column.key}
                        placeholder="字段 key"
                        className={`${EDIT_INPUT_CLASS} w-24 shrink-0 font-mono`}
                        onCommit={(key) => {
                          if (key.trim() === '' || columns.some((item) => item.key === key)) return;
                          onUpdateProps({
                            columns: columns.map((item) => (item.key === column.key ? { ...item, key } : item)),
                            sampleRows: sampleRows.map((row) => {
                              const copy = { ...row, [key]: row[column.key] ?? '' };
                              delete copy[column.key];
                              return copy;
                            }),
                          });
                        }}
                      />
                      <MiniIconButton title={`删除列 ${column.title}`} danger onClick={() => removeColumn(column.key)}>
                        <X size={12} />
                      </MiniIconButton>
                    </div>
                  ))}
                  {columns.length === 0 && <div className="text-[10px] text-placeholder">还没有列头，先加一列</div>}
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11px] font-medium text-ink-2">示例行（{sampleRows.length}）</span>
                  <button
                    type="button"
                    className="flex items-center gap-0.5 rounded border border-dashed border-brand px-1.5 py-0.5 text-[10px] text-brand transition-colors hover:bg-brand-softer"
                    onMouseDown={stopCanvasGesture}
                    onPointerDown={stopCanvasGesture}
                    onClick={() => onUpdateProps({ sampleRows: [...sampleRows, {}] })}
                  >
                    <Plus size={10} />
                    加一行
                  </button>
                </div>
                <div className="max-h-44 overflow-auto rounded border border-line">
                  <table className="w-full table-fixed border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-fill">
                        {columns.map((column) => (
                          <th key={column.key} className="truncate border-b border-line px-1.5 py-1 text-left font-medium text-ink-3">
                            {column.title}
                          </th>
                        ))}
                        <th className="w-7 border-b border-line" />
                      </tr>
                    </thead>
                    <tbody>
                      {sampleRows.map((row, rowIndex) => (
                        <tr key={rowIndex}>
                          {columns.map((column) => (
                            <td key={column.key} className="border-b border-fill px-1 py-0.5">
                              <DraftInput
                                value={row[column.key] === null || row[column.key] === undefined ? '' : String(row[column.key])}
                                placeholder={column.title}
                                className={`${EDIT_INPUT_CLASS} w-full`}
                                onCommit={(value) => updateCell(rowIndex, column.key, value)}
                              />
                            </td>
                          ))}
                          <td className="border-b border-fill px-0.5">
                            <MiniIconButton
                              title="删除此行"
                              danger
                              onClick={() => onUpdateProps({ sampleRows: sampleRows.filter((_, index) => index !== rowIndex) })}
                            >
                              <X size={11} />
                            </MiniIconButton>
                          </td>
                        </tr>
                      ))}
                      {sampleRows.length === 0 && (
                        <tr>
                          <td className="px-2 py-2 text-[10px] text-placeholder" colSpan={Math.max(1, columns.length + 1)}>
                            还没有示例行，下载时仅导出列头
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 rounded border border-dashed border-line-strong bg-fill-faint px-2 py-1.5">
                <span className="shrink-0 text-[11px] text-ink-3">模板文件</span>
                <span className="min-w-0 flex-1 truncate text-[11px] text-ink-2" title={templateAssetPath ?? ''}>
                  {templateAssetPath || '未绑定，下载时按上方列头生成 CSV'}
                </span>
                <button
                  type="button"
                  className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-line bg-white px-2 text-[10px] text-ink-2 transition-colors hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:text-ink-disabled"
                  disabled={uploading}
                  onMouseDown={stopCanvasGesture}
                  onPointerDown={stopCanvasGesture}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={11} />
                  {uploading ? '上传中…' : '上传模板'}
                </button>
                {templateAssetPath && (
                  <button
                    type="button"
                    className="inline-flex h-6 shrink-0 items-center rounded border border-line bg-white px-2 text-[10px] text-ink-3 transition-colors hover:border-danger hover:text-danger"
                    onMouseDown={stopCanvasGesture}
                    onPointerDown={stopCanvasGesture}
                    onClick={() => onUpdateProps({ templateAssetPath: '' })}
                  >
                    解除绑定
                  </button>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls,.json"
                  className="hidden"
                  data-testid="excel-template-upload"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleUpload(file);
                  }}
                />
              </div>

            </div>
          )}
          {(error || notice) && (
            <div
              data-testid="excel-action-status"
              className={`border-t border-fill px-4 py-2 text-right text-[11px] leading-4 ${error ? 'text-danger' : 'text-success'}`}
            >
              {error ?? notice}
            </div>
          )}
        </section>
      </AdaptiveBlockShell>
    );
  }

  return (
    <AdaptiveBlockShell layout={block.layout} testId="enhanced-excel">
      <section className="rounded-md border border-line bg-white">
        <div className="px-4 py-3">{summary}</div>
        {(error || notice) && (
          <div className={`px-4 pb-3 text-[10px] leading-4 ${error ? 'text-danger' : 'text-success'}`}>
            {error ?? notice}
          </div>
        )}
      </section>
    </AdaptiveBlockShell>
  );
}

export default ExcelActionBlock;
