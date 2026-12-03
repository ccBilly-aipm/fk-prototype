import type { ReverseCrawlResult } from '@fk/shared';
import { useState } from 'react';
import { findSiteNode } from '../store/siteTreeStore';
import { SiteTreeGraph } from './SiteTreeGraph';
import { ruleBadgeLabel, SITE_KIND_LABELS } from './siteTreeModel';

const EVIDENCE = { observed: '运行态观察', declared: '静态声明', inferred: '结构推断' } as const;

export function ReverseDraftPreview({ draft }: { draft: ReverseCrawlResult }) {
  const [nodeId, selectNode] = useState<string | null>(null);
  const [ruleId, selectRule] = useState<string | null>(null);
  const { siteTree } = draft;
  const node = nodeId ? findSiteNode(siteTree.nodes, nodeId) : undefined;
  const rule = siteTree.interactions.find((item) => item.id === ruleId);
  const page = draft.pages.find((item) => item.id === nodeId);
  const block = draft.pages.flatMap((item) => item.blocks).find((item) => item.id === node?.refId);
  const state = draft.pages.flatMap((item) => item.variants).find((item) => item.id === node?.refId);
  const label = (id: string) => findSiteNode(siteTree.nodes, id)?.label ?? id;
  const source = draft.source.mode === 'url' ? draft.source.url : draft.source.path;

  return (
    <div className="flex min-h-0 flex-1">
      <div className="relative min-w-0 flex-1">
        <SiteTreeGraph
          siteTree={siteTree}
          selectedNodeId={nodeId}
          selectedRuleId={ruleId}
          onSelectNode={(id) => { selectNode(id); selectRule(null); }}
          onSelectRule={(id) => {
            selectRule(id);
            selectNode(siteTree.interactions.find((item) => item.id === id)?.sourceNodeId ?? null);
          }}
        />
      </div>
      <aside className="w-72 shrink-0 space-y-4 overflow-y-auto border-l border-line bg-white p-4 text-[12px] text-ink-2">
        <div>
          <span className="rounded bg-brand-soft px-1.5 py-0.5 font-medium text-brand">逆向草案</span>
          <h2 className="mt-2 text-sm font-semibold text-ink">{draft.title}</h2>
          <p className="mt-1 break-all text-ink-3">{source}</p>
          <p className="mt-1 text-ink-3">{draft.pages.length} 个页面 · {siteTree.interactions.length} 条交互</p>
        </div>
        {node && (
          <section className="space-y-1 border-t border-line pt-3">
            <h3 className="font-semibold text-ink">{node.label}</h3>
            <p>{SITE_KIND_LABELS[node.kind]}</p>
            {page && (
              <>
                <p className="break-all font-mono">{page.route}</p>
                {page.sourceFile && <p className="break-all text-ink-3">{page.sourceFile}</p>}
                <ul className="mt-2 space-y-1">
                  {page.variants.map((variant) => <li key={variant.id}>
                    {variant.name} · {variant.blockIds.length} 个模组 · {EVIDENCE[variant.evidence]}
                  </li>)}
                </ul>
              </>
            )}
            {block && <p className="break-words">{block.type} · {EVIDENCE[block.evidence]} {block.summary}</p>}
            {state && <p>{state.blockIds.length} 个模组 · {EVIDENCE[state.evidence]}</p>}
            {!rule && siteTree.interactions.filter((edge) => edge.sourceNodeId === node.id || edge.targetNodeId === node.id)
              .map((edge) => (
                <button className="block text-left text-brand hover:underline" type="button" key={edge.id}
                  onClick={() => selectRule(edge.id)}>
                  {ruleBadgeLabel(edge)} · {label(edge.targetNodeId)}
                </button>
              ))}
          </section>
        )}
        {rule && (
          <section className="space-y-1 border-t border-line pt-3">
            <h3 className="font-semibold text-ink">{ruleBadgeLabel(rule)}</h3>
            <p>{label(rule.sourceNodeId)} → {label(rule.targetNodeId)}</p>
            <p>{EVIDENCE[rule.evidence]} {rule.payload?.note}</p>
          </section>
        )}
        {draft.shell.header && (
          <section className="border-t border-line pt-3">
            <h3 className="font-semibold text-ink">公共顶栏</h3>
            <p className="mt-1">{[draft.shell.header.title, ...draft.shell.header.actions.map((item) => item.label)].join(' · ')}</p>
          </section>
        )}
        <details className="border-t border-line pt-3">
          <summary className="cursor-pointer">采集范围</summary>
          <ul className="mt-2 space-y-1">
            <li>已采集 {draft.coverage.visited} 个页面</li>
            {draft.coverage.notes.map((note) => <li key={note}>{note}</li>)}
          </ul>
        </details>
      </aside>
    </div>
  );
}
