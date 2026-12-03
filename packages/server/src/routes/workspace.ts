import { createDefaultAppShell, createDefaultSiteTree } from '@fk/shared';
import type { AppShellSchema, ExcelAssetMeta, SiteTreeSchema } from '@fk/shared';
import { Router } from 'express';
import path from 'node:path';
import type { WorkspaceStorage } from '../storage.js';
import {
  excelAssetNameFromParam,
  parseAppShell,
  parseExcelAsset,
  parseSiteTree,
} from './validation.js';

const APP_SHELL_FILE = 'app-shell.json';
const SITE_TREE_FILE = 'site-tree.json';

const EXCEL_CONTENT_TYPES: Record<string, string> = {
  '.csv': 'text/csv; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

function excelContentType(name: string): string {
  return EXCEL_CONTENT_TYPES[path.extname(name).toLowerCase()] ?? 'application/octet-stream';
}

export function createWorkspaceRouter(storage: WorkspaceStorage): Router {
  const router = Router();

  router.get('/app-shell', async (_req, res) => {
    if (!(await storage.exists(APP_SHELL_FILE))) {
      res.json(createDefaultAppShell());
      return;
    }
    res.json(await storage.readJson<AppShellSchema>([APP_SHELL_FILE]));
  });

  router.put('/app-shell', async (req, res) => {
    const shell = parseAppShell(req.body);
    await storage.writeJson([APP_SHELL_FILE], shell);
    res.json(shell);
  });

  router.get('/site-tree', async (_req, res) => {
    if (!(await storage.exists(SITE_TREE_FILE))) {
      res.json(createDefaultSiteTree());
      return;
    }
    res.json(await storage.readJson<SiteTreeSchema>([SITE_TREE_FILE]));
  });

  router.put('/site-tree', async (req, res) => {
    const tree = parseSiteTree(req.body);
    await storage.writeJson([SITE_TREE_FILE], tree);
    res.json(tree);
  });

  router.post('/assets/excel', async (req, res) => {
    const asset = parseExcelAsset(req.body);
    const data = Buffer.from(asset.content, asset.encoding);
    await storage.writeBinary(['assets', 'excel', asset.name], data);
    const meta: ExcelAssetMeta = {
      name: asset.name,
      path: `assets/excel/${asset.name}`,
      size: data.byteLength,
      updatedAt: new Date().toISOString(),
    };
    res.status(201).json(meta);
  });

  router.get('/assets/excel/:name', async (req, res) => {
    const name = excelAssetNameFromParam(req.params.name);
    const data = await storage.readBinary(['assets', 'excel', name]);
    res.type(excelContentType(name)).send(data);
  });

  return router;
}
