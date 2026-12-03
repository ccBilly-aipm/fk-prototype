import { API_ROUTES, createBlock } from '@fk/shared';
import type {
  ApplyTemplateResponse,
  PageDocument,
  TemplateListItem,
  TemplateSchema,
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

function collectBlocks() {
  const header = createBlock('PageHeader', { title: '客户列表' });
  header.id = 'tpl-header';
  const filter = createBlock('FilterBar');
  filter.id = 'tpl-filter';
  const table = createBlock('DataTable');
  table.id = 'tpl-table';
  return { header, filter, table };
}

function templatePayload() {
  const { header, filter, table } = collectBlocks();
  return {
    id: 'tpl-test',
    name: '测试列表模板',
    description: '用于单测的模板',
    category: 'page-skeleton' as const,
    tags: ['test'],
    blocks: [header, filter, table],
    slots: [{ id: 'slot-1', label: 'KPI 区', insertIndex: 1 }],
  };
}

function pageFixture(blocks = defaultPageBlocks()): PageDocument {
  return {
    id: 'demo-page',
    title: '演示页面',
    breadcrumb: [],
    activeVariantId: 'v-a',
    variants: [{ id: 'v-a', name: '方案 A', blocks }],
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function defaultPageBlocks() {
  const header = createBlock('PageHeader', { title: '页面原有标题' });
  header.id = 'page-header';
  const table = createBlock('DataTable');
  table.id = 'page-table';
  return [header, table];
}

async function writeWorkspaceFile(relativePath: string, content: string): Promise<void> {
  const absolute = path.join(workspaceDir, relativePath);
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, content, 'utf8');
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
  workspaceDir = await mkdtemp(path.join(os.tmpdir(), 'fk-templates-test-'));
  await writeWorkspaceFile('pages/demo-page.json', JSON.stringify(pageFixture(), null, 2));
  server = await startServer({ workspaceDir, port: 0 });
});

afterAll(async () => {
  if (server) await server.close();
  await rm(workspaceDir, { recursive: true, force: true });
});

describe('模板 CRUD', () => {
  it('POST 创建模板并原子落盘，重复 id 返回 409', async () => {
    const res = await request(server.app)
      .post(API_ROUTES.templates)
      .send(templatePayload())
      .expect(201);
    const template = res.body as TemplateSchema;
    expect(template.id).toBe('tpl-test');
    expect(template.name).toBe('测试列表模板');
    expect(template.blocks).toHaveLength(3);
    expect(template.blocks[0]!.id).not.toBe('tpl-header');
    expect(template.createdAt).toBe(template.updatedAt);

    const onDisk = JSON.parse(
      await readFile(path.join(workspaceDir, 'templates', 'tpl-test.json'), 'utf8'),
    ) as TemplateSchema;
    expect(onDisk.slots?.[0]?.id).toBe('slot-1');

    await request(server.app).post(API_ROUTES.templates).send(templatePayload()).expect(409);
  });

  it('GET 列表返回完整结构与统计字段', async () => {
    const res = await request(server.app).get(API_ROUTES.templates).expect(200);
    const list = res.body as TemplateListItem[];
    const item = list.find((entry) => entry.id === 'tpl-test');
    expect(item).toBeDefined();
    expect(item!.blockCount).toBe(3);
    expect(item!.slotCount).toBe(1);
    expect(item!.category).toBe('page-skeleton');
  });

  it('PUT 更新模板字段并保留 createdAt', async () => {
    const before = await request(server.app).get(API_ROUTES.templates).expect(200);
    const original = (before.body as TemplateListItem[]).find((entry) => entry.id === 'tpl-test')!;

    const renamed = createBlock('StatusTabs');
    renamed.id = 'tpl-tabs';
    const res = await request(server.app)
      .put(API_ROUTES.template('tpl-test'))
      .send({ name: '重命名模板', tags: ['crm', 'list'], blocks: [renamed] })
      .expect(200);
    const updated = res.body as TemplateSchema;
    expect(updated.name).toBe('重命名模板');
    expect(updated.tags).toEqual(['crm', 'list']);
    expect(updated.blocks).toHaveLength(1);
    expect(updated.createdAt).toBe(original.createdAt);
    expect(updated.slots).toHaveLength(1);
  });

  it('拒绝非法模板数据', async () => {
    await request(server.app)
      .post(API_ROUTES.templates)
      .send({ name: '', category: 'page-skeleton', blocks: [] })
      .expect(400);
    await request(server.app)
      .post(API_ROUTES.templates)
      .send({ name: '坏模板', category: 'unknown', blocks: [] })
      .expect(400);
    await request(server.app)
      .put(API_ROUTES.template('tpl-test'))
      .send({ blocks: [{ id: 'x', type: 'Bad', props: {} }] })
      .expect(400);
  });
});

describe('套用模板到页面', () => {
  it('append 模式按 insertIndex 插入并重生成全部 block.id', async () => {
    const socket = await connectWs();
    try {
      const eventPromise = waitForWsEvent(
        socket,
        (event) => event.type === 'page:changed' && event.pageId === 'demo-page',
      );
      const res = await request(server.app)
        .post(API_ROUTES.templateApply('tpl-test'))
        .send({ pageId: 'demo-page', mode: 'append', insertIndex: 1 })
        .expect(200);
      const body = res.body as ApplyTemplateResponse;
      expect(body.templateId).toBe('tpl-test');
      expect(body.insertedBlockCount).toBe(1);

      const blocks = body.page.variants[0]!.blocks;
      expect(blocks).toHaveLength(3);
      expect(blocks[0]!.id).toBe('page-header');
      expect(blocks[1]!.id).not.toBe('tpl-tabs');
      expect(blocks[1]!.type).toBe('StatusTabs');
      expect(blocks[2]!.id).toBe('page-table');

      await eventPromise;

      const onDisk = JSON.parse(
        await readFile(path.join(workspaceDir, 'pages', 'demo-page.json'), 'utf8'),
      ) as PageDocument;
      expect(onDisk.variants[0]!.blocks[1]!.type).toBe('StatusTabs');
    } finally {
      socket.close();
    }
  });

  it('replace 模式替换整个方案积木', async () => {
    const res = await request(server.app)
      .post(API_ROUTES.templateApply('tpl-test'))
      .send({ pageId: 'demo-page', mode: 'replace' })
      .expect(200);
    const body = res.body as ApplyTemplateResponse;
    expect(body.page.variants[0]!.blocks).toHaveLength(1);
    expect(body.page.variants[0]!.blocks[0]!.type).toBe('StatusTabs');
  });

  it('append 缺省追加到末尾，targetVariantId 不存在时返回 400', async () => {
    await request(server.app)
      .put(API_ROUTES.page('demo-page'))
      .send(pageFixture())
      .expect(200);

    const res = await request(server.app)
      .post(API_ROUTES.templateApply('tpl-test'))
      .send({ pageId: 'demo-page', mode: 'append' })
      .expect(200);
    expect((res.body as ApplyTemplateResponse).page.variants[0]!.blocks.at(-1)!.type).toBe('StatusTabs');

    await request(server.app)
      .post(API_ROUTES.templateApply('tpl-test'))
      .send({ pageId: 'demo-page', mode: 'append', targetVariantId: 'v-missing' })
      .expect(400);
  });

  it('模板或页面不存在时返回 404，非法请求返回 400', async () => {
    await request(server.app)
      .post(API_ROUTES.templateApply('tpl-missing'))
      .send({ pageId: 'demo-page', mode: 'append' })
      .expect(404);
    await request(server.app)
      .post(API_ROUTES.templateApply('tpl-test'))
      .send({ pageId: 'missing-page', mode: 'append' })
      .expect(404);
    await request(server.app)
      .post(API_ROUTES.templateApply('tpl-test'))
      .send({ pageId: 'demo-page', mode: 'merge' })
      .expect(400);
  });

  it('拦截模板 id 路径穿越', async () => {
    await request(server.app)
      .post('/api/templates/..%2F..%2Fpackage.json/apply')
      .send({ pageId: 'demo-page', mode: 'append' })
      .expect(400);
  });
});

describe('会话级模板热刷新', () => {
  it('外部写入 templates/*.json 广播 templates:updated', async () => {
    const socket = await connectWs();
    try {
      const eventPromise = waitForWsEvent(
        socket,
        (event) => event.type === 'templates:updated' && event.templateId === 'tpl-external',
      );
      await writeWorkspaceFile(
        'templates/tpl-external.json',
        JSON.stringify(
          {
            ...templatePayload(),
            id: 'tpl-external',
            name: '外部模板',
          },
          null,
          2,
        ),
      );
      await eventPromise;
    } finally {
      socket.close();
    }
  });

  it('API 写入模板同样广播 templates:updated', async () => {
    const socket = await connectWs();
    try {
      const eventPromise = waitForWsEvent(
        socket,
        (event) => event.type === 'templates:updated' && event.templateId === 'tpl-api-event',
      );
      await request(server.app)
        .post(API_ROUTES.templates)
        .send({ ...templatePayload(), id: 'tpl-api-event', name: 'API 模板' })
        .expect(201);
      await eventPromise;
    } finally {
      socket.close();
    }
  });
});

describe('删除模板', () => {
  it('DELETE 后文件移除，再次删除返回 404', async () => {
    await request(server.app).delete(API_ROUTES.template('tpl-test')).expect(200);

    const list = await request(server.app).get(API_ROUTES.templates).expect(200);
    expect((list.body as TemplateListItem[]).some((entry) => entry.id === 'tpl-test')).toBe(false);

    await request(server.app).delete(API_ROUTES.template('tpl-test')).expect(404);
  });
});
