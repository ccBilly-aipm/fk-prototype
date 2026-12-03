import { SERVER_PORT, WS_PATH } from '@fk/shared';
import type { WsEvent } from '@fk/shared';
import cors from 'cors';
import express from 'express';
import type { ErrorRequestHandler, Express } from 'express';
import { existsSync } from 'node:fs';
import http from 'node:http';
import type { IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { createApiRouter } from './routes/index.js';
import { resolveDefaultWorkspaceDir, StorageError, WorkspaceStorage } from './storage.js';
import { startWatcher } from './watcher.js';
import type { WatcherHandle } from './watcher.js';

export const WORKSPACE_DIR = resolveDefaultWorkspaceDir();
export const DEFAULT_WEB_DIST_DIR = fileURLToPath(new URL('../../web/dist', import.meta.url));
const LOOPBACK_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;
const LOOPBACK_ORIGIN = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;

function isLocalRequest({ host, origin }: IncomingHttpHeaders): boolean {
  return !!host && LOOPBACK_HOST.test(host) && (origin === undefined || LOOPBACK_ORIGIN.test(origin));
}

export interface CreateAppOptions {
  webDistDir?: string | false;
}

export function createApp(
  storage: WorkspaceStorage,
  broadcast: (event: WsEvent) => void = () => {},
  options: CreateAppOptions = {},
): Express {
  const app = express();
  app.use((req, res, next) => {
    if (isLocalRequest(req.headers)) {
      next();
      return;
    }
    res.status(403).json({ error: 'local_only', message: '工作台仅接受本机请求' });
  });
  app.use(cors({ origin: true }));
  app.use(express.json({ limit: '10mb' }));

  app.use('/api', createApiRouter(storage, broadcast));
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'not_found', message: '接口不存在' });
  });

  const webDistDir = options.webDistDir === false ? null : (options.webDistDir ?? DEFAULT_WEB_DIST_DIR);
  const indexHtmlPath = webDistDir ? path.join(webDistDir, 'index.html') : null;
  if (webDistDir && indexHtmlPath && existsSync(indexHtmlPath)) {
    app.use(
      express.static(webDistDir, {
        index: 'index.html',
        setHeaders(res, filePath) {
          if (path.basename(filePath) === 'index.html') {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.use((req, res, next) => {
      if (
        (req.method !== 'GET' && req.method !== 'HEAD') ||
        req.path.startsWith('/api') ||
        path.extname(req.path) !== ''
      ) {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtmlPath);
    });
  }

  app.use(errorHandler);

  return app;
}

const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof StorageError) {
    res.status(error.status).json({ error: error.code, message: error.message });
    return;
  }
  if (isBodyParseError(error)) {
    res.status(400).json({ error: 'invalid_json', message: '请求体不是合法 JSON' });
    return;
  }
  console.error('[fk-server] 未处理错误', error);
  res.status(500).json({
    error: 'internal_error',
    message: error instanceof Error ? error.message : '服务内部错误',
  });
};

function isBodyParseError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'type' in error &&
    (error as { type?: unknown }).type === 'entity.parse.failed'
  );
}

export interface FkServerOptions {
  workspaceDir?: string;
  port?: number;
  host?: string;
  debounceMs?: number;
  selfWriteWindowMs?: number;
  webDistDir?: string | false;
}

export interface FkServer {
  app: Express;
  storage: WorkspaceStorage;
  httpServer: http.Server;
  wss: WebSocketServer;
  watcher: WatcherHandle;
  port: number;
  close(): Promise<void>;
}

export async function startServer(options: FkServerOptions = {}): Promise<FkServer> {
  const storage = new WorkspaceStorage(options.workspaceDir ?? resolveDefaultWorkspaceDir());
  await storage.ensureDirs();

  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', (socket) => {
    socket.on('error', (error) => console.warn('[fk-server] WebSocket 连接错误', error.message));
  });

  const broadcast = (event: WsEvent) => {
    const payload = JSON.stringify(event);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) client.send(payload);
    }
  };

  const app = createApp(storage, broadcast, { webDistDir: options.webDistDir });
  const httpServer = http.createServer(app);

  httpServer.on('upgrade', (request, socket, head) => {
    if (!isLocalRequest(request.headers)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    let pathname: string;
    try {
      pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname !== WS_PATH) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (client) => {
      wss.emit('connection', client, request);
    });
  });

  const watcher = await startWatcher({
    storage,
    onEvent: broadcast,
    debounceMs: options.debounceMs,
    selfWriteWindowMs: options.selfWriteWindowMs,
  });

  const requestedPort = options.port ?? Number(process.env.PORT ?? SERVER_PORT);
  try {
    await new Promise<void>((resolve, reject) => {
      const onError = (error: Error) => {
        httpServer.off('listening', onListening);
        reject(error);
      };
      const onListening = () => {
        httpServer.off('error', onError);
        resolve();
      };
      httpServer.once('error', onError);
      httpServer.once('listening', onListening);
      httpServer.listen(requestedPort, options.host ?? '127.0.0.1');
    });
  } catch (error) {
    await watcher.close();
    await new Promise<void>((resolve) => wss.close(() => resolve()));
    throw error;
  }

  const address = httpServer.address() as AddressInfo | null;
  const port = address ? address.port : requestedPort;

  return {
    app,
    storage,
    httpServer,
    wss,
    watcher,
    port,
    async close() {
      await watcher.close();
      for (const client of wss.clients) client.terminate();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      httpServer.closeAllConnections?.();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    },
  };
}

export const app = createApp(new WorkspaceStorage(WORKSPACE_DIR));

const isMain =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1]!)).href;

if (isMain) {
  startServer({ workspaceDir: WORKSPACE_DIR })
    .then((server) => {
      console.log(`[fk-server] http://127.0.0.1:${server.port}  workspace=${server.storage.workspaceDir}`);
    })
    .catch((error) => {
      console.error('[fk-server] 启动失败', error);
      process.exitCode = 1;
    });
}
