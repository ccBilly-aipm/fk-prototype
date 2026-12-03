import { API_ROUTES, createBlock } from '@fk/shared';
import type {
  CherryPickMergeResponse,
  ExplorationBatchSchema,
  ExplorationListItem,
  PageDocument,
  SnapshotMeta,
  WsEvent,
} from '@fk/shared';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startServer } from '../index.js';
import type { FkServer } from '../index.js';

let server: FkServer;
let workspaceDir: string;

function blockOf(
  type: Parameters<typeof createBlock>[0],
  id: string,
  props?: Record<string, unknown>,
) {
  const block = createBlock(type, props);
  block.id = id;
  return block;
}

function batchPayload() {
  return {
    id: 'exp-test',
    title: '首页数据概览区探索',
    prompt: '想加一块数据概览区，既看总量也能下钻明细',
    targetPageId: 'demo-page',
    variants: [
      { variantId: 'v1', label: '方案 A · 紧凑数据流', blocks: [blockOf('KpiGroup', 'v1-kpi'), blockOf('DataTable', 'v1-table')] },
      { variantId: 'v2', label: '方案 B · 卡片看板', blocks: [blockOf('StatusTabs', 'v2-tabs'), blockOf('FilterBar', 'v2-filter')] },
      { variantId: 'v3', label: '方案 C · 任务驱动', blocks: [blockOf('FormSection', 'v3-form')] },
    ],
  };
}

function pageFixture(): PageDocument {
  const container = blockOf('GridContainer', 'container-1');
  container.children = [blockOf('KpiGroup', 'container-child')];
  return {
    id: 'demo-page',
    title: '演示页面',
    breadcrumb: [],
    activeVariantId: 'v-a',
    variants: [
      {
        id: 'v-a',
        name: '方案 A',
        blocks: [
          blockOf('PageHeader', 'page-header'),
          container,
          blockOf('DataTable', 'page-table'),
          blockOf('FreeHtmlBlock', 'slot-marker'),
        ],
      },
    ],
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

async function writeWorkspaceFile(relativePath: string, content: string): Promise<void> {
  const absolute = path.join(workspaceDir, relativePath);
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, content, 'utf8');
}

async function resetPage(): Promise<void> {
  await request(server.app).put(API_ROUTES.page('demo-page')).send(pageFixture()).expect(200);
}

async function connectWs(): Promise<WebSocket> {
  const socket = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
  await new Promise<void>((resolve, reject) => {
    socket.once('open', () => resolve());
    socket.once('error', (error) => reject(error));
  });
  return socket;
}

function waitForWsEvent(
  socket: WebSocket,
  predicate: (event: WsEvent) => boolean,
  timeoutMs = 5000,
): Promise<WsEvent> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('message', onMessage);
      reject(new Error('等待 WebSocket 事件超时'));
    }, timeoutMs);
    const onMessage = (raw: WebSocket.RawData) => {
      let event: WsEvent;
      try {
        event = JSON.parse(raw.toString()) as WsEvent;
      } catch {
        return;
      }
      if (!predicate(event)) return;
      clearTimeout(timer);
      socket.off('message', onMessage);
      resolve(event);
    };
    socket.on('message', onMessage);
  });
}

beforeAll(async () => {
  workspaceDir = await mkdtemp(path.join(os.tmpdir(), 'fk-explorations-test-'));
  await writeWorkspaceFile('pages/demo-page.json', JSON.stringify(pageFixture(), null, 2));
  server = await startServer({ workspaceDir, port: 0 });
});

afterAll(async () => {
  if (server) await server.close();
  await rm(workspaceDir, { recursive: true, force: true });
});

