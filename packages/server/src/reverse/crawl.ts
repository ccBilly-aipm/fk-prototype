import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { analyzeHtml, CONTROL_SELECTOR } from './dom.js';
import type { Control, DomCapture } from './dom.js';
import { browserRoute, buildResult, webLink } from './result.js';
import type { PageScan } from './result.js';

interface CrawlOptions {
  id?: string;
  title?: string;
  maxPages?: number;
}

export async function crawlHtml(input: string, options: CrawlOptions = {}) {
  const entry = await realpath(input);
  const root = path.dirname(entry);
  const scans: PageScan[] = [];
  const notes = ['静态 HTML 声明采集。脚本生成的页面和交互状态需在 URL 模式中观察。'];
  const queue = [pathToFileURL(entry)];
  const attempted = new Set<string>();
  const limit = options.maxPages ?? 50;
  function route(url: URL) {
    return '/' + path.relative(root, fileURLToPath(url)).split(path.sep).map(encodeURIComponent).join('/');
  }
  function resolve(base: URL, href: string): URL | undefined {
    if (!href || href.startsWith('#')) return;
    try {
      const target = href.startsWith('/') && !href.startsWith('//') ?
        new URL(href.slice(1), pathToFileURL(root + path.sep)) : new URL(href, base);
      if (target.protocol !== 'file:') return;
      if (target.pathname.endsWith('/')) target.pathname += 'index.html';
      const filename = fileURLToPath(target);
      const relative = path.relative(root, filename);
      if (relative.startsWith('..') || path.isAbsolute(relative) || !/\.html?$/i.test(filename)) return;
      target.search = target.hash = '';
      return target;
    } catch {
      // Unsupported links are outside this crawl.
    }
  }
  while (queue.length && attempted.size < limit) {
    const url = queue.shift()!;
    const key = route(url);
    if (attempted.has(key)) continue;
    attempted.add(key);
    try {
      const file = await realpath(fileURLToPath(url));
      const relative = path.relative(root, file);
      if (relative.startsWith('..') || path.isAbsolute(relative) || (await stat(file)).size > 5_000_000) {
        notes.push(`跳过越界或超出大小上限的 HTML ${key}`);
        continue;
      }
      const capture = analyzeHtml(await readFile(file, 'utf8'), key);
      scans.push({
        route: key, sourceFile: relative.split(path.sep).join('/'), captures: [capture], transitions: [],
        resolveLink: (href) => { const link = resolve(url, href); return link && route(link); },
      });
      for (const control of capture.controls) {
        const target = control.href && resolve(url, control.href);
        if (target && !attempted.has(route(target))) queue.push(target);
      }
    } catch {
      if (key === route(pathToFileURL(entry))) throw new Error(`无法读取入口 HTML ${key}`);
      notes.push(`未读取 ${key}`);
    }
  }
  if (queue.some((url) => !attempted.has(route(url)))) notes.push(`达到页面上限 ${limit}`);
  return buildResult({ mode: 'html', path: entry }, scans, notes, options);
}

interface UrlOptions extends CrawlOptions {
  storageState?: string;
  cookieFile?: string;
  executable?: string;
  channel?: 'chrome' | 'msedge';
  maxProbes?: number;
  maxDepth?: number;
  settleMs?: number;
}

async function capturePage(page: Page, route: string): Promise<DomCapture> {
  const html = await page.evaluate(() => {
    const root = document.documentElement;
    const clone = root.cloneNode(true) as Element;
    const originals = [root, ...root.querySelectorAll('*')];
    const copies = [clone, ...clone.querySelectorAll('*')];
    const modal = document.querySelector('dialog:modal');
    for (let index = 0; index < originals.length; index += 1) {
      const element = originals[index];
      const copy = copies[index];
      copy.removeAttribute('data-r21-hidden');
      copy.removeAttribute('data-r21-inert');
      copy.setAttribute('data-r21-position', String(index));
      if ((element as HTMLElement).hidden || getComputedStyle(element).display === 'none' ||
          getComputedStyle(element).visibility === 'hidden' || element.getAttribute('aria-hidden') === 'true') {
        copy.setAttribute('data-r21-hidden', '');
      }
      if (modal && !modal.contains(element)) copy.setAttribute('data-r21-inert', '');
    }
    return clone.outerHTML;
  });
  return analyzeHtml(html, route, true);
}

function stateKey(capture: DomCapture) {
  return JSON.stringify([capture.title, capture.activeTab, capture.modules.map((module) =>
    [module.key, module.type, module.mode, module.label, module.summary])]);
}

function sameOriginPage(page: Page, origin: string) {
  try { return new URL(page.url()).origin === origin; } catch { return false; }
}

