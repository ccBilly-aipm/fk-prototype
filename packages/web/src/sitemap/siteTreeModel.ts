import type {
  InteractionAction,
  InteractionPayload,
  InteractionRule,
  InteractionTrigger,
  SiteNodeKind,
  SiteTreeNode,
} from '@fk/shared';
import { findSiteNode } from '../store/siteTreeStore';

export const SITE_KIND_LABELS: Record<SiteNodeKind, string> = {
  app: '应用',
  nav: '菜单',
  page: '页面',
  tab: 'Tab',
  block: '模组',
  overlay: '弹层',
};

export const SITE_KIND_STYLES: Record<SiteNodeKind, { accent: string; chip: string }> = {
  app: { accent: 'bg-ink', chip: 'bg-fill text-ink-2' },
  nav: { accent: 'bg-brand', chip: 'bg-brand-soft text-brand' },
  page: { accent: 'bg-success', chip: 'bg-success-soft text-success' },
  tab: { accent: 'bg-[#7b61ff]', chip: 'bg-[#f1edff] text-[#6b4eff]' },
  block: { accent: 'bg-warning-icon', chip: 'bg-warning-soft text-warning' },
  overlay: { accent: 'bg-danger', chip: 'bg-danger-soft text-danger' },
};

export const TRIGGER_LABELS: Record<InteractionTrigger, string> = {
  click: '点击',
  hover: '悬浮',
  change: '变更',
};

export const ACTION_LABELS: Record<InteractionAction, string> = {
  'navigate-page': '切页',
  'switch-tab': '切 Tab',
  'show-state': '切换状态',
  'open-modal': '弹弹窗',
  'open-drawer': '开抽屉',
  'show-tooltip': '悬浮说明',
  'download-excel': '下载 Excel',
  'show-toast': '显示提示',
};

export const ACTION_COLORS: Record<InteractionAction, string> = {
  'navigate-page': '#3370ff',
  'switch-tab': '#7b61ff',
  'show-state': '#5454b0',
  'open-modal': '#d25f00',
  'open-drawer': '#0f8f9d',
  'show-tooltip': '#646a73',
  'download-excel': '#00a870',
  'show-toast': '#327a86',
};

export interface ActionPayloadField {
  key: keyof InteractionPayload;
  label: string;
  placeholder: string;
}

export const ACTION_PAYLOAD_FIELDS: Record<InteractionAction, ActionPayloadField[]> = {
  'navigate-page': [
    { key: 'pageId', label: '目标页面 pageId', placeholder: '例如 account-claim' },
  ],
  'switch-tab': [
    { key: 'tabId', label: '目标 Tab ID', placeholder: '例如 tab-pending' },
  ],
  'show-state': [],
  'open-modal': [
    { key: 'modalBlockId', label: '弹窗积木 ID', placeholder: '例如 claim-modal-import' },
  ],
  'open-drawer': [
    { key: 'drawerBlockId', label: '抽屉积木 ID', placeholder: '例如 claim-drawer-edit' },
  ],
  'show-tooltip': [
    { key: 'tooltipBlockId', label: '悬浮说明积木 ID', placeholder: '例如 claim-tooltip-amount' },
  ],
  'show-toast': [{ key: 'message', label: '提示文案', placeholder: '例如 操作成功' }],
  'download-excel': [
    { key: 'templateAssetPath', label: 'Excel 模板路径', placeholder: '例如 assets/excel/template.csv' },
    { key: 'fileName', label: '下载文件名', placeholder: '例如 账号归属 2026-11.xlsx' },
  ],
};

export function ruleBadgeLabel(rule: InteractionRule): string {
  return `${TRIGGER_LABELS[rule.trigger]} → ${ACTION_LABELS[rule.action]}`;
}

export function defaultChildKind(parent: SiteNodeKind): SiteNodeKind {
  const next: Record<SiteNodeKind, SiteNodeKind> = {
    app: 'nav',
    nav: 'page',
    page: 'tab',
    tab: 'block',
    block: 'overlay',
    overlay: 'block',
  };
  return next[parent];
}

export function ruleTargetLabel(nodes: SiteTreeNode[], rule: InteractionRule): string {
  const target = rule.targetNodeId ? findSiteNode(nodes, rule.targetNodeId) : undefined;
  if (target) return target.label;
  if (rule.payload?.pageId) return `页面 ${rule.payload.pageId}`;
  return '未指定目标';
}

export function siteNodePath(nodes: SiteTreeNode[], nodeId: string): SiteTreeNode[] {
  const walk = (list: SiteTreeNode[], trail: SiteTreeNode[]): SiteTreeNode[] | null => {
    for (const node of list) {
      const nextTrail = [...trail, node];
      if (node.id === nodeId) return nextTrail;
      const hit = node.children?.length ? walk(node.children, nextTrail) : null;
      if (hit) return hit;
    }
    return null;
  };
  return walk(nodes, []) ?? [];
}

function firstPageRef(node: SiteTreeNode): string | null {
  if (node.kind === 'page' && node.refId) return node.refId;
  for (const child of node.children ?? []) {
    const hit = firstPageRef(child);
    if (hit) return hit;
  }
  return null;
}

export interface SiteJumpTarget {
  pageId: string;
  blockId?: string;
}

// 双击节点时回到画布：page 用自身 refId，block/overlay 用最近页面 + 自身 refId，nav 用第一个子页面
export function resolveSiteNodeJump(nodes: SiteTreeNode[], nodeId: string): SiteJumpTarget | null {
  const walk = (
    list: SiteTreeNode[],
    context: string | null,
  ): { node: SiteTreeNode; pageContext: string | null } | null => {
    for (const node of list) {
      const isPage = node.kind === 'page' && Boolean(node.refId);
      const nextContext = isPage ? node.refId! : context;
      if (node.id === nodeId) return { node, pageContext: nextContext };
      if (node.children?.length) {
        const hit = walk(node.children, nextContext);
        if (hit) return hit;
      }
    }
    return null;
  };

  const hit = walk(nodes, null);
  if (!hit) return null;
  const { node, pageContext } = hit;

  if (node.kind === 'app') return null;
  const pageId = node.kind === 'nav' ? firstPageRef(node) ?? pageContext : pageContext;
  if (!pageId) return null;
  if ((node.kind === 'block' || node.kind === 'overlay') && node.refId) {
    return { pageId, blockId: node.refId };
  }
  return { pageId };
}

export function payloadRefFieldOf(action: InteractionAction): keyof InteractionPayload | null {
  switch (action) {
    case 'navigate-page':
      return 'pageId';
    case 'switch-tab':
      return 'tabId';
    case 'open-modal':
      return 'modalBlockId';
    case 'open-drawer':
      return 'drawerBlockId';
    case 'show-tooltip':
      return 'tooltipBlockId';
    case 'download-excel':
    case 'show-state':
    case 'show-toast':
      return null;
  }
}

export function prunePayloadForAction(
  payload: InteractionPayload | undefined,
  action: InteractionAction,
): InteractionPayload | undefined {
  if (!payload) return undefined;
  const allowed = new Set<string>([...ACTION_PAYLOAD_FIELDS[action].map((field) => field.key), 'note', 'sourceActionId', 'sourceValue']);
  const next: InteractionPayload = {};
  for (const [key, value] of Object.entries(payload)) {
    if (allowed.has(key) && typeof value === 'string' && value) {
      next[key as keyof InteractionPayload] = value;
    }
  }
  return Object.keys(next).length > 0 ? next : undefined;
}