describe('探索批次 CRUD', () => {
  it('POST 创建探索批次并落盘，重复 id 返回 409', async () => {
    const res = await request(server.app)
      .post(API_ROUTES.explorations)
      .send(batchPayload())
      .expect(201);
    const batch = res.body as ExplorationBatchSchema;
    expect(batch.id).toBe('exp-test');
    expect(batch.variants).toHaveLength(3);
    expect(batch.variants[0]!.blocks[0]!.id).toBe('v1-kpi');
    expect(batch.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const onDisk = JSON.parse(
      await readFile(path.join(workspaceDir, 'explorations', 'exp-test.json'), 'utf8'),
    ) as ExplorationBatchSchema;
    expect(onDisk.variants[1]!.label).toContain('卡片看板');

    await request(server.app).post(API_ROUTES.explorations).send(batchPayload()).expect(409);
  });

  it('GET 列表返回方案数与模块统计', async () => {
    const res = await request(server.app).get(API_ROUTES.explorations).expect(200);
    const item = (res.body as ExplorationListItem[]).find((entry) => entry.id === 'exp-test');
    expect(item).toBeDefined();
    expect(item!.variantCount).toBe(3);
    expect(item!.blockCount).toBe(5);
  });

  it('拒绝空方案列表与非法积木', async () => {
    await request(server.app)
      .post(API_ROUTES.explorations)
      .send({ ...batchPayload(), id: 'exp-bad', variants: [] })
      .expect(400);
    await request(server.app)
      .post(API_ROUTES.explorations)
      .send({
        ...batchPayload(),
        id: 'exp-bad',
        variants: [{ variantId: 'v1', label: '坏方案', blocks: [{ id: 'x', type: 'Bad', props: {} }] }],
      })
      .expect(400);
  });
});

describe('跨方案 Cherry-pick 拼装', () => {
  it('append 模式按 picks.order 合并并自动保存合入前快照', async () => {
    await resetPage();
    const socket = await connectWs();
    try {
      const eventPromise = waitForWsEvent(
        socket,
        (event) => event.type === 'page:changed' && event.pageId === 'demo-page',
      );
      const res = await request(server.app)
        .post(API_ROUTES.explorationMerge('exp-test'))
        .send({
          batchId: 'exp-test',
          targetPageId: 'demo-page',
          insertMode: 'append',
          picks: [
            { variantId: 'v2', blockId: 'v2-filter', order: 2 },
            { variantId: 'v1', blockId: 'v1-kpi', order: 1 },
          ],
        })
        .expect(200);
      const body = res.body as CherryPickMergeResponse;
      expect(body.batchId).toBe('exp-test');
      expect(body.mergedBlockCount).toBe(2);
      expect(body.snapshot.id).toMatch(/^snap-/);
      expect(body.snapshot.name).toContain('合入前快照');

      const blocks = body.page.variants[0]!.blocks;
      expect(blocks).toHaveLength(6);
      expect(blocks[4]!.type).toBe('KpiGroup');
      expect(blocks[5]!.type).toBe('FilterBar');
      expect(blocks[4]!.id).not.toBe('v1-kpi');

      await eventPromise;

      const snapshots = await request(server.app)
        .get(API_ROUTES.snapshots('demo-page'))
        .expect(200);
      const metas = snapshots.body as SnapshotMeta[];
      const saved = metas.find((meta) => meta.id === body.snapshot.id);
      expect(saved).toBeDefined();

      const snapshotFile = JSON.parse(
        await readFile(
          path.join(workspaceDir, '.snapshots', 'demo-page', `${body.snapshot.id}.json`),
          'utf8',
        ),
      ) as { meta: SnapshotMeta; page: PageDocument };
      expect(snapshotFile.page.variants[0]!.blocks).toHaveLength(4);

      const onDisk = JSON.parse(
        await readFile(path.join(workspaceDir, 'pages', 'demo-page.json'), 'utf8'),
      ) as PageDocument;
      expect(onDisk.variants[0]!.blocks).toHaveLength(6);
    } finally {
      socket.close();
    }
  });

  it('指定 targetContainerId 时追加为容器子积木', async () => {
    await resetPage();
    const res = await request(server.app)
      .post(API_ROUTES.explorationMerge('exp-test'))
      .send({
        batchId: 'exp-test',
        targetPageId: 'demo-page',
        targetContainerId: 'container-1',
        insertMode: 'append',
        picks: [{ variantId: 'v1', blockId: 'v1-table', order: 1 }],
      })
      .expect(200);
    const body = res.body as CherryPickMergeResponse;
    const container = body.page.variants[0]!.blocks[1]!;
    expect(container.id).toBe('container-1');
    expect(container.children).toHaveLength(2);
    expect(container.children![1]!.type).toBe('DataTable');
  });

  it('replace-slot 模式原位替换占位模块', async () => {
    await resetPage();
    const res = await request(server.app)
      .post(API_ROUTES.explorationMerge('exp-test'))
      .send({
        batchId: 'exp-test',
        targetPageId: 'demo-page',
        targetContainerId: 'slot-marker',
        insertMode: 'replace-slot',
        picks: [
          { variantId: 'v1', blockId: 'v1-kpi', order: 1 },
          { variantId: 'v1', blockId: 'v1-table', order: 2 },
        ],
      })
      .expect(200);
    const blocks = (res.body as CherryPickMergeResponse).page.variants[0]!.blocks;
    expect(blocks).toHaveLength(5);
    expect(blocks.slice(-2).map((block) => block.type)).toEqual(['KpiGroup', 'DataTable']);
  });

  it('replace-page 模式整体替换方案积木', async () => {
    await resetPage();
    const res = await request(server.app)
      .post(API_ROUTES.explorationMerge('exp-test'))
      .send({
        batchId: 'exp-test',
        targetPageId: 'demo-page',
        insertMode: 'replace-page',
        picks: [{ variantId: 'v3', blockId: 'v3-form', order: 1 }],
      })
      .expect(200);
    const blocks = (res.body as CherryPickMergeResponse).page.variants[0]!.blocks;
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.type).toBe('FormSection');
  });
});

