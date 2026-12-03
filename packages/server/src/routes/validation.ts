import {
  applyTemplateRequestSchema,
  cherryPickMergeRequestSchema,
  createExplorationRequestSchema,
  createTemplateRequestSchema,
  explorationBatchSchema,
  INTERACTION_ACTIONS,
  INTERACTION_TRIGGERS,
  SITE_NODE_KINDS,
  updateTemplateRequestSchema,
  VIEWPORT_PRESETS,
} from '@fk/shared';
import type {
  AppShellSchema,
  ApplyTemplateRequest,
  CherryPickMergeRequest,
  CreateExplorationRequest,
  CreateTemplateRequest,
  ExcelAssetEncoding,
  ExplorationBatchSchema,
  InteractionRule,
  NavItem,
  PageDocument,
  ProjectDocument,
  SaveSnapshotRequest,
  SiteTreeNode,
  SiteTreeSchema,
  UpdateTemplateRequest,
} from '@fk/shared';
import { assertSafeSegment, StorageError } from '../storage.js';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function pageIdFromParam(value: string): string {
  return assertSafeSegment(value, 'pageId');
}

export function htmlFilenameFromParam(value: string): string {
  if (!value.toLowerCase().endsWith('.html')) {
    throw new StorageError('invalid_path', `自由 HTML 块文件名必须以 .html 结尾：${value}`);
  }
  return assertSafeSegment(value, 'filename');
}

export function parseProject(body: unknown): ProjectDocument {
  if (
    !isRecord(body) ||
    typeof body.name !== 'string' ||
    !Array.isArray(body.pages) ||
    !Array.isArray(body.menu) ||
    typeof body.updatedAt !== 'string'
  ) {
    throw new StorageError('invalid_data', '项目数据不合法：需要 name/pages/menu/updatedAt 字段');
  }
  return body as unknown as ProjectDocument;
}

export function parsePage(body: unknown, pageId: string): PageDocument {
  if (
    !isRecord(body) ||
    typeof body.id !== 'string' ||
    typeof body.title !== 'string' ||
    typeof body.activeVariantId !== 'string' ||
    !Array.isArray(body.variants) ||
    typeof body.updatedAt !== 'string'
  ) {
    throw new StorageError('invalid_data', '页面数据不合法：需要 id/title/activeVariantId/variants/updatedAt 字段');
  }
  if (body.id !== pageId) {
    throw new StorageError('invalid_data', `pageId（${pageId}）与页面数据中的 id（${body.id}）不一致`);
  }
  return body as unknown as PageDocument;
}

export interface ParsedCreatePage {
  id: string;
  title: string;
  breadcrumb: string[];
}

export function parseCreatePage(body: unknown): ParsedCreatePage {
  if (!isRecord(body) || typeof body.id !== 'string' || typeof body.title !== 'string') {
    throw new StorageError('invalid_data', '新建页面需要 id 与 title 字段');
  }
  const id = assertSafeSegment(body.id.trim(), '页面 id');
  const title = body.title.trim() || id;
  const breadcrumb = Array.isArray(body.breadcrumb)
    ? body.breadcrumb.filter((item): item is string => typeof item === 'string')
    : [];
  return { id, title, breadcrumb };
}

const EXCEL_ASSET_EXTENSIONS = ['.csv', '.xlsx', '.json'] as const;

export function excelAssetNameFromParam(value: string): string {
  const name = assertSafeSegment(value, 'Excel 资产文件名');
  const lower = name.toLowerCase();
  if (!EXCEL_ASSET_EXTENSIONS.some((extension) => lower.endsWith(extension))) {
    throw new StorageError(
      'invalid_path',
      `Excel 资产仅支持 ${EXCEL_ASSET_EXTENSIONS.join(' / ')} 文件：${name}`,
    );
  }
  return name;
}

function parseNavItem(raw: unknown): NavItem {
  if (
    !isRecord(raw) ||
    typeof raw.id !== 'string' ||
    typeof raw.label !== 'string' ||
    typeof raw.pageId !== 'string' ||
    (raw.icon !== undefined && typeof raw.icon !== 'string') ||
    (raw.badge !== undefined && typeof raw.badge !== 'string')
  ) {
    throw new StorageError('invalid_data', '侧边栏菜单不合法：需要 id/label/pageId 字段');
  }
  if (raw.children !== undefined) {
    if (!Array.isArray(raw.children)) {
      throw new StorageError('invalid_data', '侧边栏菜单 children 必须是数组');
    }
    raw.children.forEach(parseNavItem);
  }
  return raw as unknown as NavItem;
}

