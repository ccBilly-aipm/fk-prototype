import { createHash } from 'node:crypto';
import {
  createId, reverseCrawlResultSchema,
} from '@fk/shared';
import type {
  ReverseCrawlBlock, ReverseCrawlInteraction, ReverseCrawlPage, ReverseCrawlResult, SiteTreeNode,
} from '@fk/shared';
import type { Control, DomCapture, Navigation } from './dom.js';

export interface PageScan {
  route: string;
  title?: string;
  parentRoute?: string;
  sourceFile?: string;
  captures: DomCapture[];
  transitions: { from: number; control: Control; to?: number; route?: string }[];
  resolveLink: (href: string) => string | undefined;
}

export function draftId(prefix: string, ...keys: string[]): string {
  return `${prefix}-${createHash('sha256').update(JSON.stringify(keys)).digest('hex').slice(0, 16)}`;
}

export function browserRoute(url: URL): string {
  return url.pathname + (/^#!?\//.test(url.hash) ? url.hash.split('?')[0] : '');
}

export function webLink(base: URL, href: string): URL | undefined {
  if (!href || href === '#' || href.startsWith('#') && !/^#!?\//.test(href)) return;
  try {
    const target = new URL(href, base);
    if (target.origin === base.origin && !target.username && !target.password &&
        ['http:', 'https:'].includes(target.protocol) &&
        !/\.(?:png|jpe?g|gif|webp|svg|css|js|pdf|csv|xlsx?|zip|json)(?:$)/i.test(target.pathname) &&
        !/(?:^|\/)(?:delete|remove|logout|signout|sign-out)(?:\/|$)/i.test(target.pathname) &&
        ![...target.searchParams.values()].some((value) => /^(?:delete|remove|logout|signout)$/i.test(value))) return target;
  } catch {
    // HTML and source can contain incomplete or dynamic hrefs.
  }
}

const intentLabel = { create: '新增', read: '查看', update: '编辑', delete: '删除' } as const;

export function buildResult(
  source: ReverseCrawlResult['source'],
  scans: PageScan[],
  notes: string[],
  options: { id?: string; title?: string; navigation?: Navigation[] } = {},
): ReverseCrawlResult {
  if (!scans.length) throw new Error('没有采集到可用页面');
  const capturedAt = new Date().toISOString();
  const evidence = source.mode === 'url' ? 'observed' : 'declared';
  const title = options.title || scans[0].captures[0]?.header?.title || scans[0].title || scans[0].captures[0]?.title || '逆向草案';
  const routes = new Map(scans.map((scan) => [scan.route, scan]));
  const pageIds = new Map(scans.map(({ route }) => [route, draftId('page', route)]));
  const nodes = new Map<string, SiteTreeNode>();
  const interactions = new Map<string, ReverseCrawlInteraction>();
  const pages: ReverseCrawlPage[] = [];
  const pageRoots: SiteTreeNode[] = [];
  const firstCapture = scans.find((scan) => scan.captures.length)?.captures[0];
  const headers = scans.flatMap((scan) => scan.captures[0] ? [scan.captures[0].header] : []);
  const commonHeader = firstCapture?.header && headers.every((header) => header?.title === firstCapture.header?.title)
    ? firstCapture.header : null;
  const header = commonHeader ? {
    title: commonHeader.title,
    actions: commonHeader.actions.filter((action) => headers.every((item) => item?.actions.includes(action)))
      .map((label) => ({ id: draftId('header', label), label })),
  } : null;

  function addEdge(
    from: string, to: string, action: ReverseCrawlInteraction['action'],
    basis: ReverseCrawlInteraction['evidence'], note: string,
  ) {
    const id = draftId('edge', from, to, action);
    if (interactions.get(id)?.evidence === 'observed') return;
    const payload: ReverseCrawlInteraction['payload'] = { note };
    if (action === 'navigate-page') payload.pageId = to;
    if (action === 'switch-tab') payload.tabId = to;
    if (action === 'open-modal') payload.modalBlockId = to;
    if (action === 'open-drawer') payload.drawerBlockId = to;
    if (action === 'show-tooltip') payload.tooltipBlockId = to;
    interactions.set(id, { id, sourceNodeId: from, targetNodeId: to, trigger: action === 'show-tooltip' ? 'hover' : 'click', action, evidence: basis, payload });
  }

  const pageTitle = (scan: PageScan) => scan.title || scan.captures[0]?.title || scan.route;

  for (const scan of scans) {
    const id = pageIds.get(scan.route)!;
    const label = pageTitle(scan);
    const pageNode: SiteTreeNode = { id, kind: 'page', label, refId: id, children: [] };
    nodes.set(id, pageNode);
    const blocks = new Map<string, ReverseCrawlBlock>();
    const variants: ReverseCrawlPage['variants'] = [];
    const modulesByCapture: Map<string, string>[] = [];
    for (const [index, capture] of scan.captures.entries()) {
      const moduleIds = new Map<string, string>();
      for (const module of capture.modules) {
        const parentId = module.parentKey ? moduleIds.get(module.parentKey) : undefined;
        const moduleId = draftId('block', id, module.key, module.type, module.label, module.summary, parentId ?? '');
        moduleIds.set(module.key, moduleId);
        if (blocks.has(moduleId)) continue;
        const { type, label, summary, mode, html } = module;
        blocks.set(moduleId, { id: moduleId, type, label, summary, mode, html, parentId, evidence });
        const blockNode: SiteTreeNode = { id: moduleId, kind: module.tab ? 'tab' : mode ? 'overlay' : 'block', label, refId: moduleId, children: [] };
        nodes.set(moduleId, blockNode);
        (parentId ? nodes.get(parentId)! : pageNode).children!.push(blockNode);
      }
      const transition = scan.transitions.find((edge) => edge.to === index);
      const action = transition?.control;
      const name = index === 0 ? capture.activeTab || '默认状态' : action && !action.tab && capture.activeTab
        ? `${capture.activeTab} · ${action.label}` : action?.label || capture.activeTab || `状态 ${index + 1}`;
      const variantId = draftId('state', id, String(index));
      const blockIds = capture.modules.filter((module) => !module.hidden).map((module) => moduleIds.get(module.key)!);
      variants.push({ id: variantId, name, blockIds, evidence });
      modulesByCapture.push(moduleIds);
      if (index > 0) {
        const variantNode: SiteTreeNode = { id: variantId, kind: 'block', label: `状态 · ${name}`, refId: variantId };
        nodes.set(variantId, variantNode);
        pageNode.children!.push(variantNode);
      }
    }
    if (!variants.length) variants.push({ id: draftId('state', id, '0'), name: '待采集', blockIds: [], evidence: 'inferred' });

    function controlNode(control: Control, index: number) {
      const moduleId = modulesByCapture[index]?.get(control.key);
      if (moduleId) return moduleId;
      const controlId = draftId('control', id, control.key, control.label);
      if (!nodes.has(controlId)) {
        const node: SiteTreeNode = { id: controlId, kind: 'block', label: control.label };
        nodes.set(controlId, node);
        pageNode.children!.push(node);
      }
      return controlId;
    }

    function open(from: string, target: string, control: Control, basis: ReverseCrawlInteraction['evidence']) {
      const block = blocks.get(target);
      if (!block || from === target || !(block.mode || block.type === 'tooltip-field' || control.tab)) return;
      const action = block.mode === 'drawer' ? 'open-drawer' : block.mode === 'modal' ? 'open-modal' :
        block.type === 'tooltip-field' ? 'show-tooltip' : 'switch-tab';
      addEdge(from, target, action, basis, control.label);
    }

    for (const [index, capture] of scan.captures.entries()) {
      for (const control of capture.controls) {
        const route = control.href ? scan.resolveLink(control.href) : undefined;
        const targetPage = route ? pageIds.get(route) : undefined;
        const targetModule = control.target ? modulesByCapture[index].get(control.target) : undefined;
        if (targetPage && targetPage !== id && !control.inNavigation) {
          addEdge(controlNode(control, index), targetPage, 'navigate-page', 'declared', control.label);
        }
        if (targetModule) {
          open(controlNode(control, index), targetModule, control, 'declared');
          if (source.mode !== 'url' && index === 0 && (blocks.get(targetModule)?.mode || control.tab) &&
              !variants.some((variant) => variant.name === control.label)) {
            const stateId = draftId('state', id, targetModule, control.label);
            const members = new Set([targetModule]);
            for (const block of blocks.values()) if (block.parentId && members.has(block.parentId)) members.add(block.id);
            variants.push({ id: stateId, name: control.label,
              blockIds: [...new Set([...variants[0].blockIds, ...members])], evidence: 'declared' });
            const stateNode: SiteTreeNode = { id: stateId, kind: 'block', label: `状态 · ${control.label}`, refId: stateId };
            nodes.set(stateId, stateNode);
            pageNode.children!.push(stateNode);
            addEdge(controlNode(control, index), stateId, 'show-state', 'declared', control.label);
          }
        }
        if (control.intent) {
          const controlId = controlNode(control, index);
          const node = nodes.get(controlId)!;
          const intent = ` · ${intentLabel[control.intent]}入口`;
          if (!node.label.endsWith(intent)) node.label += intent;
        }
      }
    }

    for (const transition of scan.transitions) {
      const { control, from, route, to } = transition;
      const sourceId = controlNode(control, from);
      const targetPage = route && pageIds.get(route);
      if (targetPage && targetPage !== id) addEdge(sourceId, targetPage, 'navigate-page', 'observed', control.label);
      if (to === undefined) continue;
      const variant = variants[to];
      const before = new Set(variants[from].blockIds);
      const added = variant.blockIds.filter((blockId) => !before.has(blockId));
      const target = added.find((blockId) => blocks.get(blockId)?.mode);
      if (target) open(sourceId, target, control, 'observed');
      if (nodes.get(sourceId)?.kind === 'tab' && from !== to) {
        const active = modulesByCapture[from].get(scan.captures[from].modules
          .find((module) => module.tab && module.label === scan.captures[from].activeTab)?.key ?? '');
        if (active && active !== sourceId) addEdge(active, sourceId, 'switch-tab', 'observed', control.label);
      }
      if (!nodes.has(variant.id)) {
        const stateNode: SiteTreeNode = { id: variant.id, kind: 'block', label: `状态 · ${variant.name}`, refId: variant.id };
        nodes.set(variant.id, stateNode);
        pageNode.children!.push(stateNode);
      }
      addEdge(sourceId, variant.id, 'show-state', 'observed', control.label);
    }

    pages.push({ id, title: label, route: scan.route, sourceFile: scan.sourceFile, breadcrumb: [],
      activeVariantId: variants[0].id, variants, blocks: [...blocks.values()], updatedAt: capturedAt });
  }

  function parentOf(scan: PageScan): string | undefined {
    if (scan.parentRoute && scan.parentRoute !== scan.route && routes.has(scan.parentRoute) &&
        (scan.parentRoute === '/' || scan.route.startsWith(`${scan.parentRoute}/`))) return scan.parentRoute;
    const slash = scan.route.lastIndexOf('/');
    if (slash < 0 || scan.route === '/') return;
    const parent = scan.route.slice(0, slash) || '/';
    if (routes.has(parent)) return parent;
    return parentOf({ ...scan, parentRoute: undefined, route: parent });
  }

  for (const [index, scan] of scans.entries()) {
    const page = pages[index];
    const parent = parentOf(scan);
    const pageNode = nodes.get(page.id)!;
    if (parent) nodes.get(pageIds.get(parent)!)!.children!.push(pageNode);
    else pageRoots.push(pageNode);
    for (let ancestor = parent; ancestor; ancestor = parentOf(routes.get(ancestor)!)) {
      page.breadcrumb.unshift(pageTitle(routes.get(ancestor)!));
    }
  }

  const navNodes: SiteTreeNode[] = [];
  type Nav = ReverseCrawlResult['shell']['navigation'][number];
  function addNav(items: Navigation[], resolve: PageScan['resolveLink'], branch: SiteTreeNode[], path: string[], nav: Nav[]) {
    for (const item of items) {
      const route = item.href ? resolve(item.href) : undefined;
      const pageId = route ? pageIds.get(route) : undefined;
      const trail = [...path, item.label];
      const id = draftId('nav', ...trail, route ?? '');
      let node = nodes.get(id);
      let entry = nav.find((value) => value.id === id);
      if (!node || !entry) {
        node = { id, kind: 'nav', label: item.label, refId: id, children: [] };
        nodes.set(id, node);
        branch.push(node);
        entry = { id, label: item.label, pageId: pageId ?? '', children: [] };
        nav.push(entry);
      }
      if (pageId) {
        addEdge(id, pageId, 'navigate-page', 'declared', item.label);
      }
      addNav(item.children ?? [], resolve, node.children!, trail, entry.children!);
    }
  }

  const navigation: Nav[] = [];
  if (options.navigation) addNav(options.navigation, scans[0].resolveLink, navNodes, [], navigation);
  for (const scan of scans) {
    for (const capture of scan.captures) addNav(capture.navigation, scan.resolveLink, navNodes, [], navigation);
  }
  const usedControls = new Set([...interactions.values()].map((edge) => edge.sourceNodeId));
  for (const page of pages) {
    const node = nodes.get(page.id)!;
    node.children = node.children!.filter((child) => !child.id.startsWith('control-') ||
      usedControls.has(child.id) || child.label.endsWith('入口'));
  }

  return reverseCrawlResultSchema.parse({
    version: 1, id: options.id ?? createId('reverse'), title, source, capturedAt,
    shell: { header, navigation },
    siteTree: { nodes: [{ id: 'reverse-app', kind: 'app', label: title, children: [...navNodes, ...pageRoots] }], interactions: [...interactions.values()] },
    pages, coverage: { visited: scans.filter((scan) => scan.captures.length).length, notes: [...new Set(notes)] },
  });
}
