export const SERVER_PORT = 4173;
export const WEB_PORT = 5173;
export const WS_PATH = '/ws';

const snapshotsPath = (pageId: string) => `/api/snapshots/${encodeURIComponent(pageId)}`;
const pagePath = (pageId: string) => `/api/pages/${encodeURIComponent(pageId)}`;
const htmlBlockPath = (filename: string) => `/api/html-blocks/${encodeURIComponent(filename)}`;
const excelAssetPath = (name: string) => `/api/workspace/assets/excel/${encodeURIComponent(name)}`;
const templatePath = (templateId: string) => `/api/templates/${encodeURIComponent(templateId)}`;
const explorationPath = (explorationId: string) =>
  `/api/explorations/${encodeURIComponent(explorationId)}`;

export const API_ROUTES = {
  health: '/api/health',
  project: '/api/project',
  pages: '/api/pages',
  page: pagePath,
  htmlBlock: htmlBlockPath,
  snapshots: snapshotsPath,
  snapshotRestore: (pageId: string, snapshotId: string) =>
    `${snapshotsPath(pageId)}/${encodeURIComponent(snapshotId)}/restore`,
  appShell: '/api/workspace/app-shell',
  siteTree: '/api/workspace/site-tree',
  reverseImportSources: '/api/reverse-import/sources',
  reverseImportPreview: '/api/reverse-import/preview',
  commitReverseImport: '/api/reverse-import',
  excelAssets: '/api/workspace/assets/excel',
  excelAsset: excelAssetPath,
  templates: '/api/templates',
  template: templatePath,
  templateApply: (templateId: string) => `${templatePath(templateId)}/apply`,
  explorations: '/api/explorations',
  exploration: explorationPath,
  explorationMerge: (explorationId: string) => `${explorationPath(explorationId)}/merge`,
  reverseImports: '/api/reverse-imports',
  reverseImport: (id: string) => `/api/reverse-imports/${encodeURIComponent(id)}`,
} as const;

export interface HealthResponse {
  ok: true;
  workspaceDir: string;
}

export interface CreatePageRequest {
  id: string;
  title: string;
  breadcrumb?: string[];
}

export interface SaveSnapshotRequest {
  name: string;
  note?: string;
}

export interface ApiErrorBody {
  error: string;
  message?: string;
}

export type ExcelAssetEncoding = 'utf8' | 'base64';

export interface SaveExcelAssetRequest {
  name: string;
  content: string;
  encoding?: ExcelAssetEncoding;
}

export interface ExcelAssetMeta {
  name: string;
  path: string;
  size: number;
  updatedAt: string;
}

export type WsEventType =
  | 'page:changed'
  | 'html-block:changed'
  | 'project:changed'
  | 'app-shell:updated'
  | 'site-tree:updated'
  | 'templates:updated'
  | 'explorations:updated'
  | 'reverse-imports:updated';

export type WsEvent =
  | { type: 'page:changed'; pageId: string; timestamp: number }
  | { type: 'html-block:changed'; filename: string; timestamp: number }
  | { type: 'project:changed'; timestamp: number }
  | { type: 'app-shell:updated'; timestamp: number }
  | { type: 'site-tree:updated'; timestamp: number }
  | { type: 'templates:updated'; templateId?: string; timestamp: number }
  | { type: 'explorations:updated'; batchId?: string; timestamp: number }
  | { type: 'reverse-imports:updated'; importId: string; timestamp: number };
