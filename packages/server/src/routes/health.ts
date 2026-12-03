import type { HealthResponse } from '@fk/shared';
import { Router } from 'express';
import type { WorkspaceStorage } from '../storage.js';

export function createHealthRouter(storage: WorkspaceStorage): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const body: HealthResponse = { ok: true, workspaceDir: storage.workspaceDir };
    res.json(body);
  });

  return router;
}
