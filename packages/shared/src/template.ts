import { z } from 'zod';
import { createId } from './defaults.js';
import { isBlockTree, VIEWPORT_PRESETS } from './schema.js';
import type {
  AppShellHeader,
  AppShellSidebar,
  AppShellViewport,
  BlockNode,
  NavItem,
  PageDocument,
} from './schema.js';
import { cloneBlocksWithIds, countBlocks } from './tree.js';

export const TEMPLATE_CATEGORIES = ['shell', 'module-group', 'page-skeleton'] as const;

export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

export interface TemplateSlot {
  id: string;
  label: string;
  insertIndex: number;
  placeholder?: string;
}

export interface TemplateShellSnapshot {
  header?: AppShellHeader;
  sidebar?: AppShellSidebar;
  viewport?: AppShellViewport;
}

export interface TemplateSchema {
  id: string;
  name: string;
  description?: string;
  category: TemplateCategory;
  tags: string[];
  shellSnapshot?: TemplateShellSnapshot;
  blocks: BlockNode[];
  slots?: TemplateSlot[];
  createdAt: string;
  updatedAt: string;
}

export interface TemplateListItem extends TemplateSchema {
  blockCount: number;
  slotCount: number;
}

export interface CreateTemplateRequest {
  id?: string;
  name: string;
  description?: string;
  category: TemplateCategory;
  tags?: string[];
  shellSnapshot?: TemplateShellSnapshot;
  blocks: BlockNode[];
  slots?: TemplateSlot[];
}

export interface UpdateTemplateRequest {
  name?: string;
  description?: string;
  category?: TemplateCategory;
  tags?: string[];
  shellSnapshot?: TemplateShellSnapshot;
  blocks?: BlockNode[];
  slots?: TemplateSlot[];
}

export type ApplyTemplateMode = 'append' | 'replace';

export interface ApplyTemplateRequest {
  pageId: string;
  mode: ApplyTemplateMode;
  targetVariantId?: string;
  insertIndex?: number;
}

export interface ApplyTemplateResponse {
  templateId: string;
  page: PageDocument;
  insertedBlockCount: number;
}

export const blockTreeSchema = z.custom<BlockNode>(isBlockTree, '积木节点不合法：需要 id/type/props，children 必须是合法积木数组');

const navItemSchema: z.ZodType<NavItem> = z.lazy(() =>
  z.looseObject({
    id: z.string().min(1),
    label: z.string().min(1),
    pageId: z.string().min(1),
    icon: z.string().optional(),
    badge: z.string().optional(),
    children: z.array(navItemSchema).optional(),
  }),
);

export const templateShellSnapshotSchema = z.looseObject({
  header: z
    .looseObject({
      visible: z.boolean(),
      height: z.number(),
      title: z.string(),
      actions: z.array(
        z.looseObject({ id: z.string().min(1), label: z.string(), actionId: z.string().optional() }),
      ),
      allowPageOverride: z.boolean(),
    })
    .optional(),
  sidebar: z
    .looseObject({
      visible: z.boolean(),
      width: z.number(),
      collapsedWidth: z.number(),
      collapsed: z.boolean(),
      collapsible: z.boolean(),
      items: z.array(navItemSchema),
    })
    .optional(),
  viewport: z
    .looseObject({
      preset: z.enum(VIEWPORT_PRESETS),
      width: z.number(),
      height: z.number(),
    })
    .optional(),
});

export const templateSlotSchema = z.looseObject({
  id: z.string().min(1),
  label: z.string().min(1),
  insertIndex: z.number().int().min(0),
  placeholder: z.string().optional(),
});

export const templateSchema = z.looseObject({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  category: z.enum(TEMPLATE_CATEGORIES),
  tags: z.array(z.string()),
  shellSnapshot: templateShellSnapshotSchema.optional(),
  blocks: z.array(blockTreeSchema),
  slots: z.array(templateSlotSchema).optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const createTemplateRequestSchema = z.looseObject({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1),
  description: z.string().optional(),
  category: z.enum(TEMPLATE_CATEGORIES),
  tags: z.array(z.string()).optional(),
  shellSnapshot: templateShellSnapshotSchema.optional(),
  blocks: z.array(blockTreeSchema),
  slots: z.array(templateSlotSchema).optional(),
});

export const updateTemplateRequestSchema = z.looseObject({
  name: z.string().trim().min(1).optional(),
  description: z.string().optional(),
  category: z.enum(TEMPLATE_CATEGORIES).optional(),
  tags: z.array(z.string()).optional(),
  shellSnapshot: templateShellSnapshotSchema.optional(),
  blocks: z.array(blockTreeSchema).optional(),
  slots: z.array(templateSlotSchema).optional(),
});

export const applyTemplateRequestSchema = z.looseObject({
  pageId: z.string().min(1),
  mode: z.enum(['append', 'replace']),
  targetVariantId: z.string().min(1).optional(),
  insertIndex: z.number().int().min(0).optional(),
});

function cloneDeep<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function instantiateTemplateBlocks(
  blocks: BlockNode[],
  makeId: (prefix: string) => string = createId,
): BlockNode[] {
  return cloneBlocksWithIds(blocks, makeId);
}

export function createTemplate(input: CreateTemplateRequest): TemplateSchema {
  const now = new Date().toISOString();
  const template: TemplateSchema = {
    id: input.id?.trim() || createId('tpl'),
    name: input.name.trim(),
    category: input.category,
    tags: [...(input.tags ?? [])],
    blocks: instantiateTemplateBlocks(input.blocks),
    createdAt: now,
    updatedAt: now,
  };
  const description = input.description?.trim();
  if (description) template.description = description;
  if (input.shellSnapshot) template.shellSnapshot = cloneDeep(input.shellSnapshot);
  if (input.slots?.length) template.slots = cloneDeep(input.slots);
  return template;
}

export function summarizeTemplate(template: TemplateSchema): TemplateListItem {
  return {
    ...template,
    blockCount: countBlocks(template.blocks),
    slotCount: template.slots?.length ?? 0,
  };
}