describe('拼装异常处理', () => {
  it('批次不存在返回 404，batchId 不一致返回 400', async () => {
    await request(server.app)
      .post(API_ROUTES.explorationMerge('exp-missing'))
      .send({
        batchId: 'exp-missing',
        targetPageId: 'demo-page',
        insertMode: 'append',
        picks: [{ variantId: 'v1', blockId: 'v1-kpi', order: 1 }],
      })
      .expect(404);

    await request(server.app)
      .post(API_ROUTES.explorationMerge('exp-test'))
      .send({
        batchId: 'exp-other',
        targetPageId: 'demo-page',
        insertMode: 'append',
        picks: [{ variantId: 'v1', blockId: 'v1-kpi', order: 1 }],
      })
      .expect(400);
  });

  it('目标容器不存在返回 404，模块不存在或重复勾选返回 400', async () => {
    await resetPage();
    await request(server.app)
      .post(API_ROUTES.explorationMerge('exp-test'))
      .send({
        batchId: 'exp-test',
        targetPageId: 'demo-page',
        targetContainerId: 'missing-container',
        insertMode: 'append',
        picks: [{ variantId: 'v1', blockId: 'v1-kpi', order: 1 }],
      })
      .expect(404);

    await request(server.app)
      .post(API_ROUTES.explorationMerge('exp-test'))
      .send({
        batchId: 'exp-test',
        targetPageId: 'demo-page',
        insertMode: 'append',
        picks: [{ variantId: 'v1', blockId: 'missing-block', order: 1 }],
      })
      .expect(400);

    await request(server.app)
      .post(API_ROUTES.explorationMerge('exp-test'))
      .send({
        batchId: 'exp-test',
        targetPageId: 'demo-page',
        insertMode: 'append',
        picks: [
          { variantId: 'v1', blockId: 'v1-kpi', order: 1 },
          { variantId: 'v1', blockId: 'v1-kpi', order: 2 },
        ],
      })
      .expect(400);
  });

  it('空 picks 与非法 insertMode 返回 400，路径穿越被拦截', async () => {
    await request(server.app)
      .post(API_ROUTES.explorationMerge('exp-test'))
      .send({ batchId: 'exp-test', targetPageId: 'demo-page', insertMode: 'append', picks: [] })
      .expect(400);

    await request(server.app)
      .post(API_ROUTES.explorationMerge('exp-test'))
      .send({
        batchId: 'exp-test',
        targetPageId: 'demo-page',
        insertMode: 'sideways',
        picks: [{ variantId: 'v1', blockId: 'v1-kpi', order: 1 }],
      })
      .expect(400);

    await request(server.app)
      .post('/api/explorations/..%2F..%2Fpackage.json/merge')
      .send({
        batchId: '..',
        targetPageId: 'demo-page',
        insertMode: 'append',
        picks: [{ variantId: 'v1', blockId: 'v1-kpi', order: 1 }],
      })
      .expect(400);
  });
});

describe('探索批次热刷新', () => {
  it('外部写入 explorations/*.json 广播 explorations:updated', async () => {
    const socket = await connectWs();
    try {
      const eventPromise = waitForWsEvent(
        socket,
        (event) => event.type === 'explorations:updated' && event.batchId === 'exp-external',
      );
      await writeWorkspaceFile(
        'explorations/exp-external.json',
        JSON.stringify({ ...batchPayload(), id: 'exp-external' }, null, 2),
      );
      await eventPromise;
    } finally {
      socket.close();
    }
  });
});

describe('删除探索批次', () => {
  it('DELETE 后文件移除且列表不再包含，再次删除返回 404', async () => {
    await request(server.app).delete(API_ROUTES.exploration('exp-test')).expect(200);

    const list = await request(server.app).get(API_ROUTES.explorations).expect(200);
    expect((list.body as ExplorationListItem[]).some((entry) => entry.id === 'exp-test')).toBe(false);

    await request(server.app).delete(API_ROUTES.exploration('exp-test')).expect(404);
  });
});
