import type { ProjectDocument } from '@fk/shared';
import { Router } from 'express';
import type { WorkspaceStorage } from '../storage.js';
import { parseProject } from './validation.js';

export function createProjectRouter(storage: WorkspaceStorage): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const project = await storage.readJson<ProjectDocument>(['project.json']);
    res.json(project);
  });

  router.put('/', async (req, res) => {
    const project = parseProject(req.body);
    await storage.writeJson(['project.json'], project);
    res.json(project);
  });

  return router;
}
