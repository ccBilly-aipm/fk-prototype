import { parseArgs } from 'node:util';
import { REVERSE_IMPORTS_DIR, reverseImportIdSchema } from '@fk/shared';
import type { ReverseCrawlResult, SiteTreeNode } from '@fk/shared';
import { WorkspaceStorage } from '../storage.js';
import { crawlHtml, crawlUrl } from './crawl.js';
import { analyzeSource } from './source.js';

const HELP = `用法
  npm run reverse -- --source <目录> --workspace <工作区>
  npm run reverse -- --html <入口 HTML> --workspace <工作区>
  npm run reverse -- --url <HTTP(S) 页面> --workspace <工作区> (--channel <chrome|msedge> | --executable <浏览器路径>)

--workspace 可通过 WORKSPACE_DIR 指定
--id <草案 ID>               同 ID 更新现有草案
--title <草案名称>
--max-pages <数量>
URL 模式选项（--channel 与 --executable 必填其一）
--channel <chrome|msedge>    使用已安装的浏览器
--executable <浏览器路径>    或使用指定 Chromium 路径
--storage-state <JSON 路径>  使用 Playwright 登录快照
--cookie-file <文件路径>     使用 name=value; name2=value2 格式的 Cookie
--max-probes <每页动作数>    默认 16，0 仅采集 DOM 和链接
--max-depth <交互深度>       默认 2
--settle-ms <渲染等待毫秒>   默认 300`;

function markdown(snapshot: ReverseCrawlResult): string {
  const labels = new Map<string, string>();
  const clean = (value: string) => value.replace(/[\r\n]+/g, ' ').replace(/[<>]/g, '').replace(/[\\`*_\[\]]/g, '\\$&');
  const tree = (nodes: SiteTreeNode[], depth = 0): string[] => nodes.flatMap((node) => {
    labels.set(node.id, node.label);
    return [`${'  '.repeat(depth)}- ${clean(node.label)}`, ...tree(node.children ?? [], depth + 1)];
  });
  const { source, coverage } = snapshot;
  return [
    `# ${clean(snapshot.title)} · 逆向草案`, '', clean(source.mode === 'url' ? source.url : source.path),
    '', snapshot.capturedAt, '', '## 页面树', '', ...tree(snapshot.siteTree.nodes),
    '', '## 页面与状态', '', ...snapshot.pages.map((page) =>
      `- ${clean(page.title)}（${clean(page.route)}） · ${page.blocks.length} 个模组 · ${page.variants.map((item) => clean(item.name)).join(' / ')}`),
    '', '## 交互', '', ...snapshot.siteTree.interactions.map((edge) =>
      `- ${clean(labels.get(edge.sourceNodeId)!)} → ${clean(labels.get(edge.targetNodeId)!)} · ${edge.action} · ${edge.evidence}`),
    '', '## 覆盖范围', '', `- 已采集 ${coverage.visited} 个页面`, ...coverage.notes.map((note) => `- ${clean(note)}`), '',
  ].join('\n');
}

function count(value: string | undefined, range: [number, number], name: string) {
  if (value === undefined) return;
  if (!/^\d+$/.test(value) || Number(value) < range[0] || Number(value) > range[1]) {
    throw new Error(`${name} 的取值必须在 ${range.join('–')} 之间`);
  }
  return Number(value);
}

async function main() {
  const { values } = parseArgs({ options: {
    source: { type: 'string' }, html: { type: 'string' }, url: { type: 'string' },
    workspace: { type: 'string' }, id: { type: 'string' }, title: { type: 'string' },
    channel: { type: 'string' }, executable: { type: 'string' }, help: { type: 'boolean', short: 'h' },
    'max-pages': { type: 'string' }, 'storage-state': { type: 'string' }, 'cookie-file': { type: 'string' },
    'max-probes': { type: 'string' }, 'max-depth': { type: 'string' }, 'settle-ms': { type: 'string' },
  } });
  if (values.help) { console.log(HELP); return; }
  if ([values.source, values.html, values.url].filter(Boolean).length !== 1) throw new Error('请选择一个采集入口 --source、--html 或 --url');
  const { id, channel, executable } = values;
  if (values.url && !channel && !executable?.trim()) {
    throw new Error('URL 模式必须指定 --channel <chrome|msedge> 或 --executable <浏览器路径>');
  }
  const workspace = values.workspace || process.env.WORKSPACE_DIR || process.env.FK_WORKSPACE_DIR;
  if (!workspace?.trim()) throw new Error('请通过 --workspace 或 WORKSPACE_DIR 指定工作区');
  if (id !== undefined && !reverseImportIdSchema.safeParse(id).success) throw new Error('草案 ID 无效');
  if (channel && channel !== 'chrome' && channel !== 'msedge') throw new Error('--channel 仅支持 chrome 或 msedge');
  const options = { id, title: values.title?.trim(), maxPages: count(values['max-pages'], [1, 1000], '--max-pages') };
  const snapshot = values.source ? await analyzeSource(values.source, options)
    : values.html ? await crawlHtml(values.html, options)
    : await crawlUrl(values.url!, {
      ...options, channel: channel === 'chrome' || channel === 'msedge' ? channel : undefined,
      executable, storageState: values['storage-state'], cookieFile: values['cookie-file'],
      maxProbes: count(values['max-probes'], [0, 100], '--max-probes'),
      maxDepth: count(values['max-depth'], [0, 8], '--max-depth'),
      settleMs: count(values['settle-ms'], [0, 10000], '--settle-ms'),
    });
  const storage = new WorkspaceStorage(workspace.trim());
  const segments = [REVERSE_IMPORTS_DIR, `${snapshot.id}.json`];
  const summary = [REVERSE_IMPORTS_DIR, `${snapshot.id}.md`];
  await storage.writeJson(segments, snapshot);
  await storage.writeText(summary, markdown(snapshot));
  console.log(`${storage.resolveSafe(...segments)}\n${storage.resolveSafe(...summary)}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : '逆向扫描失败');
  process.exitCode = 1;
});
