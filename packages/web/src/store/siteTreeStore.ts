import { API_ROUTES, createDefaultSiteTree, createId } from '@fk/shared';
import type {
  InteractionAction,
  InteractionPayload,
  InteractionRule,
  InteractionTrigger,
  SiteNodeKind,
  SiteTreeNode,
  SiteTreeSchema,
} from '@fk/shared';
import { create } from 'zustand';

export type SiteTreeSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export const SITE_TREE_SAVE_DELAY_MS = 500;

export interface FlatSiteNode {
  node: SiteTreeNode;
  depth: number;
  parentId: string | null;
}

export interface AddSiteNodeInput {
  parentId?: string | null;
  kind: SiteNodeKind;
  label: string;
  refId?: string;
}

export type SiteNodePatch = Partial<Pick<SiteTreeNode, 'label' | 'kind' | 'refId'>>;

export interface InteractionRuleInput {
  sourceNodeId: string;
  trigger: InteractionTrigger;
  action: InteractionAction;
  targetNodeId?: string;
  payload?: InteractionPayload;
}

export type InteractionRulePatch = Partial<
  Pick<InteractionRule, 'trigger' | 'action' | 'targetNodeId' | 'payload'>
>;

export function walkSiteNodes(
  nodes: SiteTreeNode[],
  visit: (node: SiteTreeNode, parentId: string | null, depth: number) => void,
): void {
  const walk = (list: SiteTreeNode[], parentId: string | null, depth: number) => {
    for (const node of list) {
      visit(node, parentId, depth);
      if (node.children?.length) walk(node.children, node.id, depth + 1);
    }
  };
  walk(nodes, null, 0);
}

export function flattenSiteNodes(nodes: SiteTreeNode[]): FlatSiteNode[] {
  const flat: FlatSiteNode[] = [];
  walkSiteNodes(nodes, (node, parentId, depth) => {
    flat.push({ node, depth, parentId });
  });
  return flat;
}

export function findSiteNode(nodes: SiteTreeNode[], nodeId: string): SiteTreeNode | undefined {
  for (const node of nodes) {
    if (node.id === nodeId) return node;
    if (node.children?.length) {
      const hit = findSiteNode(node.children, nodeId);
      if (hit) return hit;
    }
  }
  return undefined;
}

export function collectSiteNodeIds(node: SiteTreeNode): string[] {
  const ids = [node.id];
  for (const child of node.children ?? []) ids.push(...collectSiteNodeIds(child));
  return ids;
}

function updateSiteNode(
  nodes: SiteTreeNode[],
  nodeId: string,
  update: (node: SiteTreeNode) => SiteTreeNode,
): SiteTreeNode[] | null {
  let changed = false;
  const next = nodes.map((node) => {
    if (node.id === nodeId) {
      const result = update(node);
      if (result === node) return node;
      changed = true;
      return result;
    }
    if (node.children?.length) {
      const children = updateSiteNode(node.children, nodeId, update);
      if (children) {
        changed = true;
        return { ...node, children };
      }
    }
    return node;
  });
  return changed ? next : null;
}

interface RemoveSiteNodeResult {
  nodes: SiteTreeNode[];
  removedIds: Set<string>;
}

function removeSiteNode(nodes: SiteTreeNode[], nodeId: string): RemoveSiteNodeResult | null {
  let removedIds: Set<string> | null = null;
  const next = nodes.flatMap((node) => {
    if (node.id === nodeId) {
      removedIds = new Set(collectSiteNodeIds(node));
      return [];
    }
    if (node.children?.length) {
      const children = removeSiteNode(node.children, nodeId);
      if (children) {
        removedIds = children.removedIds;
        return [{ ...node, children: children.nodes }];
      }
    }
    return [node];
  });
  return removedIds ? { nodes: next, removedIds } : null;
}

function insertSiteNode(nodes: SiteTreeNode[], parentId: string | null | undefined, node: SiteTreeNode): SiteTreeNode[] | null {
  if (!parentId) return [...nodes, node];
  return updateSiteNode(nodes, parentId, (parent) => ({
    ...parent,
    children: [...(parent.children ?? []), node],
  }));
}

function normalizeNodePatch(node: SiteTreeNode, patch: SiteNodePatch): SiteTreeNode {
  const next: SiteTreeNode = { ...node };
  if (patch.kind !== undefined) next.kind = patch.kind;
  if (patch.label !== undefined) next.label = patch.label;
  if ('refId' in patch) {
    const refId = patch.refId?.trim();
    if (refId) next.refId = refId;
    else delete next.refId;
  }
  return next;
}

