import { API_ROUTES } from '@fk/shared';
import type { CellValue, ExcelColumn } from '@fk/shared';

function csvCell(value: CellValue | undefined): string {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'boolean' ? (value ? '是' : '否') : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** 按列头与示例行生成带 BOM 的 CSV 文本，Excel 双击打开不乱码。 */
export function buildExcelCsv(
  columns: ExcelColumn[],
  rows: Array<Record<string, CellValue>>,
): string {
  const header = columns.map((column) => csvCell(column.title)).join(',');
  const body = rows.map((row) => columns.map((column) => csvCell(row[column.key])).join(','));
  return `\ufeff${[header, ...body].join('\r\n')}`;
}

/** 生成 CSV 时统一落到 .csv 后缀，避免用 .xlsx 文件名装 CSV 内容。 */
export function resolveExcelDownloadName(fileName: string): string {
  const trimmed = fileName.trim() || '导出数据';
  if (/\.csv$/i.test(trimmed)) return trimmed;
  return `${trimmed.replace(/\.(xlsx|xls|xlsm)$/i, '')}.csv`;
}

/** 触发浏览器下载；jsdom 等无 createObjectURL 的环境直接跳过。 */
export function triggerBrowserDownload(fileName: string, blob: Blob): void {
  if (typeof URL.createObjectURL !== 'function') return;
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => {
    if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(href);
  }, 1000);
}

export function templateNameOf(templateAssetPath?: string): string {
  if (!templateAssetPath) return '';
  const last = templateAssetPath.split('/').pop() ?? '';
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

export async function downloadExcelAsset(path: string, fileName?: string): Promise<string> {
  const templateName = templateNameOf(path);
  const response = await fetch(API_ROUTES.excelAsset(templateName));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  // Keep the real asset extension even when an older rule asks for an XLSX name for a CSV.
  const extension = templateName.match(/\.[^.]+$/)?.[0];
  const name = fileName?.trim();
  const downloadName = name && extension
    ? `${name.replace(/\.(csv|xlsx|xls|xlsm)$/i, '')}${extension}`
    : name || templateName;
  triggerBrowserDownload(downloadName, await response.blob());
  return downloadName;
}
