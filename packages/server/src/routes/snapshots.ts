import type { PageDocument, SnapshotMeta } from '@fk/shared';
import { Router } from 'express';
import { readdir } from 'node:fs/promises';
import { assertSafeSegment, isErrno, StorageError } from '../storage.js';
import type { WorkspaceStorage } from '../storage.js';
import { isRecord, pageIdFromParam, parseSaveSnapshot } from './validation.js';

const SNAPSHOTS_DIR = '.snapshots';

export interface SnapshotFile {
  meta: SnapshotMeta;
  page: PageDocument;
}

export function createSnapshotMeta(pageId: string, name: string, note?: string): SnapshotMeta {
  const meta: SnapshotMeta = {
    id: `snap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    pageId,
    name,
    createdAt: new Date().toISOString(),
  };
  if (note) meta.note = note;
  return meta;
}

export async function savePageSnapshot(
  storage: WorkspaceStorage,
  pageId: string,
  page: PageDocument,
  name: string,
  note?: string,
): Promise<SnapshotMeta> {
  const meta = createSnapshotMeta(pageId, name, note);
  const file: SnapshotFile = { meta, page };
  await storage.writeJson([SNAPSHOTS_DIR, pageId, `${meta.id}.json`], file);
  return meta;
}

export function createSnapshotsRouter(storage: WorkspaceStorage): Router {
  const router = Router();

  router.get('/:pageId', async (req, res) => {
    const pageId = pageIdFromParam(req.params.pageId);
    res.json(await listSnapshots(storage, pageId));
  });

  router.post('/:pageId', async (req, res) => {
    const pageId = pageIdFromParam(req.params.pageId);
    const request = parseSaveSnapshot(req.body);
    const page = await storage.readJson<PageDocument>(['pages', `${pageId}.json`]);
    const meta = await savePageSnapshot(storage, pageId, page, request.name, request.note);
    res.status(201).json(meta);
  });

  router.post('/:pageId/:snapshotId/restore', async (req, res) => {
    const pageId = pageIdFromParam(req.params.pageId);
    const snapshotId = assertSafeSegment(req.params.snapshotId, 'snapshotId');
    const snapshot = await storage.readJson<SnapshotFile>([SNAPSHOTS_DIR, pageId, `${snapshotId}.json`]);
    if (!isRecord(snapshot) || !isRecord(snapshot.page)) {
      throw new StorageError('invalid_data', `快照文件已损坏：${snapshotId}`);
    }
    const restored: PageDocument = {
      ...snapshot.page,
      id: pageId,
      updatedAt: new Date().toISOString(),
    };
    await storage.writeJson(['pages', `${pageId}.json`], restored);
    res.json(restored);
  });

  return router;
}

async function listSnapshots(storage: WorkspaceStorage, pageId: string): Promise<SnapshotMeta[]> {
  const dir = storage.resolveSafe(SNAPSHOTS_DIR, pageId);
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch (error) {
    if (isErrno(error, ['ENOENT', 'ENOTDIR'])) return [];
    throw error;
  }

  const metas: SnapshotMeta[] = [];
  for (const entry of entries) {
    if (entry.startsWith('.') || !entry.endsWith('.json')) continue;
    try {
      const file = await storage.readJson<SnapshotFile>([SNAPSHOTS_DIR, pageId, entry]);
      if (
        isRecord(file) &&
        isRecord(file.meta) &&
        typeof file.meta.id === 'string' &&
        typeof file.meta.name === 'string' &&
        typeof file.meta.createdAt === 'string'
      ) {
        metas.push(file.meta);
      }
    } catch {
      // 跳过损坏的快照文件
    }
  }
  return metas.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
