import { createHash } from 'node:crypto';
import { lstat, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  convertReverseBlocks, createDefaultAppShell, createDefaultSiteTree, mapReverseCrawl,
  reserveImportId, reverseCrawlResultSchema, reverseImportDocumentSchema, REVERSE_IMPORTS_DIR, walkBlocks,
} from '@fk/shared';
import type {
  AppShellSchema, PageDocument, ProjectDocument, ReverseCrawlResult, ReverseImportCommitRequest,
  ReverseImportDocument, ReverseImportPreview, ReverseImportRequest, ReverseImportResult, ReverseSection,
} from '@fk/shared';
import { Router } from 'express';
import { readReverseHtml } from '../reverseHtml.js';
import { mergeImportedNav, mergeImportedTree, remapInteractionBlocks, remapPage } from '../reverseImportGraph.js';
import type { ImportReferences, ImportedPageRefs } from '../reverseImportGraph.js';
import { assertSafeSegment, isErrno, StorageError } from '../storage.js';
import type { WorkspaceStorage } from '../storage.js';
import type { RealtimeBroadcast } from './index.js';
import { createSnapshotMeta } from './snapshots.js';
import { isRecord, parseAppShell, parseSiteTree, zodErrorMessage } from './validation.js';

const MAX_SOURCE_BYTES = 9 * 1024 * 1024;
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const escapeHtml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function parseRequest(body: unknown): ReverseImportRequest {
  if (!isRecord(body) || !isRecord(body.source) || (body.mode !== 'append' && body.mode !== 'overwrite')) {
    throw new StorageError('invalid_data', '需要导入来源与追加或覆盖模式');
  }
  const { file, text, filename } = body.source;
  if (typeof file !== 'string' && typeof text !== 'string') {
    throw new StorageError('invalid_data', '请选择工作区文件或提供 JSON / HTML 内容');
  }
  const selected = body.selected;
  if (selected !== undefined && (!Array.isArray(selected) ||
      selected.some((index) => !Number.isSafeInteger(index) || index < 0))) {
    throw new StorageError('invalid_data', '页面选择必须是页码索引数组');
  }
  return {
    source: typeof file === 'string' ? { file } : { text: text as string, filename: typeof filename === 'string' ? filename : undefined },
    mode: body.mode, selected,
  };
}

