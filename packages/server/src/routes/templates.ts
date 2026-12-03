import {
  createTemplate,
  countBlocks,
  instantiateTemplateBlocks,
  summarizeTemplate,
  templateSchema,
} from '@fk/shared';
import type {
  ApplyTemplateResponse,
  BlockNode,
  PageDocument,
  TemplateListItem,
  TemplateSchema,
  WsEvent,
} from '@fk/shared';
import { Router } from 'express';
import { readdir } from 'node:fs/promises';
import { isErrno, StorageError } from '../storage.js';
import type { WorkspaceStorage } from '../storage.js';
import { pageIdFromParam, parseApplyTemplate, parseCreateTemplate, parseUpdateTemplate, templateIdFromParam } from './validation.js';

const TEMPLATES_DIR = 'templates';

export function createTemplatesRouter(
  storage: WorkspaceStorage,
  broadcast: (event: WsEvent) => void = () => {},
): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    res.json(await listTemplates(storage));
  });

  router.post('/', async (req, res) => {
    const input = parseCreateTemplate(req.body);
    const template = createTemplate(input);
    const segments = [TEMPLATES_DIR, `${template.id}.json`];
    if (await storage.exists(...segments)) {
      throw new StorageError('conflict', `模板已存在：${template.id}`);
    }
    await storage.writeJson(segments, template);
    broadcast({ type: 'templates:updated', templateId: template.id, timestamp: Date.now() });
    res.status(201).json(template);
  });

  router.put('/:templateId', async (req, res) => {
    const templateId = templateIdFromParam(req.params.templateId);
    const patch = parseUpdateTemplate(req.body);
    const segments = [TEMPLATES_DIR, `${templateId}.json`];
    const existing = await storage.readJson<TemplateSchema>(segments);
    const updated: TemplateSchema = {
      ...existing,
      ...patch,
      id: templateId,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };
    await storage.writeJson(segments, updated);
    broadcast({ type: 'templates:updated', templateId, timestamp: Date.now() });
    res.json(updated);
  });

  router.delete('/:templateId', async (req, res) => {
    const templateId = templateIdFromParam(req.params.templateId);
    await storage.remove([TEMPLATES_DIR, `${templateId}.json`]);
    broadcast({ type: 'templates:updated', templateId, timestamp: Date.now() });
    res.json({ ok: true, id: templateId });
  });

  router.post('/:templateId/apply', async (req, res) => {
    const templateId = templateIdFromParam(req.params.templateId);
    const request = parseApplyTemplate(req.body);
    const pageId = pageIdFromParam(request.pageId);
    const [template, page] = await Promise.all([
      storage.readJson<TemplateSchema>([TEMPLATES_DIR, `${templateId}.json`]),
      storage.readJson<PageDocument>(['pages', `${pageId}.json`]),
    ]);

    const variant = request.targetVariantId
      ? page.variants.find((item) => item.id === request.targetVariantId)
      : (page.variants.find((item) => item.id === page.activeVariantId) ?? page.variants[0]);
    if (!variant) {
      throw new StorageError(
        'invalid_data',
        request.targetVariantId
          ? `页面 ${pageId} 不存在方案：${request.targetVariantId}`
          : `页面 ${pageId} 没有可套用的方案`,
      );
    }

    const inserted = instantiateTemplateBlocks(template.blocks);
    let blocks: BlockNode[];
    if (request.mode === 'replace') {
      blocks = inserted;
    } else {
      const at =
        request.insertIndex === undefined
          ? variant.blocks.length
          : Math.max(0, Math.min(request.insertIndex, variant.blocks.length));
      blocks = [...variant.blocks.slice(0, at), ...inserted, ...variant.blocks.slice(at)];
    }

    const nextPage: PageDocument = {
      ...page,
      id: pageId,
      variants: page.variants.map((item) => (item.id === variant.id ? { ...item, blocks } : item)),
      updatedAt: new Date().toISOString(),
    };
    await storage.writeJson(['pages', `${pageId}.json`], nextPage);
    broadcast({ type: 'page:changed', pageId, timestamp: Date.now() });

    const body: ApplyTemplateResponse = {
      templateId,
      page: nextPage,
      insertedBlockCount: countBlocks(inserted),
    };
    res.json(body);
  });

  return router;
}

async function listTemplates(storage: WorkspaceStorage): Promise<TemplateListItem[]> {
  const dir = storage.resolveSafe(TEMPLATES_DIR);
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch (error) {
    if (isErrno(error, ['ENOENT', 'ENOTDIR'])) return [];
    throw error;
  }

  const items: TemplateListItem[] = [];
  for (const entry of entries) {
    if (entry.startsWith('.') || !entry.endsWith('.json')) continue;
    try {
      const parsed = templateSchema.safeParse(await storage.readJson<unknown>([TEMPLATES_DIR, entry]));
      if (!parsed.success) continue;
      items.push(summarizeTemplate(parsed.data));
    } catch {
      // 跳过损坏的模板文件
    }
  }
  return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
