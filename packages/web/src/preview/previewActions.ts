import type {
  ActionBinding, AppShellHeaderAction, InteractionRule, InteractionTrigger, SiteTreeNode, SiteTreeSchema,
} from '@fk/shared';

export interface RowOrigin {
  tableId: string;
  rowId: string;
}

export interface PreviewEvent {
  control?: AppShellHeaderAction;
  blockId?: string;
  trigger?: InteractionTrigger;
  values?: string[];
  navId?: string;
  row?: RowOrigin;
}

function indexNodes(nodes: SiteTreeNode[], pageId?: string): Array<{ node: SiteTreeNode; pageId?: string }> {
  return nodes.flatMap((node) => {
    const scope = node.kind === 'page' ? node.refId ?? pageId : pageId;
    return [{ node, pageId: scope }, ...indexNodes(node.children ?? [], scope)];
  });
}

export function resolveInteractionRule(tree: SiteTreeSchema, pageId: string, event: PreviewEvent): InteractionRule | undefined {
  const nodes = new Map(indexNodes(tree.nodes).map((entry) => [entry.node.id, entry]));
  const { control, blockId, values, trigger = 'click' } = event;
  let best: InteractionRule | undefined;
  let bestScore = 0;
  for (const rule of tree.interactions) {
    if (rule.trigger !== trigger) continue;
    const source = nodes.get(rule.sourceNodeId);
    if (source?.pageId && source.pageId !== pageId) continue;
    const payload = rule.payload;
    if (payload?.sourceValue && !values?.includes(payload.sourceValue)) continue;
    if (payload?.sourceActionId && ![control?.id, control?.actionId, control?.label].includes(payload.sourceActionId)) continue;
    const identifiers = [rule.sourceNodeId, source?.node.refId];
    let score = 0;
    if (control?.actionId && rule.id === control.actionId) score = 8;
    else if (control?.actionId && identifiers.includes(control.actionId)) score = 6;
    else if (control?.id && identifiers.includes(control.id)) score = 4;
    else if (blockId && identifiers.includes(blockId)) score = 2;
    if (!score) continue;
    if (payload?.sourceValue || payload?.sourceActionId) score += 1;
    if (score > bestScore || (score === bestScore && source?.pageId && !nodes.get(best?.sourceNodeId ?? '')?.pageId)) {
      best = rule;
      bestScore = score;
    }
  }
  return best;
}

export function bindingFromRule(tree: SiteTreeSchema, rule: InteractionRule): ActionBinding {
  const target = indexNodes(tree.nodes).find(({ node }) => node.id === rule.targetNodeId)?.node;
  const refId = target?.refId;
  const payload = { ...rule.payload };
  switch (rule.action) {
    case 'navigate-page': payload.pageId ??= refId; break;
    case 'switch-tab': payload.tabId ??= refId; break;
    case 'open-modal': payload.modalBlockId ??= refId; break;
    case 'open-drawer': payload.drawerBlockId ??= refId; break;
    case 'show-tooltip': payload.tooltipBlockId ??= refId; break;
    case 'download-excel': payload.excelBlockId ??= refId; break;
  }
  return { action: rule.action, payload };
}
