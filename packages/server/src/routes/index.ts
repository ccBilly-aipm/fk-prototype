import type { WsEvent } from '@fk/shared';
import { Router } from 'express';
import type { WorkspaceStorage } from '../storage.js';
import { createExplorationsRouter } from './explorations.js';
import { createHealthRouter } from './health.js';
import { createHtmlBlocksRouter } from './htmlBlocks.js';
import { createPagesRouter } from './pages.js';
import { createProjectRouter } from './project.js';
import { createSnapshotsRouter } from './snapshots.js';
import { createTemplatesRouter } from './templates.js';
import { createWorkspaceRouter } from './workspace.js';
import { createReverseImportsRouter } from './reverseImports.js';
import { createReverseImportRouter } from './reverseImport.js';

export type RealtimeBroadcast = (event: WsEvent) => void;

export function createApiRouter(
  storage: WorkspaceStorage,
  broadcast: RealtimeBroadcast = () => {},
): Router {
  const router = Router();
  let writes = Promise.resolve();
  // An import writes several workspace files. Serialize it with writes from the same server.
  router.use(async (req, res, next) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) || req.path === '/reverse-import/preview') {
      next();
      return;
    }
    const previous = writes;
    let release!: () => void;
    writes = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    if (res.destroyed) { release(); return; }
    res.once('finish', release);
    res.once('close', release);
    next();
  });
  router.use('/health', createHealthRouter(storage));
  router.use('/project', createProjectRouter(storage));
  router.use('/pages', createPagesRouter(storage));
  router.use('/html-blocks', createHtmlBlocksRouter(storage));
  router.use('/snapshots', createSnapshotsRouter(storage));
  router.use('/workspace', createWorkspaceRouter(storage));
  router.use('/templates', createTemplatesRouter(storage, broadcast));
  router.use('/explorations', createExplorationsRouter(storage, broadcast));
  router.use('/reverse-imports', createReverseImportsRouter(storage, broadcast));
  router.use('/reverse-import', createReverseImportRouter(storage, broadcast));
  return router;
}
