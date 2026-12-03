import { API_ROUTES, REVERSE_IMPORTS_DIR } from '@fk/shared';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { WebSocket } from 'ws';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { startServer } from '../index.js';
import type { FkServer } from '../index.js';
import { crawlHtml } from '../reverse/crawl.js';

let dir: string;
let server: FkServer;
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'fk-r21-api-'));
  server = await startServer({ workspaceDir: dir, port: 0, webDistDir: false });
});
afterEach(async () => {
  await server.close();
  await rm(dir, { recursive: true, force: true });
});

async function draft() {
  const file = path.join(dir, 'index.html');
  await writeFile(file, '<h1>草案页面</h1>');
  return crawlHtml(file, { id: 'test-draft' });
}

it('lists, reads and saves validated snapshots on disk, ignoring broken and mismatched files', async () => {
  const api = request(server.app);
  expect((await api.get(API_ROUTES.reverseImports)).body).toEqual([]);
  expect((await api.get(API_ROUTES.reverseImport('missing'))).status).toBe(404);
  const snapshot = await draft();
  const url = API_ROUTES.reverseImport(snapshot.id);
  expect((await api.put(url).send({ ...snapshot, id: 'wrong' })).status).toBe(400);
  expect((await api.put(url).send({ ...snapshot, pages: [] })).status).toBe(400);
  expect((await api.put(url).send(snapshot)).status).toBe(200);
  expect(JSON.parse(await readFile(path.join(dir, REVERSE_IMPORTS_DIR, 'test-draft.json'), 'utf8'))).toEqual(snapshot);
  await writeFile(path.join(dir, REVERSE_IMPORTS_DIR, 'broken.json'), '{');
  await writeFile(path.join(dir, REVERSE_IMPORTS_DIR, 'different.json'), JSON.stringify(snapshot));
  expect((await api.get(API_ROUTES.reverseImports)).body).toMatchObject([{ id: snapshot.id, pageCount: 1 }]);
  expect((await api.get(url)).body).toEqual(snapshot);
});

it('broadcasts an externally generated reverse draft and exposes it through REST', async () => {
  const socket = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
  try {
    await new Promise<void>((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
    });
    const snapshot = await draft();
    const event = new Promise<unknown>((resolve) => socket.once('message', (message) => resolve(JSON.parse(message.toString()))));
    await writeFile(path.join(dir, REVERSE_IMPORTS_DIR, 'test-draft.json'), JSON.stringify(snapshot));
    await expect(event).resolves.toMatchObject({ type: 'reverse-imports:updated', importId: snapshot.id });
    expect((await request(server.app).get(API_ROUTES.reverseImport(snapshot.id))).body).toEqual(snapshot);
  } finally {
    socket.terminate();
  }
});
