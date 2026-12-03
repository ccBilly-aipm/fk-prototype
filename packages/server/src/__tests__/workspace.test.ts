import { API_ROUTES, createDefaultAppShell, createDefaultSiteTree } from '@fk/shared';
import type { AppShellSchema, ExcelAssetMeta, SiteTreeSchema, WsEvent } from '@fk/shared';
import { readFileSync, statSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startServer } from '../index.js';
import type { FkServer } from '../index.js';
import { parseAppShell, parseSiteTree } from '../routes/validation.js';

let server: FkServer;
let workspaceDir: string;

function sampleShell(): AppShellSchema {
  const shell = createDefaultAppShell();
  shell.header.title = '书车调度原型';
  shell.header.actions = [{ id: 'hd-export', label: '导出 Excel', actionId: 'act-export-excel' }];
  shell.sidebar.items = [
    { id: 'nav-claim', label: '车辆与线路', pageId: 'account-claim', badge: '7' },
    {
      id: 'nav-control',
      label: '账号归属管控',
      pageId: 'account-control',
      children: [{ id: 'nav-audit', label: '归属审计', pageId: 'account-control' }],
    },
  ];
  shell.pageOverrides['account-claim'] = { headerTitle: '车辆与线路', activeNavId: 'nav-claim' };
  return shell;
}

function sampleTree(): SiteTreeSchema {
  const tree = createDefaultSiteTree();
  tree.nodes[0]!.children = [
    {
      id: 'site-nav-claim',
      kind: 'nav',
      label: '车辆与线路',
      refId: 'nav-claim',
      children: [{ id: 'site-page-claim', kind: 'page', label: '车辆与线路', refId: 'account-claim' }],
    },
  ];
  tree.interactions = [
    {
      id: 'rule-nav-claim',
      sourceNodeId: 'site-nav-claim',
      trigger: 'click',
      action: 'navigate-page',
      targetNodeId: 'site-page-claim',
      payload: { pageId: 'account-claim' },
    },
    {
      id: 'rule-export',
      sourceNodeId: 'site-page-claim',
      trigger: 'click',
      action: 'download-excel',
      payload: { templateAssetPath: 'assets/excel/route-plan.csv', fileName: '分摊明细.xlsx' },
    },
  ];
  return tree;
}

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
  workspaceDir = await mkdtemp(path.join(os.tmpdir(), 'fk-workspace-test-'));
  server = await startServer({ workspaceDir, port: 0 });
});

afterAll(async () => {
  if (server) await server.close();
  await rm(workspaceDir, { recursive: true, force: true });
});

describe('workspace-demo 示例数据契约', () => {
  const demoDir = fileURLToPath(new URL('../../../../workspace-demo/', import.meta.url));

  function readDemoJson(relativePath: string): unknown {
    return JSON.parse(readFileSync(path.join(demoDir, relativePath), 'utf8')) as unknown;
  }

  function collectNodeIds(nodes: SiteTreeSchema['nodes'], ids: string[] = []): string[] {
    for (const node of nodes) {
      ids.push(node.id);
      if (node.children) collectNodeIds(node.children, ids);
    }
    return ids;
  }

  it('app-shell.json 通过校验，侧边栏菜单均指向真实页面', () => {
    const shell = parseAppShell(readDemoJson('app-shell.json'));
    const project = readDemoJson('project.json') as { pages: Array<{ id: string }> };
    const pageIds = new Set(project.pages.map((page) => page.id));

    expect(shell.sidebar.items.length).toBeGreaterThanOrEqual(2);
    expect(shell.pageOverrides['dispatch']?.activeNavId).toBe('nav-dispatch');

    const walk = (items: typeof shell.sidebar.items): void => {
      for (const item of items) {
        expect(pageIds.has(item.pageId)).toBe(true);
        if (item.children) walk(item.children);
      }
    };
    walk(shell.sidebar.items);
  });

  it('site-tree.json 通过校验，交互规则引用的节点与页面均存在', () => {
    const tree = parseSiteTree(readDemoJson('site-tree.json'));
    const project = readDemoJson('project.json') as { pages: Array<{ id: string }> };
    const pageIds = new Set(project.pages.map((page) => page.id));
    const nodeIdList = collectNodeIds(tree.nodes);
    const nodeIds = new Set(nodeIdList);

    expect(tree.interactions.length).toBeGreaterThanOrEqual(6);
    expect(nodeIds.size).toBe(nodeIdList.length);
    expect(new Set(tree.interactions.map((rule) => rule.action))).toEqual(
      new Set(['navigate-page', 'switch-tab', 'open-modal', 'open-drawer', 'show-tooltip', 'download-excel']),
    );
    expect(new Set(tree.interactions.map((rule) => rule.trigger))).toEqual(
      new Set(['click', 'hover', 'change']),
    );

    for (const rule of tree.interactions) {
      expect(nodeIds.has(rule.sourceNodeId)).toBe(true);
      if (rule.targetNodeId) expect(nodeIds.has(rule.targetNodeId)).toBe(true);
      if (rule.payload?.pageId) expect(pageIds.has(rule.payload.pageId)).toBe(true);
    }
  });

  it('Excel 示例资产存在', () => {
    expect(statSync(path.join(demoDir, 'assets', 'excel', 'route-plan.csv')).isFile()).toBe(true);
    const styles = readDemoJson('assets/excel/route-plan-columns.json') as { columns: unknown[] };
    expect(styles.columns.length).toBeGreaterThan(0);
  });
});