function normalizeRulePatch(rule: InteractionRule, patch: InteractionRulePatch): InteractionRule {
  const next: InteractionRule = { ...rule };
  if (patch.trigger !== undefined) next.trigger = patch.trigger;
  if (patch.action !== undefined) next.action = patch.action;
  if ('targetNodeId' in patch) {
    const targetNodeId = patch.targetNodeId?.trim();
    if (targetNodeId) next.targetNodeId = targetNodeId;
    else delete next.targetNodeId;
  }
  if ('payload' in patch) {
    if (patch.payload) next.payload = { ...patch.payload };
    else delete next.payload;
  }
  return next;
}

function pruneSelections(
  tree: SiteTreeSchema,
  selectedNodeId: string | null,
  selectedRuleId: string | null,
): { selectedNodeId: string | null; selectedRuleId: string | null } {
  const nodeIds = new Set(flattenSiteNodes(tree.nodes).map((entry) => entry.node.id));
  return {
    selectedNodeId: selectedNodeId && nodeIds.has(selectedNodeId) ? selectedNodeId : null,
    selectedRuleId:
      selectedRuleId && tree.interactions.some((rule) => rule.id === selectedRuleId) ? selectedRuleId : null,
  };
}

async function readError(res: Response): Promise<string> {
  try {
    const body: unknown = await res.json();
    if (body && typeof body === 'object') {
      const { error, message } = body as Record<string, unknown>;
      if (typeof message === 'string' && message.trim()) return message;
      if (typeof error === 'string' && error.trim()) return error;
    }
  } catch {
    // 非 JSON 错误体，沿用状态码
  }
  return `HTTP ${res.status}`;
}

let saveTimer: number | undefined;
let inflight: Promise<boolean> | null = null;
let dirty = false;

function clearSaveTimer(): void {
  if (saveTimer === undefined) return;
  window.clearTimeout(saveTimer);
  saveTimer = undefined;
}

function scheduleSave(): void {
  dirty = true;
  clearSaveTimer();
  saveTimer = window.setTimeout(() => {
    saveTimer = undefined;
    void flushSiteTree();
  }, SITE_TREE_SAVE_DELAY_MS);
}

async function persistSiteTree(tree: SiteTreeSchema): Promise<boolean> {
  useSiteTreeStore.setState({ saveStatus: 'saving' });
  try {
    const res = await fetch(API_ROUTES.siteTree, {
      method: 'PUT',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify(tree),
    });
    if (!res.ok) throw new Error(await readError(res));
    useSiteTreeStore.setState({ saveStatus: 'saved' });
    return true;
  } catch {
    dirty = true;
    useSiteTreeStore.setState({ saveStatus: 'error' });
    return false;
  }
}

export async function flushSiteTree(): Promise<boolean> {
  clearSaveTimer();
  if (inflight) await inflight;
  if (!dirty) return true;
  const tree = useSiteTreeStore.getState().siteTree;
  dirty = false;
  const run = persistSiteTree(tree).finally(() => {
    if (inflight === run) inflight = null;
  });
  inflight = run;
  return run;
}

export interface SiteTreeState {
  siteTree: SiteTreeSchema;
  selectedNodeId: string | null;
  selectedRuleId: string | null;
  loading: boolean;
  loadError: string | null;
  saveStatus: SiteTreeSaveStatus;

  loadSiteTree: () => Promise<boolean>;
  saveSiteTree: () => void;
  flushSiteTree: () => Promise<boolean>;
  applyRemoteSiteTree: (tree: SiteTreeSchema) => void;
  selectNode: (nodeId: string | null) => void;
  selectRule: (ruleId: string | null) => void;
  addNode: (input: AddSiteNodeInput) => SiteTreeNode | null;
  updateNode: (nodeId: string, patch: SiteNodePatch) => void;
  removeNode: (nodeId: string) => void;
  addInteractionRule: (input: InteractionRuleInput) => InteractionRule | null;
  updateInteractionRule: (ruleId: string, patch: InteractionRulePatch) => void;
  removeInteractionRule: (ruleId: string) => void;
}

