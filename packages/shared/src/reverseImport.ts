import { z } from 'zod';
import { createBlock, DEFAULT_BLOCK_PROPS } from './defaults.js';
import { CHART_KINDS, INTERACTION_ACTIONS, NOTICE_KINDS, isBlockType } from './schema.js';
import type { BlockNode, BlockType, SnapshotMeta } from './schema.js';

const text = z.string();
const id = text.trim().min(1);
const num = z.number();
const bool = z.boolean();
const option = z.object({ label: text, value: text });
const tone = z.enum(['default', 'success', 'warning', 'danger', 'info']);
const action = z.object({
  id, label: text, actionId: text.optional(), variant: z.enum(['primary', 'default', 'danger']).optional(),
  binding: z.object({
    action: z.enum(INTERACTION_ACTIONS),
    payload: z.object({
      pageId: text.optional(), tabId: text.optional(), modalBlockId: text.optional(),
      drawerBlockId: text.optional(), tooltipBlockId: text.optional(), excelBlockId: text.optional(),
      templateAssetPath: text.optional(), fileName: text.optional(), message: text.optional(),
      sourceActionId: text.optional(), sourceValue: text.optional(), note: text.optional(),
    }).optional(),
  }).optional(),
});
const cell = z.union([text, num, bool, z.null()]);
const field = z.object({
  id, label: text, controlType: z.enum(['input', 'textarea', 'number', 'select', 'date', 'radioCards', 'switch']),
  required: bool.optional(), placeholder: text.optional(), value: cell.optional(),
  options: z.array(option).optional(), span: z.literal([1, 2, 3]).optional(), hint: text.optional(),
});
const dropdownOption = option.extend({ get children() { return z.array(dropdownOption).optional(); } });

const propSchemas = {
  PageHeader: z.object({ breadcrumb: z.array(text), title: text, description: text.optional(), actions: z.array(action) }),
  KpiGroup: z.object({ columns: z.literal([2, 3, 4, 5, 6]), items: z.array(z.object({
    id, label: text, value: text, unit: text.optional(), delta: text.optional(), tone: tone.optional(), deltaTone: tone.optional(),
  })) }),
  Chart: z.object({ kind: z.enum(CHART_KINDS), title: text, unit: text.optional(), points: z.array(z.object({ id, label: text, value: num })) }),
  ActionBar: z.object({ actions: z.array(action) }),
  Notice: z.object({ kind: z.enum(NOTICE_KINDS), title: text, description: text.optional() }),
  StatusTabs: z.object({ activeTabId: text, tabs: z.array(z.object({ id, label: text, count: num.optional() })), actions: z.array(action).optional() }),
  FilterBar: z.object({ items: z.array(z.object({
    id, label: text, controlType: z.enum(['input', 'select', 'date', 'radioCards']),
    placeholder: text.optional(), value: text.optional(), options: z.array(option).optional(),
  })), showQuery: bool.optional(), showReset: bool.optional() }),
  DataTable: z.object({
    columns: z.array(z.object({
      id, key: text, title: text, type: z.enum(['text', 'number', 'status', 'action']),
      width: num.optional(), align: z.enum(['left', 'center', 'right']).optional(),
      statusMap: z.array(z.object({ value: text, label: text, tone })).optional(),
      actions: z.array(text).optional(),
    })),
    rows: z.array(z.object({ id, cells: z.record(text, cell) })),
    selectable: bool.optional(), showPagination: bool.optional(), total: num.optional(),
    pageSize: num.int().positive().optional(), emptyText: text.optional(),
  }),
  FormSection: z.object({ title: text.optional(), columns: z.literal([1, 2, 3]), fields: z.array(field) }),
  GridContainer: z.object({ layout: z.enum(['two-col', 'three-col', 'left-wide', 'right-wide']), gap: num.optional() }),
  FreeHtmlBlock: z.object({ mode: z.literal('inline'), html: text, height: num.positive().optional() }),
  'modal-drawer': z.object({
    mode: z.enum(['modal', 'drawer']), triggerLabel: text, title: text, width: num.optional(),
    description: text.optional(), content: text.optional(), fields: z.array(field).optional(),
  }),
  'dropdown-select': z.object({
    label: text, placeholder: text.optional(), multiple: bool, searchable: bool,
    value: z.union([text, z.array(text)]).optional(), options: z.array(dropdownOption),
  }),
  'tooltip-field': z.object({
    label: text, value: text, trigger: z.enum(['hover', 'click']),
    popoverTitle: text.optional(), popoverContent: text, required: bool.optional(),
  }),
  'excel-action': z.object({
    buttonText: text, fileName: text, columns: z.array(z.object({ key: text, title: text, width: num.optional() })),
    sampleRows: z.array(z.record(text, cell)), templateAssetPath: text.optional(),
  }),
} satisfies Record<BlockType, z.ZodType>;

export const reverseSectionSchema = z.object({
  id: id.optional(), type: id, label: text.optional(), html: text.optional(),
  props: z.record(text, z.unknown()).optional(),
  hidden: bool.optional(), locked: bool.optional(), marked: bool.optional(),
  layout: z.object({
    fillRemaining: bool.optional(), minHeight: num.optional(), colSpan: num.optional(), responsive: bool.optional(),
  }).optional(),
  get children() { return z.array(reverseSectionSchema).optional(); },
});

const reversePageSchema = z.object({
  id, title: id, breadcrumb: z.array(text).optional(),
  blocks: z.array(reverseSectionSchema).optional(), html: text.optional(),
  activeVariantId: id.optional(),
  variantStates: z.array(z.object({ id, name: id, blockIds: z.array(id) })).optional(),
  variants: z.array(z.object({ id, name: id, blocks: z.array(reverseSectionSchema) })).min(1).optional(),
}).refine((page) => page.blocks !== undefined || page.variants !== undefined || Boolean(page.html?.trim()),
  '页面需要 blocks、variants 或 HTML');

