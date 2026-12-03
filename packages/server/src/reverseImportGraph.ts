import { reserveImportId } from '@fk/shared';
import type { AppShellSchema, InteractionPayload, InteractionRule, NavItem, SiteTreeNode, SiteTreeSchema } from '@fk/shared';
import type { ReverseImportBlockPreview } from '@fk/shared';

export interface ImportedPageRefs {
  pageId: string;
  title: string;
  refs: Map<string, string>;
  blocks: ReverseImportBlockPreview[];
  mode: 'create' | 'overwrite';
}

export interface ImportReferences {
  /** An omitted input page maps to null, even if the workspace already contains an identically named page. */
  pages: Map<string, ImportedPageRefs | null>;
  nav: Map<string, string>;
  knownPages: Set<string>;
}

export function remapPage(refs: ImportReferences, id: string): string | undefined {
  if (refs.pages.has(id)) return refs.pages.get(id)?.pageId;
  return refs.knownPages.has(id) ? id : undefined;
}

export function remapInteractionBlocks(payload: InteractionPayload, scope?: ImportedPageRefs): void {
  for (const field of ['modalBlockId', 'drawerBlockId', 'tooltipBlockId', 'excelBlockId'] as const) {
    const ref = payload[field];
    if (ref) payload[field] = scope?.refs.get(ref) ?? ref;
  }
}

function flatten<T extends { children?: T[] }>(nodes: T[]): T[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children ?? [])]);
}

export function mergeImportedNav(existing: NavItem[], incoming: NavItem[], refs: ImportReferences): {
  items: NavItem[];
  imported: Array<{ label: string; pageId: string }>;
  skippedUnselected: number;
} {
  const allExisting = flatten(existing);
  const used = new Set(allExisting.map((item) => item.id.toLowerCase()));
  const imported: Array<{ label: string; pageId: string }> = [];
  let skippedUnselected = 0;
  const update = (input: NavItem): NavItem[] => {
    const pageId = remapPage(refs, input.pageId);
    const children = (input.children ?? []).flatMap(update);
    if (!pageId && (input.pageId || !children.length)) {
      if (refs.pages.get(input.pageId) === null) skippedUnselected += 1;
      return children;
    }
    const itemId = reserveImportId(input.id, used);
    if (!refs.nav.has(input.id)) refs.nav.set(input.id, itemId);
    if (pageId) imported.push({ label: input.label, pageId });
    return [{ ...input, id: itemId, pageId: pageId ?? '', children }];
  };
  const items = [...existing, ...incoming.flatMap(update)];
  return { items, imported, skippedUnselected };
}

