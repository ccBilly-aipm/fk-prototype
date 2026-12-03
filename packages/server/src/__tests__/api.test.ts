import { API_ROUTES } from '@fk/shared';
import type { PageDocument, ProjectDocument, SnapshotMeta, WsEvent } from '@fk/shared';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startServer } from '../index.js';
import type { FkServer } from '../index.js';
import { resolveDefaultWorkspaceDir } from '../storage.js';

let server: FkServer;
let workspaceDir: string;

function createPage(title: string, id = 'demo-page'): PageDocument {
  return {
    id,
    title,
    breadcrumb: ['费用管理'],
    activeVariantId: 'v-a',
    variants: [{ id: 'v-a', name: '方案 A', blocks: [] }],
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const projectFixture: ProjectDocument = {
  name: '测试项目',
  pages: [{ id: 'demo-page', title: '演示页', path: 'pages/demo-page.json' }],
  menu: [
    {
      id: 'group-expense',
      label: '费用管理',
      items: [{ id: 'menu-demo', label: '演示页', pageId: 'demo-page' }],
    },
  ],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

async function writeWorkspaceFile(relativePath: string, content: string): Promise<void> {
  const absolute = path.join(workspaceDir, relativePath);
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, content, 'utf8');
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
  workspaceDir = await mkdtemp(path.join(os.tmpdir(), 'fk-server-test-'));
  await writeWorkspaceFile('project.json', JSON.stringify(projectFixture, null, 2));
  await writeWorkspaceFile('pages/demo-page.json', JSON.stringify(createPage('原始页面'), null, 2));
  await writeWorkspaceFile('html-blocks/custom-banner.html', '<div class="banner">原始 HTML 块</div>');
  server = await startServer({ workspaceDir, port: 0 });
});

afterAll(async () => {
  if (server) await server.close();
  await rm(workspaceDir, { recursive: true, force: true });
});

describe('GET /api/health', () => {
  it('返回 ok 与解析后的 workspaceDir', async () => {
    const res = await request(server.app).get(API_ROUTES.health).expect(200);
    expect(res.body.ok).toBe(true);
    expect(path.resolve(res.body.workspaceDir)).toBe(path.resolve(workspaceDir));
  });

  it('接受本机开发端口的跨域访问', async () => {
    const res = await request(server.app)
      .get(API_ROUTES.health)
      .set('Origin', 'http://localhost:5173')
      .expect(200);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('在 HTTP 和 WebSocket 入口拒绝非本机来源', async () => {
    expect(server.httpServer.address()).toMatchObject({ address: '127.0.0.1' });
    await request(server.app).get(API_ROUTES.health).set('Origin', 'https://external.example').expect(403);
    await request(server.app).get(API_ROUTES.health).set('Host', 'external.example').expect(403);
    const status = await new Promise<number>((resolve, reject) => {
      const socket = new WebSocket(`ws://127.0.0.1:${server.port}/ws`, {
        origin: 'https://external.example',
        handshakeTimeout: 1000,
      });
      socket.on('error', reject);
      socket.once('unexpected-response', (_request, response) => {
        response.resume();
        resolve(response.statusCode ?? 0);
      });
    });
    expect(status).toBe(403);
  });
});

describe('WORKSPACE_DIR 环境变量', () => {
  it('优先使用 WORKSPACE_DIR，未设置时回退到仓库内 workspace-demo', () => {
    expect(resolveDefaultWorkspaceDir({ WORKSPACE_DIR: path.join(os.tmpdir(), 'custom-ws') } as NodeJS.ProcessEnv)).toBe(
      path.resolve(os.tmpdir(), 'custom-ws'),
    );
    expect(resolveDefaultWorkspaceDir({} as NodeJS.ProcessEnv)).toContain('workspace-demo');
  });
});

describe('project 读写', () => {
  it('可以读取并更新 project.json', async () => {
    const before = await request(server.app).get(API_ROUTES.project).expect(200);
    expect(before.body.name).toBe('测试项目');

    const updated: ProjectDocument = {
      ...projectFixture,
      description: '更新后的项目描述',
      updatedAt: '2026-02-01T00:00:00.000Z',
    };
    const put = await request(server.app).put(API_ROUTES.project).send(updated).expect(200);
    expect(put.body.description).toBe('更新后的项目描述');

    const after = await request(server.app).get(API_ROUTES.project).expect(200);
    expect(after.body.description).toBe('更新后的项目描述');

    const onDisk = JSON.parse(await readFile(path.join(workspaceDir, 'project.json'), 'utf8')) as ProjectDocument;
    expect(onDisk.description).toBe('更新后的项目描述');
  });
});

describe('page 读写', () => {
  it('可以读取页面并原子写回修改', async () => {
    const before = await request(server.app).get(API_ROUTES.page('demo-page')).expect(200);
    expect(before.body.title).toBe('原始页面');

    const updated = createPage('修改后的标题');
    const put = await request(server.app).put(API_ROUTES.page('demo-page')).send(updated).expect(200);
    expect(put.body.title).toBe('修改后的标题');

    const after = await request(server.app).get(API_ROUTES.page('demo-page')).expect(200);
    expect(after.body.title).toBe('修改后的标题');

    const onDisk = JSON.parse(
      await readFile(path.join(workspaceDir, 'pages', 'demo-page.json'), 'utf8'),
    ) as PageDocument;
    expect(onDisk.title).toBe('修改后的标题');
  });

  it('pageId 与请求体 id 不一致时返回 400', async () => {
    await request(server.app)
      .put(API_ROUTES.page('demo-page'))
      .send(createPage('非法修改', 'other-page'))
      .expect(400);
  });

  it('页面不存在时返回 404', async () => {
    await request(server.app).get(API_ROUTES.page('missing-page')).expect(404);
  });
});

describe('POST /api/pages 新建页面', () => {
  it('创建页面文件并登记到 project.json', async () => {
    const res = await request(server.app)
      .post(API_ROUTES.pages)
      .send({ id: 'new-page', title: '新建页面', breadcrumb: ['费用管理'] })
      .expect(201);

    expect(res.body.id).toBe('new-page');
    expect(res.body.variants).toHaveLength(1);

    const onDisk = JSON.parse(
      await readFile(path.join(workspaceDir, 'pages', 'new-page.json'), 'utf8'),
    ) as PageDocument;
    expect(onDisk.title).toBe('新建页面');

    const project = await request(server.app).get(API_ROUTES.project).expect(200);
    expect(project.body.pages.some((meta: { id: string }) => meta.id === 'new-page')).toBe(true);
  });

  it('重复创建同一页面返回 409', async () => {
    await request(server.app).post(API_ROUTES.pages).send({ id: 'new-page', title: '重复页面' }).expect(409);
  });
});

describe('html-block 读写', () => {
  it('可以读取并写入自由 HTML 块', async () => {
    const before = await request(server.app).get(API_ROUTES.htmlBlock('custom-banner.html')).expect(200);
    expect(before.text).toContain('原始 HTML 块');

    const html = '<div class="fk-banner">新的自由 HTML 块</div>';
    const put = await request(server.app)
      .put(API_ROUTES.htmlBlock('custom-banner.html'))
      .set('Content-Type', 'text/html; charset=utf-8')
      .send(html)
      .expect(200);
    expect(put.text).toBe(html);

    const after = await request(server.app).get(API_ROUTES.htmlBlock('custom-banner.html')).expect(200);
    expect(after.text).toBe(html);

    const onDisk = await readFile(path.join(workspaceDir, 'html-blocks', 'custom-banner.html'), 'utf8');
    expect(onDisk).toBe(html);
  });

  it('非 .html 文件名返回 400', async () => {
    await request(server.app).get(API_ROUTES.htmlBlock('custom-banner.txt')).expect(400);
  });
});

describe('snapshot 保存与恢复', () => {
  it('保存快照 → 修改页面 → 恢复快照后内容还原', async () => {
    const baseline = createPage('快照基线');
    await request(server.app).put(API_ROUTES.page('demo-page')).send(baseline).expect(200);

    const saved = await request(server.app)
      .post(API_ROUTES.snapshots('demo-page'))
      .send({ name: '基线 v1', note: '初始状态' })
      .expect(201);
    const meta = saved.body as SnapshotMeta;
    expect(meta.id).toMatch(/^snap-/);
    expect(meta.name).toBe('基线 v1');

    const list = await request(server.app).get(API_ROUTES.snapshots('demo-page')).expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].id).toBe(meta.id);

    await request(server.app).put(API_ROUTES.page('demo-page')).send(createPage('已修改')).expect(200);
    const modified = await request(server.app).get(API_ROUTES.page('demo-page')).expect(200);
    expect(modified.body.title).toBe('已修改');

    const restored = await request(server.app)
      .post(API_ROUTES.snapshotRestore('demo-page', meta.id))
      .expect(200);
    expect(restored.body.title).toBe('快照基线');
    expect(restored.body.variants[0].name).toBe('方案 A');

    const after = await request(server.app).get(API_ROUTES.page('demo-page')).expect(200);
    expect(after.body.title).toBe('快照基线');

    const onDisk = JSON.parse(
      await readFile(path.join(workspaceDir, 'pages', 'demo-page.json'), 'utf8'),
    ) as PageDocument;
    expect(onDisk.title).toBe('快照基线');
  });

  it('不存在的快照恢复返回 404', async () => {
    await request(server.app).post(API_ROUTES.snapshotRestore('demo-page', 'snap-missing')).expect(404);
  });
});

describe('路径安全', () => {
  it('拦截页面路径穿越', async () => {
    await request(server.app).get('/api/pages/..%2F..%2Fpackage.json').expect(400);
    await request(server.app).put('/api/pages/..%2F..%2Fpackage.json').send(createPage('攻击', '..')).expect(400);
  });

  it('拦截自由 HTML 块路径穿越', async () => {
    await request(server.app).get('/api/html-blocks/..%2F..%2Fevil.html').expect(400);
  });

  it('拦截新建页面中的非法 id', async () => {
    await request(server.app).post(API_ROUTES.pages).send({ id: '../evil', title: '非法页面' }).expect(400);
  });
});

describe('WebSocket 热刷新', () => {
  it('外部修改 pages/*.json 广播 page:changed', async () => {
    const socket = await connectWs();
    try {
      const eventPromise = waitForWsEvent(
        socket,
        (event) => event.type === 'page:changed' && event.pageId === 'external-page',
      );
      await writeWorkspaceFile('pages/external-page.json', JSON.stringify(createPage('外部页面', 'external-page'), null, 2));
      const event = await eventPromise;
      expect(event.type).toBe('page:changed');
      expect(event.timestamp).toBeGreaterThan(0);
    } finally {
      socket.close();
    }
  });

  it('外部修改 html-blocks/*.html 广播 html-block:changed', async () => {
    const socket = await connectWs();
    try {
      const eventPromise = waitForWsEvent(
        socket,
        (event) => event.type === 'html-block:changed' && event.filename === 'external-block.html',
      );
      await writeWorkspaceFile('html-blocks/external-block.html', '<div>外部 HTML 块</div>');
      await eventPromise;
    } finally {
      socket.close();
    }
  });

  it('外部修改 project.json 广播 project:changed', async () => {
    const socket = await connectWs();
    try {
      const eventPromise = waitForWsEvent(socket, (event) => event.type === 'project:changed');
      await writeWorkspaceFile(
        'project.json',
        JSON.stringify({ ...projectFixture, updatedAt: new Date().toISOString() }, null, 2),
      );
      await eventPromise;
    } finally {
      socket.close();
    }
  });

  it('本服务自身 API 写入不会触发 WS 广播（防回环）', async () => {
    const socket = await connectWs();
    const events: WsEvent[] = [];
    socket.on('message', (raw: WebSocket.RawData) => {
      try {
        events.push(JSON.parse(raw.toString()) as WsEvent);
      } catch {
        // 忽略非 JSON 消息
      }
    });
    try {
      await request(server.app).put(API_ROUTES.page('demo-page')).send(createPage('自身写入')).expect(200);
      await delay(800);
      expect(events.filter((event) => event.type === 'page:changed' && event.pageId === 'demo-page')).toHaveLength(0);
    } finally {
      socket.close();
    }
  });
});