export async function crawlUrl(input: string, options: UrlOptions = {}) {
  const entry = new URL(input);
  if (!['http:', 'https:'].includes(entry.protocol) || entry.username || entry.password) {
    throw new Error('URL 模式需要 HTTP(S) 页面地址。登录信息可通过 --storage-state 或 --cookie-file 提供');
  }
  const limit = options.maxPages ?? 50;
  const maxProbes = options.maxProbes ?? 16;
  const maxDepth = options.maxDepth ?? 2;
  const settleMs = options.settleMs ?? 300;
  const notes = ['仅同源路由。交互探测覆盖可识别的导航、Tab 和查看／新增／编辑入口，提交、确认及删除动作仅采集声明。URL 参数不落盘。'];
  const queue = new Map([[browserRoute(entry), entry]]);
  const attempted = new Set<string>();
  const scans = new Map<string, PageScan>();
  const browser = await chromium.launch({ executablePath: options.executable, channel: options.channel });
  try {
    const context = await browser.newContext({
      storageState: options.storageState, serviceWorkers: 'block', acceptDownloads: false,
    });
    if (options.cookieFile) {
      const cookies = (await readFile(options.cookieFile, 'utf8')).trim().split(/;\s*/).filter(Boolean).map((pair) => {
        const at = pair.indexOf('=');
        if (at < 1) throw new Error('Cookie 文件应包含 name=value，多个 Cookie 用分号分隔');
        return { name: pair.slice(0, at).trim(), value: pair.slice(at + 1).trim(), url: entry.origin };
      });
      await context.addCookies(cookies);
    }
    const page = await context.newPage();
    let blocked = 0;
    await context.route('**/*', async (route) => {
      const request = route.request();
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method()) ||
          request.isNavigationRequest() && new URL(request.url()).origin !== entry.origin) {
        blocked += 1;
        await route.abort();
      } else {
        await route.continue();
      }
    });
    await context.routeWebSocket('**/*', (socket) => { void socket.close(); });
    context.on('page', (popup) => { if (popup !== page) void popup.close().catch(() => undefined); });
    page.on('dialog', (dialog) => { void dialog.dismiss().catch(() => undefined); });
    const settle = async () => {
      await page.waitForLoadState('domcontentloaded', { timeout: 6000 });
      if (settleMs) await page.waitForTimeout(settleMs);
    };
    const visit = async (url: URL) => {
      const response = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 12000 });
      if (!sameOriginPage(page, entry.origin) || response && response.status() >= 400) throw new Error('页面无法访问');
      await settle();
    };
    const discover = (base: URL, capture: DomCapture) => {
      const walk = (items: DomCapture['navigation']) => items.forEach((item) => {
        if (item.href && !/退出|登出|删除|log.?out|sign.?out|delete/i.test(item.label)) enqueue(item.href);
        walk(item.children ?? []);
      });
      function enqueue(href: string) {
        const url = webLink(base, href);
        if (url && !queue.has(browserRoute(url))) queue.set(browserRoute(url), url);
      }
      for (const control of capture.controls) if (control.href) enqueue(control.href);
      walk(capture.navigation);
    };

    for (const [requested, url] of queue) {
      if (attempted.size >= limit) break;
      if (attempted.has(requested)) continue;
      attempted.add(requested);
      try {
        await visit(url);
        const base = new URL(page.url());
        const key = browserRoute(base);
        attempted.add(key);
        if (scans.has(key)) continue;
        const first = await capturePage(page, key);
        const scan: PageScan = {
          route: key, captures: [first], transitions: [],
          resolveLink: (href) => {
            const target = webLink(base, href);
            return target && browserRoute(target);
          },
        };
        scans.set(key, scan);
        discover(base, first);
        const steps: Control[][] = [[]];
        const stateIndices = new Map([[stateKey(first), 0]]);
        let probes = 0;
        for (const [from, sequence] of steps.entries()) {
          if (sequence.length >= maxDepth) continue;
          for (const control of scan.captures[from].controls.filter((item) => item.probe)) {
            if (probes >= maxProbes) break;
            probes += 1;
            try {
              await visit(base);
              for (const action of [...sequence, control]) {
                const current = await capturePage(page, key);
                const candidate = current.controls.find((item) => item.index === action.index && item.label === action.label && item.probe);
                if (!candidate) throw new Error('状态无法重放');
                await page.locator(CONTROL_SELECTOR).nth(candidate.index).click({ timeout: 2000 });
                await settle();
                if (!sameOriginPage(page, entry.origin)) throw new Error('跳出采集站点');
              }
              const nextUrl = new URL(page.url());
              const nextRoute = browserRoute(nextUrl);
              if (nextRoute !== key) {
                if (!queue.has(nextRoute)) queue.set(nextRoute, nextUrl);
                scan.transitions.push({ from, control, route: nextRoute });
                continue;
              }
              const next = await capturePage(page, key);
              discover(nextUrl, next);
              const signature = stateKey(next);
              let to = stateIndices.get(signature);
              if (to === undefined) {
                to = scan.captures.length;
                stateIndices.set(signature, to);
                scan.captures.push(next);
                steps.push([...sequence, control]);
              }
              if (to !== from) scan.transitions.push({ from, control, to });
            } catch {
              notes.push(`${key} 存在未捕获或无法重放的交互`);
            }
          }
        }
        if (probes >= maxProbes) notes.push(`${key} 达到交互探测上限 ${maxProbes}`);
        if (steps.some((sequence) => sequence.length >= maxDepth)) notes.push(`${key} 达到交互深度上限 ${maxDepth}`);
      } catch {
        notes.push(`未打开 ${requested}`);
      }
    }
    if (blocked) notes.push(`浏览器拦截 ${blocked} 次非读取或跨源导航请求`);
    if ([...queue.keys()].some((key) => !attempted.has(key))) notes.push(`达到页面上限 ${limit}`);
    if (!scans.size) throw new Error('没有成功打开 HTML 页面，请检查入口和登录会话');
    return buildResult({ mode: 'url', url: entry.origin + browserRoute(entry) }, [...scans.values()], notes, options);
  } finally {
    await browser.close();
  }
}