export function mergeImportedTree(
  existing: SiteTreeSchema,
  incoming: SiteTreeSchema | undefined,
  refs: ImportReferences,
  pages: ImportedPageRefs[],
  shell: AppShellSchema,
): { tree: SiteTreeSchema; addedRules: number; skippedRules: number; removedNodes: number; removedRules: number } {
  const existingNodes = flatten(existing.nodes);
  const used = new Set(existingNodes.map((node) => node.id.toLowerCase()));
  const existingNodeIds = new Set(existingNodes.map((node) => node.id));
  const ruleIds = new Set(existing.interactions.map((rule) => rule.id.toLowerCase()));
  const nodeIds = new Map<string, string>();
  const nodePage = new Map<string, ImportedPageRefs>();
  const importedPageNodes = new Map<string, string>();
  const navPage = new Map(flatten(shell.sidebar.items).map((item) => [item.id, item.pageId]));
  const importedByTarget = new Map(pages.map((page) => [page.pageId, page]));
  const addNode = (node: SiteTreeNode, scope?: ImportedPageRefs): SiteTreeNode[] => {
    let refId = node.refId;
    if (node.kind === 'page') {
      scope = refs.pages.get(refId ?? node.id) ?? undefined;
      refId = remapPage(refs, refId ?? node.id);
      if (!refId) return [];
    } else if (node.kind === 'nav' && refId) {
      const mapped = refs.nav.get(refId);
      const added = (node.children ?? []).flatMap((child) => addNode(child, scope));
      if (!mapped) return added;
      const id = reserveImportId(node.id, used);
      if (!nodeIds.has(node.id)) nodeIds.set(node.id, id);
      return [{ ...node, id, refId: mapped, children: added }];
    } else if (scope && refId && (node.kind === 'block' || node.kind === 'overlay' || node.kind === 'tab')) {
      refId = scope.refs.get(refId) ?? refId;
    }
    const id = reserveImportId(node.id, used);
    if (!nodeIds.has(node.id)) {
      nodeIds.set(node.id, id);
      if (scope) nodePage.set(node.id, scope);
    }
    if (node.kind === 'page' && scope && !importedPageNodes.has(scope.pageId)) importedPageNodes.set(scope.pageId, id);
    return [{ ...node, id, refId, children: node.children?.flatMap((child) => addNode(child, scope)) }];
  };
  const appended = (incoming?.nodes ?? []).flatMap((node) => addNode(node));
  for (const page of pages) {
    if (importedPageNodes.has(page.pageId)) continue;
    if (page.mode === 'overwrite') {
      const represented = existingNodes.find((node) => node.kind === 'page' && node.refId === page.pageId &&
        page.blocks.every((block) => node.children?.some((child) =>
          child.refId === block.id && child.kind === (block.type === 'modal-drawer' ? 'overlay' : 'block'))));
      if (represented) {
        importedPageNodes.set(page.pageId, represented.id);
        continue;
      }
    }
    const id = reserveImportId(`site-${page.pageId}`, used);
    importedPageNodes.set(page.pageId, id);
    const children = page.blocks.map<SiteTreeNode>((block) => ({
      id: reserveImportId(`${id}-${block.id}`, used), refId: block.id,
      kind: block.type === 'modal-drawer' ? 'overlay' : 'block', label: block.label ?? block.type,
    }));
    appended.push({ id, kind: 'page', label: page.title, refId: page.pageId, children });
  }
  const importedNavItems = flatten(shell.sidebar.items).filter((item) => [...refs.nav.values()].includes(item.id));
  for (const item of importedNavItems) {
    if (flatten(appended).some((node) => node.kind === 'nav' && node.refId === item.id)) continue;
    appended.push({ id: reserveImportId(`site-${item.id}`, used), kind: 'nav', label: item.label, refId: item.id });
  }

  const inputNodeIds = new Set(flatten(incoming?.nodes ?? []).map((node) => node.id));
  const resolve = (id: string) => nodeIds.get(id) ?? (!inputNodeIds.has(id) && existingNodeIds.has(id) ? id : undefined);
  const rules: InteractionRule[] = [];
  let skippedRules = 0;
  for (const rule of incoming?.interactions ?? []) {
    const sourceNodeId = resolve(rule.sourceNodeId);
    const targetNodeId = rule.targetNodeId && resolve(rule.targetNodeId);
    const payload = rule.payload && { ...rule.payload };
    const pageId = payload?.pageId === undefined ? undefined : remapPage(refs, payload.pageId);
    if (!sourceNodeId || (rule.targetNodeId && !targetNodeId) || (payload?.pageId !== undefined && !pageId)) {
      skippedRules += 1;
      continue;
    }
    if (payload) {
      if (pageId) payload.pageId = pageId;
      const scope = (rule.targetNodeId && nodePage.get(rule.targetNodeId)) || nodePage.get(rule.sourceNodeId);
      remapInteractionBlocks(payload, scope || undefined);
    }
    rules.push({ ...rule, id: reserveImportId(rule.id, ruleIds), sourceNodeId, targetNodeId, payload });
  }
  for (const node of flatten(appended)) {
    if (node.kind !== 'nav' || !node.refId) continue;
    const pageId = navPage.get(node.refId);
    const targetNodeId = pageId && importedPageNodes.get(pageId);
    if (!targetNodeId || rules.some((rule) => rule.sourceNodeId === node.id && rule.action === 'navigate-page')) continue;
    rules.push({
      id: reserveImportId(`navigate-${node.id}`, ruleIds), sourceNodeId: node.id, targetNodeId,
      trigger: 'click', action: 'navigate-page', payload: { pageId },
    });
  }

  // Preserve existing navigation and rules pointing at overwritten page nodes. Retarget their details
  // only when the same referenced block still exists in the imported page.
  const removed = new Set<string>();
  const keepExisting = (node: SiteTreeNode, page?: ImportedPageRefs): SiteTreeNode[] => {
    if (node.kind === 'page') {
      const candidate = node.refId && importedByTarget.get(node.refId);
      page = candidate && candidate.mode === 'overwrite' ? candidate : undefined;
    }
    if (page && node.refId && (node.kind === 'block' || node.kind === 'overlay') &&
        !page.blocks.some((block) => block.id === node.refId)) {
      flatten([node]).forEach((entry) => removed.add(entry.id));
      return [];
    }
    return [{ ...node, label: node.kind === 'page' && page ? page.title : node.label,
      children: node.children?.flatMap((child) => keepExisting(child, page)) }];
  };
  const nodes = existing.nodes.flatMap((node) => keepExisting(node));
  const keepRule = (rule: InteractionRule) =>
    !removed.has(rule.sourceNodeId) && (!rule.targetNodeId || !removed.has(rule.targetNodeId));
  const keptRules = existing.interactions.filter(keepRule);
  if (appended.length && nodes.length === 1 && nodes[0]?.kind === 'app' && !appended.some((node) => node.kind === 'app')) {
    nodes[0].children = [...(nodes[0].children ?? []), ...appended];
  } else {
    nodes.push(...appended);
  }
  return {
    tree: { nodes, interactions: [...keptRules, ...rules.filter(keepRule)] },
    addedRules: rules.length, skippedRules, removedNodes: removed.size,
    removedRules: existing.interactions.length - keptRules.length,
  };
}
