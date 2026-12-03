import { Router } from 'express';
import express from 'express';
import { StorageError } from '../storage.js';
import type { WorkspaceStorage } from '../storage.js';
import { htmlFilenameFromParam } from './validation.js';

const HTML_CONTENT_TYPE = 'text/html; charset=utf-8';

export function createHtmlBlocksRouter(storage: WorkspaceStorage): Router {
  const router = Router();

  router.get('/:filename', async (req, res) => {
    const filename = htmlFilenameFromParam(req.params.filename);
    const content = await storage.readText(['html-blocks', filename]);
    res.type(HTML_CONTENT_TYPE).send(content);
  });

  router.put('/:filename', express.text({ type: () => true, limit: '10mb' }), async (req, res) => {
    const filename = htmlFilenameFromParam(req.params.filename);
    if (typeof req.body !== 'string') {
      throw new StorageError('invalid_data', '自由 HTML 块请求体必须是文本');
    }
    await storage.writeText(['html-blocks', filename], req.body);
    res.type(HTML_CONTENT_TYPE).send(req.body);
  });

  return router;
}
