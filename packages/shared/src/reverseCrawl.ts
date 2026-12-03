import { z } from 'zod';
import { createDefaultAppShell } from './defaults.js';
import { BLOCK_TYPES, INTERACTION_ACTIONS, INTERACTION_TRIGGERS, SITE_NODE_KINDS } from './schema.js';
import type { AppShellSchema, NavItem, SiteTreeNode } from './schema.js';

export const REVERSE_IMPORTS_DIR = 'reverse-imports';
export const reverseImportIdSchema = z.string().regex(/^(?!con$|prn$|aux$|nul$|com[1-9]$|lpt[1-9]$)[a-z0-9][a-z0-9_-]{0,79}$/i);
const label = z.string().trim().min(1);
const evidence = z.enum(['observed', 'declared', 'inferred']);
const timestamp = z.iso.datetime({ offset: true });

const siteNodeSchema: z.ZodType<SiteTreeNode> = z.strictObject({
  id: label,
  kind: z.enum(SITE_NODE_KINDS),
  label,
  refId: label.optional(),
  children: z.array(z.lazy(() => siteNodeSchema)).optional(),
});

const interactionSchema = z.strictObject({
  id: label,
  sourceNodeId: label,
  targetNodeId: label,
  trigger: z.enum(INTERACTION_TRIGGERS),
  action: z.enum(INTERACTION_ACTIONS),
  payload: z.strictObject({
    pageId: label.optional(),
    tabId: label.optional(),
    modalBlockId: label.optional(),
    drawerBlockId: label.optional(),
    tooltipBlockId: label.optional(),
    excelBlockId: label.optional(),
    templateAssetPath: label.optional(),
    fileName: label.optional(),
    message: label.optional(),
    sourceActionId: label.optional(),
    sourceValue: z.string().optional(),
    note: label.optional(),
  }).optional(),
  evidence,
});

const navSchema: z.ZodType<NavItem> = z.strictObject({
  id: label,
  label,
  pageId: z.string(),
  icon: label.optional(),
  badge: label.optional(),
  children: z.array(z.lazy(() => navSchema)).optional(),
});

const sourceSchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('url'), url: z.url({ protocol: /^https?$/ }) }),
  z.strictObject({ mode: z.literal('html'), path: label }),
  z.strictObject({ mode: z.literal('source'), path: label }),
]);

const pageSchema = z.strictObject({
  id: label,
  title: label,
  route: label.startsWith('/'),
  breadcrumb: z.array(label),
  sourceFile: label.optional(),
  activeVariantId: label,
  updatedAt: timestamp,
  blocks: z.array(z.strictObject({
    id: label,
    type: z.enum(BLOCK_TYPES),
    label,
    summary: z.string(),
    html: z.string().optional(),
    parentId: label.optional(),
    mode: z.enum(['modal', 'drawer']).optional(),
    evidence,
  })),
  variants: z.array(z.strictObject({
    id: label,
    name: label,
    blockIds: z.array(label),
    evidence,
  })).min(1),
});

