import { API_ROUTES } from '@fk/shared';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, createApp } from './index';
import { WorkspaceStorage } from './storage';

describe('GET /api/health', () => {
  it('returns ok with the resolved workspace dir', async () => {
    const res = await request(app).get(API_ROUTES.health).expect(200);
    expect(res.body.ok).toBe(true);
    expect(typeof res.body.workspaceDir).toBe('string');
    expect(res.body.workspaceDir.length).toBeGreaterThan(0);
  });
});

describe('static web hosting', () => {
  it('serves built web assets and SPA fallback while keeping /api 404 as JSON', async () => {
    const distDir = await mkdtemp(path.join(os.tmpdir(), 'fk-web-dist-'));
    try {
      await writeFile(path.join(distDir, 'index.html'), '<!doctype html><title>fk-test</title>', 'utf8');
      await writeFile(path.join(distDir, 'app.js'), 'console.log("ok");', 'utf8');

      const staticApp = createApp(new WorkspaceStorage(distDir), undefined, { webDistDir: distDir });

      const rootRes = await request(staticApp).get('/').expect(200);
      expect(rootRes.text).toContain('<title>fk-test</title>');

      const assetRes = await request(staticApp).get('/app.js').expect(200);
      expect(assetRes.text).toContain('console.log("ok")');

      const fallbackRes = await request(staticApp).get('/workspace/demo').expect(200);
      expect(fallbackRes.text).toContain('<title>fk-test</title>');

      await request(staticApp).get('/assets/missing.js').expect(404);

      const apiNotFound = await request(staticApp).get('/api/does-not-exist').expect(404);
      expect(apiNotFound.body.error).toBe('not_found');
    } finally {
      await rm(distDir, { recursive: true, force: true });
    }
  });
});