export function parseAppShell(body: unknown): AppShellSchema {
  if (
    !isRecord(body) ||
    !isRecord(body.viewport) ||
    !isRecord(body.header) ||
    !isRecord(body.sidebar) ||
    !isRecord(body.contentSlot) ||
    !isRecord(body.pageOverrides)
  ) {
    throw new StorageError(
      'invalid_data',
      '应用壳层数据不合法：需要 viewport/header/sidebar/contentSlot/pageOverrides 字段',
    );
  }
  if (!VIEWPORT_PRESETS.includes(body.viewport.preset as (typeof VIEWPORT_PRESETS)[number])) {
    throw new StorageError('invalid_data', `viewport.preset 不合法：${String(body.viewport.preset)}`);
  }
  if (typeof body.viewport.width !== 'number' || typeof body.viewport.height !== 'number') {
    throw new StorageError('invalid_data', 'viewport 需要 width 与 height 数字字段');
  }
  if (
    typeof body.header.visible !== 'boolean' ||
    typeof body.header.height !== 'number' ||
    typeof body.header.title !== 'string' ||
    !Array.isArray(body.header.actions) ||
    typeof body.header.allowPageOverride !== 'boolean'
  ) {
    throw new StorageError('invalid_data', 'header 需要 visible/height/title/actions/allowPageOverride 字段');
  }
  if (
    typeof body.sidebar.visible !== 'boolean' ||
    typeof body.sidebar.width !== 'number' ||
    typeof body.sidebar.collapsedWidth !== 'number' ||
    typeof body.sidebar.collapsed !== 'boolean' ||
    typeof body.sidebar.collapsible !== 'boolean' ||
    !Array.isArray(body.sidebar.items)
  ) {
    throw new StorageError(
      'invalid_data',
      'sidebar 需要 visible/width/collapsedWidth/collapsed/collapsible/items 字段',
    );
  }
  body.sidebar.items.forEach(parseNavItem);
  if (
    (body.contentSlot.mode !== 'fill' && body.contentSlot.mode !== 'custom') ||
    typeof body.contentSlot.padding !== 'number'
  ) {
    throw new StorageError('invalid_data', 'contentSlot 需要 mode(fill|custom) 与 padding 字段');
  }
  return body as unknown as AppShellSchema;
}

function parseSiteNode(raw: unknown): SiteTreeNode {
  if (
    !isRecord(raw) ||
    typeof raw.id !== 'string' ||
    typeof raw.label !== 'string' ||
    !SITE_NODE_KINDS.includes(raw.kind as (typeof SITE_NODE_KINDS)[number]) ||
    (raw.refId !== undefined && typeof raw.refId !== 'string')
  ) {
    throw new StorageError('invalid_data', '站点树节点不合法：需要 id/label/kind 字段');
  }
  if (raw.children !== undefined) {
    if (!Array.isArray(raw.children)) {
      throw new StorageError('invalid_data', '站点树节点 children 必须是数组');
    }
    raw.children.forEach(parseSiteNode);
  }
  return raw as unknown as SiteTreeNode;
}

function parseInteractionRule(raw: unknown): InteractionRule {
  if (
    !isRecord(raw) ||
    typeof raw.id !== 'string' ||
    typeof raw.sourceNodeId !== 'string' ||
    !INTERACTION_TRIGGERS.includes(raw.trigger as (typeof INTERACTION_TRIGGERS)[number]) ||
    !INTERACTION_ACTIONS.includes(raw.action as (typeof INTERACTION_ACTIONS)[number]) ||
    (raw.targetNodeId !== undefined && typeof raw.targetNodeId !== 'string') ||
    (raw.payload !== undefined && !isRecord(raw.payload))
  ) {
    throw new StorageError(
      'invalid_data',
      '交互规则不合法：需要 id/sourceNodeId/trigger/action 字段，trigger 与 action 必须在枚举范围内',
    );
  }
  return raw as unknown as InteractionRule;
}