export const reverseCrawlResultSchema = z.strictObject({
  version: z.literal(1),
  id: reverseImportIdSchema,
  title: label,
  source: sourceSchema,
  capturedAt: timestamp,
  shell: z.strictObject({
    header: z.strictObject({ title: label, actions: z.array(z.strictObject({ id: label, label })) }).nullable(),
    navigation: z.array(navSchema),
  }),
  siteTree: z.strictObject({
    nodes: z.array(siteNodeSchema).min(1),
    interactions: z.array(interactionSchema),
  }),
  pages: z.array(pageSchema).min(1),
  coverage: z.strictObject({ visited: z.number().int().nonnegative(), notes: z.array(label) }),
}).superRefine((snapshot, ctx) => {
  const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
  const nodes = new Map<string, z.infer<typeof siteNodeSchema>>();
  const walk = (children: z.infer<typeof siteNodeSchema>[]) => {
    for (const node of children) {
      if (nodes.has(node.id)) issue(['siteTree', 'nodes'], `重复节点 ${node.id}`);
      nodes.set(node.id, node);
      walk(node.children ?? []);
    }
  };
  walk(snapshot.siteTree.nodes);

  const edgeIds = new Set<string>();
  for (const edge of snapshot.siteTree.interactions) {
    if (edgeIds.has(edge.id) || !nodes.has(edge.sourceNodeId) || !nodes.has(edge.targetNodeId)) {
      issue(['siteTree', 'interactions'], `连线 ID 重复或端点不存在 ${edge.id}`);
    }
    edgeIds.add(edge.id);
  }

  const pageIds = new Set<string>();
  const routes = new Set<string>();
  for (const [index, page] of snapshot.pages.entries()) {
    const path = ['pages', index];
    if (pageIds.has(page.id) || routes.has(page.route) || nodes.get(page.id)?.kind !== 'page') {
      issue(path, `页面 ID 或路由重复，或树中缺少页面 ${page.id}`);
    }
    pageIds.add(page.id);
    routes.add(page.route);
    const blocks = new Map(page.blocks.map((block) => [block.id, block]));
    for (const block of page.blocks) {
      const node = nodes.get(block.id);
      if (node?.refId !== block.id || !['block', 'overlay', 'tab'].includes(node.kind)) {
        issue(path, `找不到模组节点 ${block.id}`);
      }
      const parents = new Set([block.id]);
      for (let parent = block.parentId; parent; parent = blocks.get(parent)?.parentId) {
        if (!blocks.has(parent) || parents.has(parent)) {
          issue(path, `模组父节点无效 ${block.id}`);
          break;
        }
        parents.add(parent);
      }
    }
    const variants = new Set(page.variants.map((variant) => variant.id));
    if (blocks.size !== page.blocks.length || variants.size !== page.variants.length ||
        !variants.has(page.activeVariantId) ||
        page.variants.some((variant) => variant.blockIds.some((id) => !blocks.has(id)))) {
      issue(path, '模组或状态 ID 重复，或状态引用不存在');
    }
  }
  for (const node of nodes.values()) {
    if (node.kind === 'page' && (node.refId !== node.id || !pageIds.has(node.id))) {
      issue(['siteTree', 'nodes'], `无效页面引用 ${node.id}`);
    }
  }
  const navIds = new Set<string>();
  const validateNav = (items: z.infer<typeof navSchema>[]) => {
    for (const item of items) {
      if (navIds.has(item.id) || (item.pageId && !pageIds.has(item.pageId))) {
        issue(['shell', 'navigation'], `导航 ID 重复或页面不存在 ${item.id}`);
      }
      navIds.add(item.id);
      validateNav(item.children ?? []);
    }
  };
  validateNav(snapshot.shell.navigation);
});

export type ReverseCrawlResult = z.infer<typeof reverseCrawlResultSchema>;
export type ReverseCrawlPage = ReverseCrawlResult['pages'][number];
export type ReverseCrawlBlock = ReverseCrawlPage['blocks'][number];
export type ReverseCrawlInteraction = ReverseCrawlResult['siteTree']['interactions'][number];
export type ReverseImportListItem = Pick<ReverseCrawlResult, 'id' | 'title' | 'source' | 'capturedAt'> & {
  pageCount: number;
};

export function summarizeReverseImport(snapshot: ReverseCrawlResult): ReverseImportListItem {
  const { id, title, source, capturedAt, pages } = snapshot;
  return { id, title, source, capturedAt, pageCount: pages.length };
}

/** R22 可直接使用壳层、树与页面草案。模组摘要保留类型、层级、状态和证据。 */
export function mapReverseCrawl(snapshot: ReverseCrawlResult) {
  const defaults = createDefaultAppShell();
  const appShell = {
    viewport: { ...defaults.viewport },
    header: {
      ...defaults.header,
      visible: snapshot.shell.header !== null,
      title: snapshot.shell.header?.title ?? '',
      actions: snapshot.shell.header?.actions ?? [],
    },
    sidebar: { ...defaults.sidebar, visible: snapshot.shell.navigation.length > 0, items: snapshot.shell.navigation },
    contentSlot: { ...defaults.contentSlot },
    pageOverrides: defaults.pageOverrides,
  } satisfies AppShellSchema;
  return { appShell, siteTree: snapshot.siteTree, pages: snapshot.pages };
}
