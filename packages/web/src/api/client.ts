import { API_ROUTES, WS_PATH } from '@fk/shared';
import type {
  CreatePageRequest,
  HealthResponse,
  PageDocument,
  ProjectDocument,
  ReverseCrawlResult,
  ReverseImportListItem,
  ReverseImportCommitRequest,
  ReverseImportPreview,
  ReverseImportRequest,
  ReverseImportResult,
  SaveSnapshotRequest,
  SnapshotMeta,
  WsEvent,
} from '@fk/shared';

export class ApiError extends Error {
  readonly status: number;
  readonly url: string;

  constructor(status: number, url: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.url = url;
  }
}

async function toError(res: Response, url: string): Promise<ApiError> {
  let message = res.statusText || `HTTP ${res.status}`;
  try {
    const body: unknown = await res.json();
    if (body && typeof body === 'object') {
      const { error, message: msg } = body as Record<string, unknown>;
      if (typeof msg === 'string') message = msg;
      else if (typeof error === 'string') message = error;
    }
  } catch {
    // 非 JSON 错误体，沿用状态文案
  }
  return new ApiError(res.status, url, message);
}

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) throw await toError(res, url);
  return (await res.json()) as T;
}

function jsonBody(method: 'POST' | 'PUT', body: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  };
}

async function requestText(url: string, init: RequestInit = {}): Promise<string> {
  const res = await fetch(url, init);
  if (!res.ok) throw await toError(res, url);
  return res.text();
}

export const api = {
  listReverseImportSources: () => request<string[]>(API_ROUTES.reverseImportSources),
  previewReverseImport: (req: ReverseImportRequest) =>
    request<ReverseImportPreview>(API_ROUTES.reverseImportPreview, jsonBody('POST', req)),
  commitReverseImport: (req: ReverseImportCommitRequest) =>
    request<ReverseImportResult>(API_ROUTES.commitReverseImport, jsonBody('POST', req)),
  health: () => request<HealthResponse>(API_ROUTES.health),
  getProject: () => request<ProjectDocument>(API_ROUTES.project),
  listReverseImports: () => request<ReverseImportListItem[]>(API_ROUTES.reverseImports),
  getReverseImport: (id: string) => request<ReverseCrawlResult>(API_ROUTES.reverseImport(id)),
  saveProject: (project: ProjectDocument) =>
    request<ProjectDocument>(API_ROUTES.project, jsonBody('PUT', project)),
  getPage: (pageId: string) => request<PageDocument>(API_ROUTES.page(pageId)),
  savePage: (pageId: string, page: PageDocument, init: RequestInit = {}) =>
    request<PageDocument>(API_ROUTES.page(pageId), { ...jsonBody('PUT', page), ...init }),
  createPage: (req: CreatePageRequest) =>
    request<PageDocument>(API_ROUTES.pages, jsonBody('POST', req)),
  getHtmlBlock: (filename: string) => requestText(API_ROUTES.htmlBlock(filename)),
  saveHtmlBlock: (filename: string, html: string) =>
    requestText(API_ROUTES.htmlBlock(filename), {
      method: 'PUT',
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
      body: html,
    }),
  listSnapshots: (pageId: string) => request<SnapshotMeta[]>(API_ROUTES.snapshots(pageId)),
  saveSnapshot: (pageId: string, req: SaveSnapshotRequest) =>
    request<SnapshotMeta>(API_ROUTES.snapshots(pageId), jsonBody('POST', req)),
  restoreSnapshot: (pageId: string, snapshotId: string) =>
    request<PageDocument>(API_ROUTES.snapshotRestore(pageId, snapshotId), { method: 'POST' }),
};

export type WsStatus = 'connecting' | 'open' | 'closed';

export interface WsHandlers {
  onEvent: (event: WsEvent) => void;
  onStatus?: (status: WsStatus) => void;
}

export interface WsConnection {
  close(): void;
}

const RECONNECT_BASE_MS = 500;
const RECONNECT_MAX_MS = 8000;

export function resolveWsUrl(loc: Pick<Location, 'protocol' | 'host'> = location): string {
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}${WS_PATH}`;
}

export function connectWs(handlers: WsHandlers): WsConnection {
  const url = resolveWsUrl();
  let socket: WebSocket | null = null;
  let attempt = 0;
  let closed = false;
  let timer: number | undefined;

  const open = () => {
    if (closed) return;
    handlers.onStatus?.('connecting');
    const current = new WebSocket(url);
    socket = current;
    current.onopen = () => {
      attempt = 0;
      handlers.onStatus?.('open');
    };
    current.onmessage = (message) => {
      const event = parseWsEvent(message.data);
      if (event) handlers.onEvent(event);
    };
    current.onclose = () => {
      if (socket !== current) return;
      socket = null;
      if (closed) {
        handlers.onStatus?.('closed');
        return;
      }
      attempt += 1;
      const delay = Math.min(RECONNECT_BASE_MS * 2 ** (attempt - 1), RECONNECT_MAX_MS);
      timer = window.setTimeout(open, delay);
    };
  };

  open();

  return {
    close() {
      closed = true;
      if (timer !== undefined) window.clearTimeout(timer);
      socket?.close();
      socket = null;
      handlers.onStatus?.('closed');
    },
  };
}

export function parseWsEvent(data: unknown): WsEvent | null {
  if (typeof data !== 'string') return null;
  let raw: unknown;
  try {
    raw = JSON.parse(data);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || typeof (raw as { type?: unknown }).type !== 'string') return null;
  return raw as WsEvent;
}
