import {
  createExplorationBatch,
  ExplorationMergeError,
  explorationBatchSchema,
  mergeCherryPicksIntoPage,
  summarizeExploration,
} from '@fk/shared';
import type {
  CherryPickMergeResponse,
  ExplorationBatchSchema,
  ExplorationListItem,
  PageDocument,
  WsEvent,
} from '@fk/shared';
import { Router } from 'express';
import { readdir } from 'node:fs/promises';
import { isErrno, StorageError } from '../storage.js';
import type { WorkspaceStorage } from '../storage.js';
import { savePageSnapshot } from './snapshots.js';
import {
  explorationIdFromParam,
  pageIdFromParam,
  parseCherryPickMerge,
  parseCreateExploration,
  parseExplorationBatch,
} from './validation.js';

const EXPLORATIONS_DIR = 'explorations';

export function createExplorationsRouter(
  storage: WorkspaceStorage,
  broadcast: (event: WsEvent) => void = () => {},
): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    res.json(await listExplorations(storage));
  });

  router.post('/', async (req, res) => {
    const input = parseCreateExploration(req.body);
    const batch = createExplorationBatch(input);
    const segments = [EXPLORATIONS_DIR, `${batch.id}.json`];
    if (await storage.exists(...segments)) {
      throw new StorageError('conflict', `探索批次已存在：${batch.id}`);
    }
    await storage.writeJson(segments, batch);
    broadcast({ type: 'explorations:updated', batchId: batch.id, timestamp: Date.now() });
    res.status(201).json(batch);
  });

  router.delete('/:explorationId', async (req, res) => {
    const batchId = explorationIdFromParam(req.params.explorationId);
    await storage.remove([EXPLORATIONS_DIR, `${batchId}.json`]);
    broadcast({ type: 'explorations:updated', batchId, timestamp: Date.now() });
    res.json({ ok: true, id: batchId });
  });

  router.post('/:explorationId/merge', async (req, res) => {
    const batchId = explorationIdFromParam(req.params.explorationId);
    const request = parseCherryPickMerge(req.body);
    if (request.batchId !== batchId) {
      throw new StorageError(
        'invalid_data',
        `batchId（${request.batchId}）与路径参数（${batchId}）不一致`,
      );
    }
    const pageId = pageIdFromParam(request.targetPageId);

    const batch: ExplorationBatchSchema = parseExplorationBatch(
      await storage.readJson<unknown>([EXPLORATIONS_DIR, `${batchId}.json`]),
    );
    const page = await storage.readJson<PageDocument>(['pages', `${pageId}.json`]);

    let merged;
    try {
      merged = mergeCherryPicksIntoPage(page, batch, request);
    } catch (error) {
      if (error instanceof ExplorationMergeError) {
        throw new StorageError('invalid_data', `跨方案拼装失败：${error.message}`);
      }
      throw error;
    }
    if (!merged) {
      throw new StorageError(
        'not_found',
        request.targetContainerId
          ? `目标容器不存在：${request.targetContainerId}`
          : `目标页面没有可合入的方案：${pageId}`,
      );
    }

    const snapshot = await savePageSnapshot(
      storage,
      pageId,
      page,
      `合入前快照 · ${batch.title}`,
      `探索批次 ${batchId} 自动快照（${request.insertMode}，${request.picks.length} 个模块）`,
    );
    await storage.writeJson(['pages', `${pageId}.json`], merged.page);
    broadcast({ type: 'page:changed', pageId, timestamp: Date.now() });

    const body: CherryPickMergeResponse = {
      batchId,
      page: merged.page,
      snapshot,
      mergedBlockCount: merged.blocks.length,
    };
    res.json(body);
  });

  return router;
}

async function listExplorations(storage: WorkspaceStorage): Promise<ExplorationListItem[]> {
  const dir = storage.resolveSafe(EXPLORATIONS_DIR);
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch (error) {
    if (isErrno(error, ['ENOENT', 'ENOTDIR'])) return [];
    throw error;
  }

  const items: ExplorationListItem[] = [];
  for (const entry of entries) {
    if (entry.startsWith('.') || !entry.endsWith('.json')) continue;
    try {
      const parsed = explorationBatchSchema.safeParse(
        await storage.readJson<unknown>([EXPLORATIONS_DIR, entry]),
      );
      if (!parsed.success) continue;
      items.push(summarizeExploration(parsed.data));
    } catch {
      // 跳过损坏的探索批次文件
    }
  }
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