/** R21 handoff. IDs referenced by appShell and siteTree use the IDs in this input. */
export const reverseImportDocumentSchema = z.object({
  version: z.literal(1).default(1),
  pages: z.array(reversePageSchema).min(1),
  appShell: z.object({
    viewport: z.record(text, z.unknown()).optional(), header: z.record(text, z.unknown()).optional(),
    sidebar: z.record(text, z.unknown()).optional(), contentSlot: z.record(text, z.unknown()).optional(),
    pageOverrides: z.record(text, z.unknown()).optional(),
  }).optional(),
  siteTree: z.unknown().optional(),
});

export type ReverseImportDocument = z.input<typeof reverseImportDocumentSchema>;
export type ReverseSection = z.infer<typeof reverseSectionSchema>;
export type ReverseImportMode = 'append' | 'overwrite';
export type ReverseImportSource = { file: string } | { text: string; filename?: string };
export interface ReverseImportRequest {
  source: ReverseImportSource;
  mode: ReverseImportMode;
  /** Zero-based positions in the source pages array. */
  selected?: number[];
}
export interface ReverseImportCommitRequest extends ReverseImportRequest {
  revision: string;
  deriveVariant?: boolean;
}
export interface ReverseImportBlockPreview {
  id: string;
  label?: string;
  type: BlockType;
  fallback: boolean;
  depth: number;
}
export interface ReverseImportPagePreview {
  index: number;
  pageId: string;
  title: string;
  action: 'create' | 'overwrite';
  blocks: ReverseImportBlockPreview[];
}
export interface ReverseImportPreview {
  revision: string;
  pages: ReverseImportPagePreview[];
  shell: {
    headerTitle?: string;
    settings: string[];
    menus: Array<{ label: string; pageId: string }>;
  };
  interactionCount: number;
  skippedInteractions: number;
  removedTreeNodes: number;
  removedInteractionRules: number;
  skippedUnselectedMenuItems: number;
  skippedUnselectedBindings: number;
}
export interface ReverseImportResult {
  pages: Array<{ pageId: string; original: SnapshotMeta; beforeOverwrite?: SnapshotMeta; derivedVariantId?: string }>;
  shellUpdated: boolean;
  configBackups: string[];
}

const aliases: Record<string, BlockType> = {
  'page-header': 'PageHeader', 'kpi-group': 'KpiGroup', 'kpi-card': 'KpiGroup',
  'status-tabs': 'StatusTabs', 'filter-bar': 'FilterBar', 'data-table': 'DataTable',
  'form-section': 'FormSection', 'grid-container': 'GridContainer', 'free-html': 'FreeHtmlBlock',
  header: 'PageHeader', tabs: 'StatusTabs', table: 'DataTable', form: 'FormSection',
  grid: 'GridContainer', modal: 'modal-drawer', drawer: 'modal-drawer', html: 'FreeHtmlBlock',
};

export function reserveImportId(preferred: string, used: Set<string>): string {
  let candidate = preferred;
  for (let suffix = 2; used.has(candidate.toLowerCase()); suffix += 1) candidate = `${preferred}-${suffix}`;
  used.add(candidate.toLowerCase());
  return candidate;
}

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function convertReverseBlocks(
  sections: ReverseSection[],
): { blocks: BlockNode[]; preview: ReverseImportBlockPreview[]; refs: Map<string, string> } {
  const used = new Set<string>();
  const refs = new Map<string, string>();
  const preview: ReverseImportBlockPreview[] = [];

  const convert = (section: ReverseSection, depth: number): BlockNode => {
    const alias = section.type.toLowerCase();
    const type = isBlockType(section.type) ? section.type : Object.hasOwn(aliases, alias) ? aliases[alias] : undefined;
    const html = section.html ?? (typeof section.props?.html === 'string' ? section.props.html : undefined);
    const parsed = type && propSchemas[type].safeParse({
      ...DEFAULT_BLOCK_PROPS[type],
      ...(type === 'modal-drawer' && alias === 'drawer' ? { mode: 'drawer' } : {}),
      ...section.props,
      ...(type === 'FreeHtmlBlock' ? { mode: 'inline', html } : {}),
    });
    const hasChildren = Boolean(section.children?.length);
    const canMap = parsed?.success && (!hasChildren || type === 'GridContainer' || type === 'modal-drawer');
    const block = canMap && type ? { type, props: parsed.data } as BlockNode : createBlock('FreeHtmlBlock', {
      mode: 'inline',
      html: html ?? `<pre>${escapeHtml(JSON.stringify(section, null, 2))}</pre>`,
      height: typeof section.props?.height === 'number' && section.props.height > 0 ? section.props.height : undefined,
    });
    if (block.type === 'FreeHtmlBlock') block.props.sandboxed = true;

    block.id = reserveImportId(section.id ?? `block-${used.size + 1}`, used);
    if (section.id && !refs.has(section.id)) refs.set(section.id, block.id);
    if (section.hidden !== undefined) block.hidden = section.hidden;
    if (section.marked !== undefined) block.marked = section.marked;
    if (section.locked !== undefined) block.locked = section.locked;
    if (section.layout) block.layout = section.layout;
    preview.push({ id: block.id, label: section.label, type: block.type, fallback: block.type === 'FreeHtmlBlock', depth });
    if (canMap && hasChildren) block.children = section.children!.map((child) => convert(child, depth + 1));
    return block;
  };
  return { blocks: sections.map((section) => convert(section, 0)), preview, refs };
}