async function listSources(storage: WorkspaceStorage): Promise<string[]> {
  try {
    const dir = storage.resolveSafe(REVERSE_IMPORTS_DIR);
    if (!(await lstat(dir)).isDirectory()) return [];
    return (await readdir(dir, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && !entry.name.startsWith('.') && /\.(?:json|html?)$/i.test(entry.name))
      .map((entry) => entry.name).sort();
  } catch (error) {
    if (isErrno(error, ['ENOENT'])) return [];
    throw error;
  }
}

function r21Document(result: ReverseCrawlResult): ReverseImportDocument {
  const { appShell, siteTree, pages } = mapReverseCrawl(result);
  return {
    appShell: {
      viewport: { ...appShell.viewport }, header: { ...appShell.header }, sidebar: { ...appShell.sidebar },
      contentSlot: { ...appShell.contentSlot }, pageOverrides: appShell.pageOverrides,
    }, siteTree,
    pages: pages.map((page) => {
      // Older R21 drafts contain summaries only. Newer captures can retain the original fragment.
      const sections = new Map<string, ReverseSection>();
      for (const block of page.blocks) {
        const base = { id: block.id, label: block.label };
        const html = block.html && readReverseHtml(block.html).blocks;
        const mapped = html && html.length === 1 && html[0]?.type === block.type ? html[0] : undefined;
        sections.set(block.id, mapped ? { ...mapped, ...base } : block.type === 'PageHeader' && !block.html
          ? { ...base, type: block.type, props: { title: block.label, description: block.summary, breadcrumb: page.breadcrumb } }
          : block.type === 'GridContainer'
            ? { ...base, type: block.type, label: block.label, children: [] }
            : block.type === 'modal-drawer'
              ? { ...base, type: block.type, props: {
                title: block.label, triggerLabel: block.label, content: block.summary, mode: block.mode ?? 'modal',
              }, children: [] }
              : { ...base, type: 'free-html', props: block.html ? undefined : { height: 120 }, html:
                block.html ?? `<article><strong>${escapeHtml(block.label)}</strong><p>${escapeHtml(block.summary)}</p></article>` });
      }
      const blocks: ReverseSection[] = [];
      for (const block of page.blocks) {
        const section = sections.get(block.id)!;
        const parent = block.parentId && sections.get(block.parentId);
        if (parent && parent.children) parent.children.push(section);
        else blocks.push(section);
      }
      return {
        id: page.id, title: page.title, breadcrumb: page.breadcrumb, blocks,
        activeVariantId: page.activeVariantId, variantStates: page.variants,
      };
    }),
  };
}

async function readDocument(storage: WorkspaceStorage, source: ReverseImportRequest['source']) {
  let text: string;
  let filename: string | undefined;
  if ('file' in source) {
    filename = assertSafeSegment(source.file, '逆向文件名');
    if (!(await listSources(storage)).includes(filename)) throw new StorageError('not_found', '找不到逆向导入文件');
    const filePath = storage.resolveSafe(REVERSE_IMPORTS_DIR, filename);
    if ((await lstat(filePath)).size > MAX_SOURCE_BYTES) throw new StorageError('invalid_data', '导入文件超出 9 MB');
    text = await storage.readText([REVERSE_IMPORTS_DIR, filename]);
  } else {
    ({ text, filename } = source);
  }
  if (Buffer.byteLength(text) > MAX_SOURCE_BYTES) throw new StorageError('invalid_data', '导入文件超出 9 MB');
  const trimmed = text.replace(/^\uFEFF/, '').trimStart();
  let raw: unknown;
  if (trimmed.startsWith('<') || filename && /\.html?$/i.test(filename)) {
    const parsed = readReverseHtml(text);
    const name = filename ? path.parse(filename).name : '';
    raw = { pages: [{ id: slug(name || parsed.title || '') || 'imported-page', title: parsed.title ?? (name || '导入页面'), blocks: parsed.blocks }] };
  } else {
    try { raw = JSON.parse(trimmed); } catch {
      throw new StorageError('invalid_data', '导入内容必须是合法 JSON 或 HTML');
    }
    const crawl = reverseCrawlResultSchema.safeParse(raw);
    if (crawl.success) raw = r21Document(crawl.data);
    else if (isRecord(raw) && 'shell' in raw && 'coverage' in raw) {
      throw new StorageError('invalid_data', `R21 产物格式不合法：${zodErrorMessage(crawl.error)}`);
    } else if (isRecord(raw) && !('pages' in raw) && 'id' in raw) {
      raw = { pages: [raw] };
    }
  }
  const result = reverseImportDocumentSchema.safeParse(raw);
  if (!result.success) throw new StorageError('invalid_data', `逆向结构不合法：${zodErrorMessage(result.error)}`);
  return result.data;
}

interface PlannedPage {
  doc: PageDocument;
  previous?: PageDocument;
}

async function optionalJson<T>(storage: WorkspaceStorage, segments: string[]): Promise<T | undefined> {
  try { return await storage.readJson<T>(segments); } catch (error) {
    if (error instanceof StorageError && error.code === 'not_found') return undefined;
    throw error;
  }
}

async function planImport(storage: WorkspaceStorage, request: ReverseImportRequest) {
  const source = await readDocument(storage, request.source);
  const selected = new Set(request.selected ?? source.pages.map((_, index) => index));
  if ([...selected].some((index) => index >= source.pages.length)) throw new StorageError('invalid_data', '导入页码不存在');
  const [existingProject, existingShell, existingTree, diskEntries] = await Promise.all([
    optionalJson<ProjectDocument>(storage, ['project.json']),
    optionalJson<AppShellSchema>(storage, ['app-shell.json']),
    optionalJson<ReturnType<typeof createDefaultSiteTree>>(storage, ['site-tree.json']),
    readdir(storage.resolveSafe('pages')),
  ]);
  const project: ProjectDocument = existingProject ?? { name: '原型工作台', pages: [], menu: [], updatedAt: '' };
  const oldShell = existingShell ?? createDefaultAppShell();
  const oldTree = existingTree ?? createDefaultSiteTree();
  const files = new Map(diskEntries.filter((file) => /\.json$/i.test(file))
    .map((file) => [file.slice(0, -5).toLowerCase(), file]));
  const projectIds = project.pages.map((page) => page.id);
  const used = new Set([...projectIds.map((id) => id.toLowerCase()), ...files.keys()]);
  const seen = new Set<string>();
  const refs: ImportReferences = { pages: new Map(), nav: new Map(), knownPages: new Set(projectIds) };
  const chosen: ImportedPageRefs[] = [];
  const pages: PlannedPage[] = [];
  const previews: ReverseImportPreview['pages'] = [];
  for (const [index, input] of source.pages.entries()) {
    const preferred = assertSafeSegment(input.id, '来源页面 ID');
    if (preferred.length > 120) throw new StorageError('invalid_path', '来源页面 ID 超过 120 字符');
    const key = preferred.toLowerCase();
    const file = files.get(key);
    const overwrite = request.mode === 'overwrite' && Boolean(file) && !seen.has(key);
    const pageId = overwrite ? file!.slice(0, -5) : reserveImportId(preferred, used);
    seen.add(key);
    const nativeActive = input.variants?.find((variant) => variant.id === input.activeVariantId) ?? input.variants?.[0];
    const sections = nativeActive?.blocks ?? input.blocks ?? readReverseHtml(input.html!).blocks;
    const { blocks, preview, refs: blockRefs } = convertReverseBlocks(sections);
    const action = overwrite ? 'overwrite' : 'create';
    previews.push({ index, pageId, title: input.title, action, blocks: preview });
    if (!selected.has(index)) {
      if (!refs.pages.has(input.id)) refs.pages.set(input.id, null);
      continue;
    }
    const baseline = { id: 'v-a', name: '原版', blocks };
    const variantIds = new Set<string>();
    const variants = input.variants?.map((variant) => ({
      id: reserveImportId(variant.id, variantIds), name: variant.name,
      blocks: variant === nativeActive ? blocks : convertReverseBlocks(variant.blocks).blocks,
    })) ?? input.variantStates?.map((state) => {
      const visibleIds = new Set(state.blockIds.map((id) => blockRefs.get(id) ?? id));
      const markVisibility = (nodes: typeof blocks): typeof blocks => nodes.map((block) => ({
        ...block, hidden: block.hidden || !visibleIds.has(block.id),
        children: block.children && markVisibility(block.children),
      }));
      return { id: reserveImportId(state.id, variantIds), name: state.name, blocks: markVisibility(structuredClone(blocks)) };
    });
    const pageRefs: ImportedPageRefs = { pageId, title: input.title, refs: blockRefs, blocks: preview, mode: action };
    if (!refs.pages.get(input.id)) refs.pages.set(input.id, pageRefs);
    chosen.push(pageRefs);
    pages.push({
      doc: {
        id: pageId, title: input.title, breadcrumb: input.breadcrumb ?? [], updatedAt: '',
        activeVariantId: variants?.find((variant) => variant.id === input.activeVariantId)?.id ?? variants?.[0]?.id ?? baseline.id,
        variants: variants?.length ? variants : [baseline],
      },
      previous: overwrite ? await storage.readJson<PageDocument>(['pages', file!]) : undefined,
    });
  }
  const patch = selected.size > 0 ? source.appShell : undefined;
  let skippedUnselectedBindings = 0;
  for (const [index, { doc }] of pages.entries()) {
    for (const variant of doc.variants) {
      walkBlocks(variant.blocks, (block) => {
        if (block.type !== 'PageHeader' && block.type !== 'StatusTabs' && block.type !== 'ActionBar') return;
        for (const item of block.props.actions ?? []) {
          const payload = item.binding?.payload;
          if (!payload) continue;
          if (payload.pageId) {
            const mapped = remapPage(refs, payload.pageId);
            if (!mapped) {
              if (refs.pages.get(payload.pageId) === null) skippedUnselectedBindings += 1;
              delete item.binding;
              continue;
            }
            payload.pageId = mapped;
          }
          remapInteractionBlocks(payload, chosen[index]);
        }
      });
    }
  }
  const shell = parseAppShell({
    viewport: { ...oldShell.viewport, ...patch?.viewport },
    header: { ...oldShell.header, ...patch?.header },
    sidebar: { ...oldShell.sidebar, ...patch?.sidebar },
    contentSlot: { ...oldShell.contentSlot, ...patch?.contentSlot },
    pageOverrides: oldShell.pageOverrides,
  });
  if (shell.header.actions.some((action) =>
    !isRecord(action) || typeof action.id !== 'string' || typeof action.label !== 'string')) {
    throw new StorageError('invalid_data', '顶栏操作需要 id 和 label');
  }
  const nav = mergeImportedNav(oldShell.sidebar.items, patch?.sidebar?.items ? shell.sidebar.items : [], refs);
  shell.sidebar.items = nav.items;
  shell.pageOverrides = { ...oldShell.pageOverrides };
  for (const [id, value] of Object.entries(patch?.pageOverrides ?? {})) {
    if (!isRecord(value) || (value.headerTitle !== undefined && typeof value.headerTitle !== 'string') ||
        (value.activeNavId !== undefined && typeof value.activeNavId !== 'string')) {
      throw new StorageError('invalid_data', `页面壳层覆盖格式无效：${id}`);
    }
    const pageId = remapPage(refs, id);
    if (!pageId) continue;
    Object.defineProperty(shell.pageOverrides, pageId, {
      enumerable: true, configurable: true, writable: true, value: {
        ...shell.pageOverrides[pageId], ...(typeof value.headerTitle === 'string' ? { headerTitle: value.headerTitle } : {}),
        ...(typeof value.activeNavId === 'string' ? { activeNavId: refs.nav.get(value.activeNavId) ?? value.activeNavId } : {}),
      },
    });
  }
  const incomingTree = source.siteTree !== undefined ? parseSiteTree(source.siteTree) : undefined;
  const graph = mergeImportedTree(oldTree, incomingTree, refs, chosen, shell);
  const settings = [
    patch?.header && '顶栏', patch?.sidebar && '侧边栏', patch?.viewport && '视口',
    patch?.contentSlot && '内容区',
    patch?.pageOverrides && Object.keys(patch.pageOverrides).some((id) => remapPage(refs, id)) && '页面覆盖',
  ].filter((entry): entry is string => Boolean(entry));
  const revision = createHash('sha256').update(JSON.stringify({
    source, mode: request.mode, selected: [...selected].sort((a, b) => a - b), project, oldShell, oldTree, pages, previews,
  })).digest('hex');
  const preview: ReverseImportPreview = {
    revision, pages: previews, shell: { settings, headerTitle: patch?.header ? shell.header.title : undefined, menus: nav.imported },
    interactionCount: graph.addedRules, skippedInteractions: graph.skippedRules,
    removedTreeNodes: graph.removedNodes, removedInteractionRules: graph.removedRules,
    skippedUnselectedMenuItems: nav.skippedUnselected, skippedUnselectedBindings,
  };
  const configWrites: ImportWrite[] = [];
  const shellUpdated = !isDeepStrictEqual(JSON.parse(JSON.stringify(shell)), oldShell);
  if (!existingShell || shellUpdated) configWrites.push({ path: ['app-shell.json'], data: shell });
  if (!isDeepStrictEqual(JSON.parse(JSON.stringify(graph.tree)), existingTree)) {
    configWrites.push({ path: ['site-tree.json'], data: graph.tree });
  }
  return { preview, project, pages, configWrites, shellUpdated };
}

interface ImportWrite { path: string[]; data: unknown }

async function backupImportConfigs(storage: WorkspaceStorage, configs: Array<{ name: string; data: Buffer }>,
  updatedAt: string, revision: string): Promise<string[]> {
  if (!configs.length) return [];
  const parent = ['.fk-backups', 'reverse-import'];
  try {
    for (let depth = 1; depth <= parent.length; depth += 1) {
      const directory = storage.resolveSafe(...parent.slice(0, depth));
      try { await mkdir(directory); } catch (error) {
        if (!isErrno(error, ['EEXIST']) || !(await lstat(directory)).isDirectory()) throw error;
      }
    }
    let directory: string[];
    // A retry of the same revision can land in the same second. Reserve a new directory.
    for (let time = Date.parse(updatedAt); ; time += 1000) {
      const stamp = new Date(time).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
      directory = [...parent, `${stamp}-${revision.slice(0, 8)}`];
      try {
        await mkdir(storage.resolveSafe(...directory));
        break;
      } catch (error) {
        if (!isErrno(error, ['EEXIST'])) throw error;
      }
    }
    const paths: string[] = [];
    for (const { name, data } of configs) {
      const target = [...directory, name];
      await storage.writeBinary(target, data);
      paths.push(target.join('/'));
    }
    return paths;
  } catch (error) {
    throw new Error('无法备份逆向导入涉及的工作区配置，导入已中止', { cause: error });
  }
}

async function writeImport(storage: WorkspaceStorage, writes: ImportWrite[], updatedAt: string,
  revision: string): Promise<string[]> {
  const originals = await Promise.all(writes.map(async (write) => {
    try { return await storage.readBinary(write.path); } catch (error) {
      if (error instanceof StorageError && error.code === 'not_found') return undefined;
      throw error;
    }
  }));
  const configs = writes.flatMap(({ path: [name] }, index) => {
    const data = originals[index];
    return data && (name === 'app-shell.json' || name === 'site-tree.json') ? [{ name, data }] : [];
  });
  const configBackups = await backupImportConfigs(storage, configs, updatedAt, revision);
  let finished = 0;
  try {
    for (const write of writes) {
      await storage.writeJson(write.path, write.data);
      finished += 1;
    }
  } catch (error) {
    const failed: string[] = [];
    for (let index = finished - 1; index >= 0; index -= 1) {
      const target = writes[index]!.path;
      const original = originals[index];
      // If a workspace file could not be rolled back, retain the recovery snapshots.
      if (target[0] === '.snapshots' && failed.length) continue;
      try {
        if (original) await storage.writeBinary(target, original);
        else await storage.remove(target);
      } catch { failed.push(target.join('/')); }
    }
    if (failed.length) throw new Error(`导入失败且部分文件回滚失败：${failed.join('、')}`, { cause: error });
    throw error;
  }
  return configBackups;
}

async function commitImport(storage: WorkspaceStorage, request: ReverseImportCommitRequest) {
  const plan = await planImport(storage, request);
  if (!plan.pages.length) throw new StorageError('invalid_data', '请至少选择一个页面');
  if (request.revision !== plan.preview.revision) throw new StorageError('conflict', '导入来源或工作区已变化，请重新预览');
  const updatedAt = new Date().toISOString();
  const snapshots: ImportWrite[] = [];
  const files: ImportWrite[] = [];
  const results: ReverseImportResult['pages'] = [];
  const saveBaseline = (page: PageDocument, name: string) => {
    const meta = createSnapshotMeta(page.id, name);
    snapshots.push({ path: ['.snapshots', page.id, `${meta.id}.json`], data: { meta, page } });
    return meta;
  };
  for (const { doc, previous } of plan.pages) {
    doc.updatedAt = updatedAt;
    const beforeOverwrite = previous && saveBaseline(previous, '覆盖前基线');
    const original = saveBaseline(doc, '原版基线');
    const base = doc.variants.find((variant) => variant.id === doc.activeVariantId)!;
    const derivedId = request.deriveVariant && results.length === 0
      ? reserveImportId('v-b', new Set(doc.variants.map((variant) => variant.id.toLowerCase()))) : undefined;
    const page = derivedId ? {
      ...doc,
      // Site-tree rules address blocks by ID within a page. Keep those IDs in the new variant.
      variants: [...doc.variants, { id: derivedId, name: '改版方案 B', blocks: structuredClone(base.blocks) }],
    } : doc;
    const pagePath = `pages/${page.id}.json`;
    const meta = { id: page.id, title: page.title, path: pagePath };
    const index = plan.project.pages.findIndex((item) => item.id === page.id);
    if (index === -1) plan.project.pages.push(meta);
    else plan.project.pages[index] = meta;
    files.push({ path: ['pages', `${page.id}.json`], data: page });
    results.push({ pageId: page.id, original, beforeOverwrite, derivedVariantId: derivedId });
  }
  plan.project.updatedAt = updatedAt;
  const configBackups = await writeImport(storage, [
    ...snapshots, ...files, ...plan.configWrites,
    { path: ['project.json'], data: plan.project },
  ], updatedAt, request.revision);
  return { pages: results, shellUpdated: plan.shellUpdated, configBackups };
}

export function createReverseImportRouter(storage: WorkspaceStorage, broadcast: RealtimeBroadcast): Router {
  const router = Router();
  router.get('/sources', async (_req, res) => { res.json(await listSources(storage)); });
  router.post('/preview', async (req, res) => { res.json((await planImport(storage, parseRequest(req.body))).preview); });
  router.post('/', async (req, res) => {
    const request = parseRequest(req.body);
    if (typeof req.body.revision !== 'string' ||
        (req.body.deriveVariant !== undefined && typeof req.body.deriveVariant !== 'boolean')) {
      throw new StorageError('invalid_data', '请先预览导入内容');
    }
    const result = await commitImport(storage, { ...request, revision: req.body.revision, deriveVariant: req.body.deriveVariant });
    const timestamp = Date.now();
    broadcast({ type: 'project:changed', timestamp });
    broadcast({ type: 'app-shell:updated', timestamp });
    broadcast({ type: 'site-tree:updated', timestamp });
    for (const page of result.pages) broadcast({ type: 'page:changed', pageId: page.pageId, timestamp });
    res.status(201).json(result);
  });
  return router;
}
