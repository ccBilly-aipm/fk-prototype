import { createPageDocument } from '@fk/shared';
import type { PageDocument, ProjectDocument } from '@fk/shared';
import { Router } from 'express';
import { StorageError } from '../storage.js';
import type { WorkspaceStorage } from '../storage.js';
import { pageIdFromParam, parseCreatePage, parsePage } from './validation.js';

export function createPagesRouter(storage: WorkspaceStorage): Router {
  const router = Router();

  router.get('/:pageId', async (req, res) => {
    const pageId = pageIdFromParam(req.params.pageId);
    const page = await storage.readJson<PageDocument>(['pages', `${pageId}.json`]);
    res.json(page);
  });

  router.put('/:pageId', async (req, res) => {
    const pageId = pageIdFromParam(req.params.pageId);
    const page = parsePage(req.body, pageId);
    await storage.writeJson(['pages', `${pageId}.json`], page);
    res.json(page);
  });

  router.post('/', async (req, res) => {
    const input = parseCreatePage(req.body);
    const segments = ['pages', `${input.id}.json`];
    if (await storage.exists(...segments)) {
      throw new StorageError('conflict', `页面已存在：${input.id}`);
    }
    const page = createPageDocument(input);
    await storage.writeJson(segments, page);
    await registerPageInProject(storage, page);
    res.status(201).json(page);
  });

  return router;
}

async function registerPageInProject(storage: WorkspaceStorage, page: PageDocument): Promise<void> {
  if (!(await storage.exists('project.json'))) return;
  let project: ProjectDocument;
  try {
    project = await storage.readJson<ProjectDocument>(['project.json']);
  } catch {
    return;
  }
  if (!Array.isArray(project.pages) || project.pages.some((meta) => meta.id === page.id)) return;
  project.pages.push({ id: page.id, title: page.title, path: `pages/${page.id}.json` });
  project.updatedAt = new Date().toISOString();
  await storage.writeJson(['project.json'], project);
}