describe('assets 目录初始化', () => {
  it('启动时创建 assets/excel 目录', async () => {
    const info = await stat(path.join(workspaceDir, 'assets', 'excel'));
    expect(info.isDirectory()).toBe(true);
  });
});

describe('app-shell 读写', () => {
  it('文件不存在时返回默认壳层且不落盘', async () => {
    const res = await request(server.app).get(API_ROUTES.appShell).expect(200);
    expect(res.body).toEqual(createDefaultAppShell());
    await expect(stat(path.join(workspaceDir, 'app-shell.json'))).rejects.toThrow();
  });

  it('PUT 后 GET 与磁盘内容一致', async () => {
    const shell = sampleShell();
    const put = await request(server.app).put(API_ROUTES.appShell).send(shell).expect(200);
    expect(put.body.header.title).toBe('书车调度原型');

    const after = await request(server.app).get(API_ROUTES.appShell).expect(200);
    expect(after.body).toEqual(shell);

    const onDisk = JSON.parse(await readFile(path.join(workspaceDir, 'app-shell.json'), 'utf8')) as AppShellSchema;
    expect(onDisk.pageOverrides['account-claim']?.activeNavId).toBe('nav-claim');
    expect(onDisk.sidebar.items[1]?.children?.[0]?.id).toBe('nav-audit');
  });

  it('结构不合法的壳层数据返回 400', async () => {
    await request(server.app)
      .put(API_ROUTES.appShell)
      .send({ viewport: { preset: '1440x900', width: 1440, height: 900 }, header: {}, sidebar: {}, contentSlot: {} })
      .expect(400);
  });
});

describe('site-tree 读写', () => {
  it('文件不存在时返回默认站点树', async () => {
    const res = await request(server.app).get(API_ROUTES.siteTree).expect(200);
    expect(res.body).toEqual(createDefaultSiteTree());
  });

  it('PUT 后 GET 与磁盘内容一致', async () => {
    const tree = sampleTree();
    await request(server.app).put(API_ROUTES.siteTree).send(tree).expect(200);

    const after = await request(server.app).get(API_ROUTES.siteTree).expect(200);
    expect(after.body.interactions).toHaveLength(2);
    expect(after.body.interactions[0].action).toBe('navigate-page');

    const onDisk = JSON.parse(await readFile(path.join(workspaceDir, 'site-tree.json'), 'utf8')) as SiteTreeSchema;
    expect(onDisk.nodes[0]?.children?.[0]?.refId).toBe('nav-claim');
    expect(onDisk.interactions[1]?.payload?.templateAssetPath).toBe(
      'assets/excel/route-plan.csv',
    );
  });

  it('非法 trigger/action 返回 400', async () => {
    const tree = sampleTree();
    tree.interactions = [
      {
        id: 'rule-bad',
        sourceNodeId: 'site-nav-claim',
        trigger: 'click',
        action: 'explode' as never,
      },
    ];
    await request(server.app).put(API_ROUTES.siteTree).send(tree).expect(400);
  });
});

