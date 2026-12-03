import { watch } from 'chokidar';
import type { FSWatcher } from 'chokidar';
import path from 'node:path';
import type { WsEvent } from '@fk/shared';
import { REVERSE_IMPORTS_DIR, reverseImportIdSchema } from '@fk/shared';
import type { WorkspaceStorage } from './storage.js';

const DEFAULT_DEBOUNCE_MS = 150;
const DEFAULT_SELF_WRITE_WINDOW_MS = 500;

export interface WatcherOptions {
  storage: WorkspaceStorage;
  onEvent: (event: WsEvent) => void;
  debounceMs?: number;
  selfWriteWindowMs?: number;
}

export interface WatcherHandle {
  readonly watcher: FSWatcher;
  close(): Promise<void>;
}

export async function startWatcher(options: WatcherOptions): Promise<WatcherHandle> {
  const { storage, onEvent } = options;
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const selfWriteWindowMs = options.selfWriteWindowMs ?? DEFAULT_SELF_WRITE_WINDOW_MS;
  const root = storage.workspaceDir;
  await storage.ensureDirs();

  const watcher = watch(
    [
      path.join(root, 'project.json'),
      path.join(root, 'app-shell.json'),
      path.join(root, 'site-tree.json'),
      path.join(root, 'pages'),
      path.join(root, 'html-blocks'),
      path.join(root, 'templates'),
      path.join(root, 'explorations'),
      path.join(root, REVERSE_IMPORTS_DIR),
    ],
    {
      ignoreInitial: true,
      depth: 1,
      atomic: 100,
      awaitWriteFinish: { stabilityThreshold: 100, pollInterval: 20 },
      ignored: (candidate) => {
        const name = path.basename(candidate.toString());
        return name.startsWith('.fk-tmp-') || name === '.gitkeep';
      },
    },
  );

  const pending = new Map<string, WsEvent>();
  let flushTimer: NodeJS.Timeout | undefined;
  let ready = false;
  let closed = false;

  const flush = () => {
    flushTimer = undefined;
    if (closed) return;
    const events = [...pending.values()];
    pending.clear();
    for (const event of events) {
      try {
        onEvent(event);
      } catch (error) {
        console.error('[fk-server] WebSocket 广播失败', error);
      }
    }
  };

  const scheduleFlush = () => {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, debounceMs);
    flushTimer.unref?.();
  };

  const handle = (absolutePath: string) => {
    if (!ready || closed) return;
    const absolute = path.resolve(absolutePath);
    if (storage.isRecentSelfWrite(absolute, selfWriteWindowMs)) return;
    const event = toEvent(root, absolute);
    if (!event) return;
    pending.set(eventKey(event), event);
    scheduleFlush();
  };

  watcher.on('add', handle);
  watcher.on('change', handle);
  watcher.on('unlink', handle);
  watcher.on('error', (error) => console.error('[fk-server] 文件监听错误', error));

  await new Promise<void>((resolve) => {
    watcher.once('ready', () => {
      ready = true;
      resolve();
    });
  });

  return {
    watcher,
    async close() {
      closed = true;
      if (flushTimer) clearTimeout(flushTimer);
      pending.clear();
      await watcher.close();
    },
  };
}

function eventKey(event: WsEvent): string {
  switch (event.type) {
    case 'page:changed':
      return `page:${event.pageId}`;
    case 'html-block:changed':
      return `html:${event.filename}`;
    case 'project:changed':
      return 'project';
    case 'app-shell:updated':
      return 'app-shell';
    case 'site-tree:updated':
      return 'site-tree';
    case 'templates:updated':
      return event.templateId ? `template:${event.templateId}` : 'templates';
    case 'explorations:updated':
      return event.batchId ? `exploration:${event.batchId}` : 'explorations';
    case 'reverse-imports:updated':
      return `reverse-import:${event.importId}`;
  }
}

function toEvent(root: string, absolutePath: string): WsEvent | null {
  const relative = path.relative(root, absolutePath);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return null;

  const parts = relative.split(/[\\/]+/);
  const timestamp = Date.now();
  if (parts.length === 1) {
    switch (parts[0]) {
      case 'project.json':
        return { type: 'project:changed', timestamp };
      case 'app-shell.json':
        return { type: 'app-shell:updated', timestamp };
      case 'site-tree.json':
        return { type: 'site-tree:updated', timestamp };
      default:
        return null;
    }
  }
  if (parts.length !== 2) return null;

  const [dir, filename] = parts;
  if (dir === 'pages') {
    if (!filename.endsWith('.json') || filename.startsWith('.')) return null;
    return { type: 'page:changed', pageId: filename.slice(0, -'.json'.length), timestamp };
  }
  if (dir === 'html-blocks') {
    if (!filename.toLowerCase().endsWith('.html') || filename.startsWith('.')) return null;
    return { type: 'html-block:changed', filename, timestamp };
  }
  if (dir === 'templates') {
    if (!filename.endsWith('.json') || filename.startsWith('.')) return null;
    return {
      type: 'templates:updated',
      templateId: filename.slice(0, -'.json'.length),
      timestamp,
    };
  }
  if (dir === 'explorations') {
    if (!filename.endsWith('.json') || filename.startsWith('.')) return null;
    return {
      type: 'explorations:updated',
      batchId: filename.slice(0, -'.json'.length),
      timestamp,
    };
  }
  if (dir === REVERSE_IMPORTS_DIR && filename.endsWith('.json')) {
    const id = reverseImportIdSchema.safeParse(filename.slice(0, -5));
    if (id.success) return { type: 'reverse-imports:updated', importId: id.data, timestamp };
  }
  return null;
}