export function parseSiteTree(body: unknown): SiteTreeSchema {
  if (!isRecord(body) || !Array.isArray(body.nodes) || !Array.isArray(body.interactions)) {
    throw new StorageError('invalid_data', '站点树数据不合法：需要 nodes 与 interactions 数组');
  }
  body.nodes.forEach(parseSiteNode);
  body.interactions.forEach(parseInteractionRule);
  return body as unknown as SiteTreeSchema;
}

export interface ParsedExcelAsset {
  name: string;
  content: string;
  encoding: ExcelAssetEncoding;
}

export function parseExcelAsset(body: unknown): ParsedExcelAsset {
  if (!isRecord(body) || typeof body.name !== 'string' || typeof body.content !== 'string') {
    throw new StorageError('invalid_data', 'Excel 资产需要 name 与 content 字段');
  }
  const name = excelAssetNameFromParam(body.name.trim());
  let encoding: ExcelAssetEncoding = 'utf8';
  if (body.encoding !== undefined) {
    if (body.encoding !== 'utf8' && body.encoding !== 'base64') {
      throw new StorageError('invalid_data', 'Excel 资产 encoding 仅支持 utf8 或 base64');
    }
    encoding = body.encoding;
  }
  return { name, content: body.content, encoding };
}

export function parseSaveSnapshot(body: unknown): SaveSnapshotRequest {
  if (!isRecord(body) || typeof body.name !== 'string' || body.name.trim() === '') {
    throw new StorageError('invalid_data', '保存快照需要 name 字段');
  }
  if (body.note !== undefined && typeof body.note !== 'string') {
    throw new StorageError('invalid_data', 'note 字段必须是字符串');
  }
  const request: SaveSnapshotRequest = { name: body.name.trim() };
  if (typeof body.note === 'string' && body.note.trim() !== '') request.note = body.note.trim();
  return request;
}

export function templateIdFromParam(value: string): string {
  return assertSafeSegment(value, 'templateId');
}

export function explorationIdFromParam(value: string): string {
  return assertSafeSegment(value, 'explorationId');
}

interface ZodIssueLike {
  path?: PropertyKey[];
  message?: string;
}

export function zodErrorMessage(error: unknown, fallback = '字段校验失败'): string {
  if (!isRecord(error) || !Array.isArray((error as { issues?: unknown }).issues)) return fallback;
  const issues = (error as { issues: ZodIssueLike[] }).issues;
  const first = issues[0];
  if (!first) return fallback;
  const path = Array.isArray(first.path) && first.path.length > 0 ? `${first.path.join('.')}: ` : '';
  return `${path}${first.message ?? fallback}`;
}

export function parseCreateTemplate(body: unknown): CreateTemplateRequest {
  const result = createTemplateRequestSchema.safeParse(body);
  if (!result.success) {
    throw new StorageError('invalid_data', `模板数据不合法：${zodErrorMessage(result.error)}`);
  }
  return result.data;
}

export function parseUpdateTemplate(body: unknown): UpdateTemplateRequest {
  const result = updateTemplateRequestSchema.safeParse(body);
  if (!result.success) {
    throw new StorageError('invalid_data', `模板更新数据不合法：${zodErrorMessage(result.error)}`);
  }
  return result.data;
}

export function parseApplyTemplate(body: unknown): ApplyTemplateRequest {
  const result = applyTemplateRequestSchema.safeParse(body);
  if (!result.success) {
    throw new StorageError('invalid_data', `套用模板请求不合法：${zodErrorMessage(result.error)}`);
  }
  return result.data;
}

export function parseCreateExploration(body: unknown): CreateExplorationRequest {
  const result = createExplorationRequestSchema.safeParse(body);
  if (!result.success) {
    throw new StorageError('invalid_data', `探索批次数据不合法：${zodErrorMessage(result.error)}`);
  }
  return result.data;
}

export function parseExplorationBatch(value: unknown, label = '探索批次文件'): ExplorationBatchSchema {
  const result = explorationBatchSchema.safeParse(value);
  if (!result.success) {
    throw new StorageError('invalid_data', `${label}不合法：${zodErrorMessage(result.error)}`);
  }
  return result.data;
}

export function parseCherryPickMerge(body: unknown): CherryPickMergeRequest {
  const result = cherryPickMergeRequestSchema.safeParse(body);
  if (!result.success) {
    throw new StorageError('invalid_data', `跨方案拼装请求不合法：${zodErrorMessage(result.error)}`);
  }
  return result.data;
}