export const useSiteTreeStore = create<SiteTreeState>()((set, get) => {
  const commitTree = (next: SiteTreeSchema, patch: Partial<SiteTreeState> = {}) => {
    set({ siteTree: next, ...patch });
    scheduleSave();
  };

  return {
    siteTree: createDefaultSiteTree(),
    selectedNodeId: null,
    selectedRuleId: null,
    loading: false,
    loadError: null,
    saveStatus: 'idle',

    loadSiteTree: async () => {
      // 本地未落盘的改动先落盘，失败就中止加载，避免被磁盘旧内容覆盖
      if (!(await flushSiteTree())) return false;
      set({ loading: true, loadError: null });
      try {
        const res = await fetch(API_ROUTES.siteTree, { headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error(await readError(res));
        const tree = (await res.json()) as SiteTreeSchema;
        const selection = pruneSelections(tree, get().selectedNodeId, get().selectedRuleId);
        set({ siteTree: tree, loading: false, saveStatus: 'idle', ...selection });
        return true;
      } catch (error) {
        set({
          loading: false,
          loadError: error instanceof Error ? error.message : String(error),
        });
        return false;
      }
    },

    saveSiteTree: scheduleSave,
    flushSiteTree,

    applyRemoteSiteTree: (tree) => {
      // 本地还有未保存改动时忽略远端回声，等下次加载或保存完成后再对齐
      if (dirty || inflight) return;
      const selection = pruneSelections(tree, get().selectedNodeId, get().selectedRuleId);
      set({ siteTree: tree, ...selection });
    },

    selectNode: (nodeId) => set({ selectedNodeId: nodeId, selectedRuleId: null }),
    selectRule: (ruleId) => set({ selectedRuleId: ruleId }),

    addNode: (input) => {
      const { siteTree } = get();
      if (input.parentId && !findSiteNode(siteTree.nodes, input.parentId)) return null;
      const node: SiteTreeNode = {
        id: createId('node'),
        kind: input.kind,
        label: input.label.trim() || '未命名节点',
      };
      const refId = input.refId?.trim();
      if (refId) node.refId = refId;
      const nodes = insertSiteNode(siteTree.nodes, input.parentId, node);
      if (!nodes) return null;
      commitTree({ ...siteTree, nodes }, { selectedNodeId: node.id, selectedRuleId: null });
      return node;
    },

    updateNode: (nodeId, patch) => {
      const { siteTree } = get();
      const nodes = updateSiteNode(siteTree.nodes, nodeId, (node) => normalizeNodePatch(node, patch));
      if (!nodes) return;
      commitTree({ ...siteTree, nodes });
    },

    removeNode: (nodeId) => {
      const { siteTree, selectedNodeId, selectedRuleId } = get();
      const result = removeSiteNode(siteTree.nodes, nodeId);
      if (!result) return;
      const interactions = siteTree.interactions.filter(
        (rule) => !result.removedIds.has(rule.sourceNodeId) && !(rule.targetNodeId && result.removedIds.has(rule.targetNodeId)),
      );
      commitTree(
        { nodes: result.nodes, interactions },
        {
          selectedNodeId:
            selectedNodeId && result.removedIds.has(selectedNodeId) ? null : selectedNodeId,
          selectedRuleId:
            selectedRuleId && interactions.some((rule) => rule.id === selectedRuleId)
              ? selectedRuleId
              : null,
        },
      );
    },

    addInteractionRule: (input) => {
      const { siteTree } = get();
      if (!findSiteNode(siteTree.nodes, input.sourceNodeId)) return null;
      if (input.targetNodeId && !findSiteNode(siteTree.nodes, input.targetNodeId)) return null;
      const rule: InteractionRule = {
        id: createId('rule'),
        sourceNodeId: input.sourceNodeId,
        trigger: input.trigger,
        action: input.action,
      };
      if (input.targetNodeId) rule.targetNodeId = input.targetNodeId;
      if (input.payload) rule.payload = { ...input.payload };
      commitTree(
        { ...siteTree, interactions: [...siteTree.interactions, rule] },
        { selectedRuleId: rule.id },
      );
      return rule;
    },

    updateInteractionRule: (ruleId, patch) => {
      const { siteTree } = get();
      let changed = false;
      const interactions = siteTree.interactions.map((rule) => {
        if (rule.id !== ruleId) return rule;
        changed = true;
        return normalizeRulePatch(rule, patch);
      });
      if (!changed) return;
      commitTree({ ...siteTree, interactions });
    },

    removeInteractionRule: (ruleId) => {
      const { siteTree, selectedRuleId } = get();
      const interactions = siteTree.interactions.filter((rule) => rule.id !== ruleId);
      if (interactions.length === siteTree.interactions.length) return;
      commitTree(
        { ...siteTree, interactions },
        { selectedRuleId: selectedRuleId === ruleId ? null : selectedRuleId },
      );
    },
  };
});
