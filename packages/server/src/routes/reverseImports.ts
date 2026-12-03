import { readdir } from 'node:fs/promises';
import {
  REVERSE_IMPORTS_DIR, reverseCrawlResultSchema, reverseImportIdSchema, summarizeReverseImport,
} from '@fk/shared';
import type { ReverseCrawlResult, ReverseImportListItem } from '@fk/shared';
import { Router } from 'express';
import { isErrno, StorageError } from '../storage.js';
import type { WorkspaceStorage } from '../storage.js';
import type { RealtimeBroadcast } from './index.js';

async function readDraft(storage: WorkspaceStorage, id: string): Promise<ReverseCrawlResult> {
  const result = reverseCrawlResultSchema.safeParse(await storage.readJson<unknown>([REVERSE_IMPORTS_DIR, `${id}.json`]));
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new StorageError('invalid_data', `逆向草案格式无效 ${id}（${issue.path.join('.')} ${issue.message}）`);
  }
  if (result.data.id !== id) throw new StorageError('invalid_data', '草案 ID 与文件名不一致');
  return result.data;
}

export function createReverseImportsRouter(storage: WorkspaceStorage, broadcast: RealtimeBroadcast): Router {
  const router = Router();
  const validateId = (value: string) => {
    const id = reverseImportIdSchema.safeParse(value);
    if (!id.success) throw new StorageError('invalid_path', '逆向草案 ID 无效');
    return id.data;
  };

  router.get('/', async (_req, res) => {
    const items: ReverseImportListItem[] = [];
    const entries = await readdir(storage.resolveSafe(REVERSE_IMPORTS_DIR), { withFileTypes: true }).catch((error) => {
      if (isErrno(error, ['ENOENT'])) return [];
      throw error;
    });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const id = reverseImportIdSchema.safeParse(entry.name.slice(0, -5));
      if (!id.success) continue;
      try {
        items.push(summarizeReverseImport(await readDraft(storage, id.data)));
      } catch (error) {
        if (!(error instanceof StorageError)) throw error;
      }
    }
    res.json(items.sort((a, b) => b.capturedAt.localeCompare(a.capturedAt) || a.id.localeCompare(b.id)));
  });

  router.get('/:id', async (req, res) => {
    res.json(await readDraft(storage, validateId(req.params.id)));
  });

  router.put('/:id', async (req, res) => {
    const id = validateId(req.params.id);
    const result = reverseCrawlResultSchema.safeParse(req.body);
    if (!result.success) {
      throw new StorageError('invalid_data', result.error.issues.map((issue) =>
        `${issue.path.join('.')} ${issue.message}`).slice(0, 5).join('；'));
    }
    if (result.data.id !== id) throw new StorageError('invalid_data', '草案 ID 与文件名不一致');
    await storage.writeJson([REVERSE_IMPORTS_DIR, `${id}.json`], result.data);
    broadcast({ type: 'reverse-imports:updated', importId: id, timestamp: Date.now() });
    res.json(result.data);
  });

  return router;
}