describe('Excel 资产读写', () => {
  const csvContent = '班次名称,服务片区,金额\n河岸分站服务车,河岸片区,420\n';

  it('POST 文本 CSV 后可按原样 GET 并落盘', async () => {
    const res = await request(server.app)
      .post(API_ROUTES.excelAssets)
      .send({ name: 'route-plan.csv', content: csvContent })
      .expect(201);
    const meta = res.body as ExcelAssetMeta;
    expect(meta.name).toBe('route-plan.csv');
    expect(meta.path).toBe('assets/excel/route-plan.csv');
    expect(meta.size).toBe(Buffer.byteLength(csvContent, 'utf8'));
    expect(meta.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const download = await request(server.app)
      .get(API_ROUTES.excelAsset('route-plan.csv'))
      .expect(200);
    expect(download.headers['content-type']).toContain('text/csv');
    expect(download.text).toBe(csvContent);

    const onDisk = await readFile(
      path.join(workspaceDir, 'assets', 'excel', 'route-plan.csv'),
      'utf8',
    );
    expect(onDisk).toBe(csvContent);
  });

  it('支持 base64 编码写入二进制 XLSX 样本', async () => {
    const binary = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0xff]);
    await request(server.app)
      .post(API_ROUTES.excelAssets)
      .send({ name: 'template.xlsx', content: binary.toString('base64'), encoding: 'base64' })
      .expect(201);

    const download = await request(server.app)
      .get(API_ROUTES.excelAsset('template.xlsx'))
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(download.headers['content-type']).toContain('spreadsheetml');
    const body = download.body as Buffer;
    expect(body.length).toBe(binary.length);
    expect([...body.subarray(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
  });

  it('保存 JSON 模板配置并校验 Content-Type', async () => {
    const config = { columns: [{ key: 'name', title: '班次名称', width: 200 }], sampleRows: [] };
    await request(server.app)
      .post(API_ROUTES.excelAssets)
      .send({ name: 'allocation-config.json', content: JSON.stringify(config) })
      .expect(201);

    const download = await request(server.app).get(API_ROUTES.excelAsset('allocation-config.json')).expect(200);
    expect(download.headers['content-type']).toContain('application/json');
    expect(download.body).toEqual(config);
  });

  it('不存在的资产返回 404', async () => {
    await request(server.app).get(API_ROUTES.excelAsset('missing.csv')).expect(404);
  });

  it('拒绝非法扩展名、路径穿越与非法请求体', async () => {
    await request(server.app)
      .post(API_ROUTES.excelAssets)
      .send({ name: 'notes.txt', content: 'x' })
      .expect(400);
    await request(server.app)
      .post(API_ROUTES.excelAssets)
      .send({ name: '../evil.csv', content: 'x' })
      .expect(400);
    await request(server.app).get('/api/workspace/assets/excel/..%2F..%2Fpackage.json').expect(400);
    await request(server.app).post(API_ROUTES.excelAssets).send({ name: 'empty.csv' }).expect(400);
    await request(server.app)
      .post(API_ROUTES.excelAssets)
      .send({ name: 'bad.csv', content: 'x', encoding: 'utf16' })
      .expect(400);
  });
});

describe('WebSocket 热刷新（项目级结构文件）', () => {
  it('外部修改 app-shell.json 广播 app-shell:updated', async () => {
    const socket = await connectWs();
    try {
      const eventPromise = waitForWsEvent(socket, (event) => event.type === 'app-shell:updated');
      // 等待此前的 API 自身写入窗口（默认 500ms）过期，避免外部写入被防回环逻辑吞掉
      await delay(600);
      await writeWorkspaceFile('app-shell.json', JSON.stringify(sampleShell(), null, 2));
      const event = await eventPromise;
      expect(event.timestamp).toBeGreaterThan(0);
    } finally {
      socket.close();
    }
  });

  it('外部修改 site-tree.json 广播 site-tree:updated', async () => {
    const socket = await connectWs();
    try {
      const eventPromise = waitForWsEvent(socket, (event) => event.type === 'site-tree:updated');
      await delay(600);
      await writeWorkspaceFile('site-tree.json', JSON.stringify(sampleTree(), null, 2));
      await eventPromise;
    } finally {
      socket.close();
    }
  });

  it('自身 PUT 写入不会触发 WS 广播（防回环）', async () => {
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
      await request(server.app).put(API_ROUTES.appShell).send(sampleShell()).expect(200);
      await request(server.app).put(API_ROUTES.siteTree).send(sampleTree()).expect(200);
      await delay(800);
      expect(events.filter((event) => event.type === 'app-shell:updated')).toHaveLength(0);
      expect(events.filter((event) => event.type === 'site-tree:updated')).toHaveLength(0);
    } finally {
      socket.close();
    }
  });
});
