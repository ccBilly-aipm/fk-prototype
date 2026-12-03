import { INTERACTION_ACTIONS, INTERACTION_TRIGGERS, SITE_NODE_KINDS } from '@fk/shared';
import type {
  InteractionAction,
  InteractionPayload,
  InteractionRule,
  InteractionTrigger,
  SiteNodeKind,
} from '@fk/shared';
import { CornerDownRight, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { findSiteNode, flattenSiteNodes, useSiteTreeStore } from '../store/siteTreeStore';
import {
  ACTION_LABELS,
  ACTION_PAYLOAD_FIELDS,
  SITE_KIND_LABELS,
  TRIGGER_LABELS,
  defaultChildKind,
  payloadRefFieldOf,
  prunePayloadForAction,
  resolveSiteNodeJump,
  ruleBadgeLabel,
  ruleTargetLabel,
  siteNodePath,
} from './siteTreeModel';

const inputClass =
  'h-8 w-full rounded-md border border-line px-2.5 text-[13px] text-ink outline-none placeholder:text-placeholder focus:border-brand';
const labelClass = 'mb-1 block text-[12px] font-medium text-ink-3';
const sectionClass = 'border-b border-fill px-4 py-3';
const smallButtonClass =
  'flex h-7 items-center gap-1 rounded-md border border-line px-2 text-[12px] text-ink hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:border-line disabled:text-ink-disabled';

export interface InteractionRuleEditorProps {
  open: boolean;
  onClose: () => void;
  onJumpToPage?: (pageId: string, blockId?: string) => void;
  className?: string;
}

export function InteractionRuleEditor({ open, onClose, onJumpToPage, className }: InteractionRuleEditorProps) {
  const siteTree = useSiteTreeStore((state) => state.siteTree);
  const selectedNodeId = useSiteTreeStore((state) => state.selectedNodeId);
  const selectedRuleId = useSiteTreeStore((state) => state.selectedRuleId);
  const selectRule = useSiteTreeStore((state) => state.selectRule);
  const addNode = useSiteTreeStore((state) => state.addNode);
  const updateNode = useSiteTreeStore((state) => state.updateNode);
  const removeNode = useSiteTreeStore((state) => state.removeNode);
  const addInteractionRule = useSiteTreeStore((state) => state.addInteractionRule);
  const updateInteractionRule = useSiteTreeStore((state) => state.updateInteractionRule);
  const removeInteractionRule = useSiteTreeStore((state) => state.removeInteractionRule);

  const [childKind, setChildKind] = useState<SiteNodeKind>('nav');
  const [childLabel, setChildLabel] = useState('');
  const [rootKind, setRootKind] = useState<SiteNodeKind>('app');
  const [rootLabel, setRootLabel] = useState('');
  const [deleteArmed, setDeleteArmed] = useState(false);

  const selectedNode = selectedNodeId ? findSiteNode(siteTree.nodes, selectedNodeId) : undefined;

  // 只在切换选中节点时重置表单；编辑同一个节点时不能打断正在输入的内容
  useEffect(() => {
    setDeleteArmed(false);
    setChildLabel('');
    if (selectedNode) setChildKind(defaultChildKind(selectedNode.kind));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNodeId]);

  if (!open) return null;

  const rules = selectedNode
    ? siteTree.interactions.filter((rule) => rule.sourceNodeId === selectedNode.id)
    : [];
  const activeRule = rules.find((rule) => rule.id === selectedRuleId);
  const jumpTarget = selectedNode ? resolveSiteNodeJump(siteTree.nodes, selectedNode.id) : null;
  const breadcrumb = selectedNode ? siteNodePath(siteTree.nodes, selectedNode.id) : [];
  const flatNodes = flattenSiteNodes(siteTree.nodes);

  const updatePayloadField = (rule: InteractionRule, key: keyof InteractionPayload, value: string) => {
    const payload: InteractionPayload = { ...(rule.payload ?? {}) };
    if (value) payload[key] = value;
    else delete payload[key];
    updateInteractionRule(rule.id, {
      payload: Object.keys(payload).length > 0 ? payload : undefined,
    });
  };

  const changeAction = (rule: InteractionRule, action: InteractionAction) => {
    updateInteractionRule(rule.id, {
      action,
      payload: prunePayloadForAction(rule.payload, action),
    });
  };

  const changeTarget = (rule: InteractionRule, targetId: string) => {
    const target = targetId ? findSiteNode(siteTree.nodes, targetId) : undefined;
    let payload = rule.payload;
    const refField = payloadRefFieldOf(rule.action);
    if (target?.refId && refField) {
      const nextPayload: InteractionPayload = { ...(payload ?? {}) };
      nextPayload[refField] = target.refId;
      payload = nextPayload;
    }
    updateInteractionRule(rule.id, { targetNodeId: targetId || undefined, payload });
  };

  return (
    <aside
      className={`flex h-full w-[360px] shrink-0 flex-col border-l border-line bg-white ${className ?? ''}`}
      data-testid="interaction-rule-editor"
    >
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-line px-4">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-ink">节点与交互逻辑</div>
          <div className="truncate text-[11px] text-ink-4">
            {breadcrumb.length > 0 ? breadcrumb.map((node) => node.label).join(' / ') : '未选中节点'}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="关闭面板"
          className="flex h-7 w-7 items-center justify-center rounded-md text-ink-3 hover:bg-fill"
        >
          <X size={16} />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {!selectedNode ? (
          <div className="px-4 py-4">
            <div className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-[12px] text-ink-4">
              在左侧图谱中点击节点，即可编辑名称、添加子节点并配置交互规则。
            </div>
            <div className="mt-4 rounded-lg border border-line p-3">
              <div className="mb-2 text-[12px] font-medium text-ink-2">新增根节点</div>
              <div className="flex items-center gap-2">
                <select
                  data-testid="root-kind"
                  value={rootKind}
                  onChange={(event) => setRootKind(event.target.value as SiteNodeKind)}
                  className="h-8 w-24 rounded-md border border-line px-1.5 text-[12px] text-ink outline-none focus:border-brand"
                >
                  {SITE_NODE_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {SITE_KIND_LABELS[kind]}
                    </option>
                  ))}
                </select>
                <input
                  data-testid="root-label"
                  value={rootLabel}
                  onChange={(event) => setRootLabel(event.target.value)}
                  placeholder="根节点名称"
                  className={inputClass}
                />
                <button
                  type="button"
                  data-testid="add-root"
                  onClick={() => {
                    const node = addNode({
                      kind: rootKind,
                      label: rootLabel.trim() || SITE_KIND_LABELS[rootKind],
                    });
                    if (node) setRootLabel('');
                  }}
                  className="flex h-8 shrink-0 items-center gap-1 rounded-md bg-brand px-2.5 text-[12px] font-medium text-white hover:bg-brand-strong"
                >
                  <Plus size={13} />
                  添加
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <section className={sectionClass}>
              <div className="mb-2 text-[12px] font-medium text-ink-2">节点信息</div>
              <label className={labelClass} htmlFor="site-node-label">
                节点名称
              </label>
              <input
                id="site-node-label"
                data-testid="node-label"
                value={selectedNode.label}
                onChange={(event) => updateNode(selectedNode.id, { label: event.target.value })}
                className={inputClass}
              />
              <div className="mt-2 flex gap-2">
                <div className="w-24 shrink-0">
                  <label className={labelClass} htmlFor="site-node-kind">
                    类型
                  </label>
                  <select
                    id="site-node-kind"
                    data-testid="node-kind"
                    value={selectedNode.kind}
                    onChange={(event) =>
                      updateNode(selectedNode.id, { kind: event.target.value as SiteNodeKind })
                    }
                    className="h-8 w-full rounded-md border border-line px-1.5 text-[12px] text-ink outline-none focus:border-brand"
                  >
                    {SITE_NODE_KINDS.map((kind) => (
                      <option key={kind} value={kind}>
                        {SITE_KIND_LABELS[kind]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-0 flex-1">
                  <label className={labelClass} htmlFor="site-node-ref">
                    关联 ID（navId / pageId / blockId）
                  </label>
                  <input
                    id="site-node-ref"
                    data-testid="node-ref"
                    value={selectedNode.refId ?? ''}
                    placeholder="可选"
                    onChange={(event) => updateNode(selectedNode.id, { refId: event.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  data-testid="jump-to-page"
                  disabled={!jumpTarget || !onJumpToPage}
                  onClick={() => {
                    if (jumpTarget?.blockId) onJumpToPage?.(jumpTarget.pageId, jumpTarget.blockId);
                    else if (jumpTarget) onJumpToPage?.(jumpTarget.pageId);
                  }}
                  className={smallButtonClass}
                >
                  <CornerDownRight size={13} />
                  跳回画布
                </button>
                <button
                  type="button"
                  data-testid="delete-node"
                  onClick={() => {
                    if (!deleteArmed) {
                      setDeleteArmed(true);
                      return;
                    }
                    setDeleteArmed(false);
                    removeNode(selectedNode.id);
                  }}
                  className={`flex h-7 items-center gap-1 rounded-md border px-2 text-[12px] ${
                    deleteArmed
                      ? 'border-danger bg-danger-soft text-danger'
                      : 'border-line text-ink-3 hover:border-danger hover:text-danger'
                  }`}
                >
                  <Trash2 size={12} />
                  {deleteArmed ? '确认删除（含子节点）' : '删除节点'}
                </button>
              </div>
            </section>

            <section className={sectionClass}>
              <div className="mb-2 text-[12px] font-medium text-ink-2">添加子节点</div>
              <div className="flex items-center gap-2">
                <select
                  data-testid="child-kind"
                  value={childKind}
                  onChange={(event) => setChildKind(event.target.value as SiteNodeKind)}
                  className="h-8 w-20 shrink-0 rounded-md border border-line px-1.5 text-[12px] text-ink outline-none focus:border-brand"
                >
                  {SITE_NODE_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {SITE_KIND_LABELS[kind]}
                    </option>
                  ))}
                </select>
                <input
                  data-testid="child-label"
                  value={childLabel}
                  onChange={(event) => setChildLabel(event.target.value)}
                  placeholder="子节点名称"
                  className={inputClass}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return;
                    addNode({
                      parentId: selectedNode.id,
                      kind: childKind,
                      label: childLabel.trim() || SITE_KIND_LABELS[childKind],
                    });
                    setChildLabel('');
                  }}
                />
                <button
                  type="button"
                  data-testid="add-child"
                  onClick={() => {
                    addNode({
                      parentId: selectedNode.id,
                      kind: childKind,
                      label: childLabel.trim() || SITE_KIND_LABELS[childKind],
                    });
                    setChildLabel('');
                  }}
                  className="flex h-8 shrink-0 items-center gap-1 rounded-md bg-brand px-2.5 text-[12px] font-medium text-white hover:bg-brand-strong"
                >
                  <Plus size={13} />
                  添加
                </button>
              </div>
            </section>

            <section className="px-4 py-3">
              <div className="mb-2 flex items-center justify-between">
                <div className="text-[12px] font-medium text-ink-2">
                  交互规则 <span className="text-ink-4">（{rules.length}）</span>
                </div>
                <button
                  type="button"
                  data-testid="add-rule"
                  onClick={() =>
                    addInteractionRule({
                      sourceNodeId: selectedNode.id,
                      trigger: 'click',
                      action: 'navigate-page',
                    })
                  }
                  className="flex h-6 items-center gap-1 rounded border border-line px-1.5 text-[11px] text-ink-3 hover:border-brand hover:text-brand"
                >
                  <Plus size={12} />
                  新增规则
                </button>
              </div>

              {rules.length === 0 ? (
                <div className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-[12px] text-ink-4">
                  还没有交互规则，点「新增规则」描述这个节点被操作后会做什么。
                </div>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {rules.map((rule) => {
                    const active = rule.id === activeRule?.id;
                    return (
                      <li key={rule.id}>
                        <button
                          type="button"
                          data-testid={`rule-row-${rule.id}`}
                          onClick={() => selectRule(active ? null : rule.id)}
                          className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-[12px] ${
                            active
                              ? 'border-brand bg-brand-soft text-ink'
                              : 'border-fill text-ink-2 hover:border-line hover:bg-fill-faint'
                          }`}
                        >
                          <span className="font-medium">{ruleBadgeLabel(rule)}</span>
                          <span className="truncate text-[11px] text-ink-4">
                            → {ruleTargetLabel(siteTree.nodes, rule)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {activeRule ? (
                <div className="mt-3 rounded-lg border border-line bg-fill-faint p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[12px] font-medium text-ink-2">编辑规则</span>
                    <button
                      type="button"
                      data-testid="delete-rule"
                      onClick={() => removeInteractionRule(activeRule.id)}
                      className="flex h-6 items-center gap-1 rounded px-1.5 text-[11px] text-ink-3 hover:bg-danger-soft hover:text-danger"
                    >
                      <Trash2 size={12} />
                      删除规则
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <div className="w-24 shrink-0">
                      <label className={labelClass} htmlFor="rule-trigger">
                        触发方式
                      </label>
                      <select
                        id="rule-trigger"
                        data-testid="rule-trigger"
                        value={activeRule.trigger}
                        onChange={(event) =>
                          updateInteractionRule(activeRule.id, {
                            trigger: event.target.value as InteractionTrigger,
                          })
                        }
                        className="h-8 w-full rounded-md border border-line bg-white px-1.5 text-[12px] text-ink outline-none focus:border-brand"
                      >
                        {INTERACTION_TRIGGERS.map((trigger) => (
                          <option key={trigger} value={trigger}>
                            {TRIGGER_LABELS[trigger]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="min-w-0 flex-1">
                      <label className={labelClass} htmlFor="rule-action">
                        动作类型
                      </label>
                      <select
                        id="rule-action"
                        data-testid="rule-action"
                        value={activeRule.action}
                        onChange={(event) =>
                          changeAction(activeRule, event.target.value as InteractionAction)
                        }
                        className="h-8 w-full rounded-md border border-line bg-white px-1.5 text-[12px] text-ink outline-none focus:border-brand"
                      >
                        {INTERACTION_ACTIONS.map((action) => (
                          <option key={action} value={action}>
                            {ACTION_LABELS[action]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="mt-2">
                    <label className={labelClass} htmlFor="rule-target">
                      目标节点
                    </label>
                    <select
                      id="rule-target"
                      data-testid="rule-target"
                      value={activeRule.targetNodeId ?? ''}
                      onChange={(event) => changeTarget(activeRule, event.target.value)}
                      className="h-8 w-full rounded-md border border-line bg-white px-1.5 text-[12px] text-ink outline-none focus:border-brand"
                    >
                      <option value="">不指定目标节点</option>
                      {flatNodes.map(({ node, depth }) => (
                        <option key={node.id} value={node.id}>
                          {`${'· '.repeat(depth)}${SITE_KIND_LABELS[node.kind]}：${node.label}`}
                        </option>
                      ))}
                    </select>
                  </div>

                  {[
                    ...ACTION_PAYLOAD_FIELDS[activeRule.action],
                    { key: 'sourceActionId' as const, label: '来源按钮 ID 或文案', placeholder: '留空匹配来源节点的按钮' },
                    ...(activeRule.trigger === 'change'
                      ? [{ key: 'sourceValue' as const, label: '触发选项值', placeholder: '留空匹配所有变更' }]
                      : []),
                  ].map((field) => (
                    <div key={field.key} className="mt-2">
                      <label className={labelClass} htmlFor={`rule-payload-${field.key}`}>
                        {field.label}
                      </label>
                      <input
                        id={`rule-payload-${field.key}`}
                        data-testid={`rule-payload-${field.key}`}
                        value={activeRule.payload?.[field.key] ?? ''}
                        placeholder={field.placeholder}
                        onChange={(event) =>
                          updatePayloadField(activeRule, field.key, event.target.value)
                        }
                        className={`${inputClass} bg-white`}
                      />
                    </div>
                  ))}

                  <div className="mt-2">
                    <label className={labelClass} htmlFor="rule-payload-note">
                      备注
                    </label>
                    <input
                      id="rule-payload-note"
                      data-testid="rule-payload-note"
                      value={activeRule.payload?.note ?? ''}
                      placeholder="给这条交互补充说明"
                      onChange={(event) => updatePayloadField(activeRule, 'note', event.target.value)}
                      className={`${inputClass} bg-white`}
                    />
                  </div>
                </div>
              ) : null}
            </section>
          </>
        )}
      </div>
    </aside>
  );
}

export default InteractionRuleEditor;
