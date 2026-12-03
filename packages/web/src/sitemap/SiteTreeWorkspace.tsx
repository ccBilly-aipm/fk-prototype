import { GitBranch, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReverseCrawlResult, ReverseImportListItem } from '@fk/shared';
import { api } from '../api/client';
import { subscribeRealtimeEvents, useEditorStore } from '../store/editorStore';
import { flattenSiteNodes, useSiteTreeStore } from '../store/siteTreeStore';
import type { SiteTreeSaveStatus } from '../store/siteTreeStore';
import { InteractionRuleEditor } from './InteractionRuleEditor';
import { SiteTreeGraph } from './SiteTreeGraph';
import { ReverseDraftPreview } from './ReverseDraftPreview';

const SAVE_STATUS_LABEL: Record<SiteTreeSaveStatus, string> = {
  idle: '',
  saving: '保存中…',
  saved: '已保存',
  error: '保存失败',
};

export interface SiteTreeWorkspaceProps {
  onJumpToPage?: (pageId: string, blockId?: string) => void;
  onReverseImport?: (filename: string) => void;
  className?: string;
}

export function SiteTreeWorkspace({ onJumpToPage, onReverseImport, className }: SiteTreeWorkspaceProps) {
  const siteTree = useSiteTreeStore((state) => state.siteTree);
  const selectedNodeId = useSiteTreeStore((state) => state.selectedNodeId);
  const selectedRuleId = useSiteTreeStore((state) => state.selectedRuleId);
  const loading = useSiteTreeStore((state) => state.loading);
  const loadError = useSiteTreeStore((state) => state.loadError);
  const saveStatus = useSiteTreeStore((state) => state.saveStatus);
  const loadSiteTree = useSiteTreeStore((state) => state.loadSiteTree);
  const selectNode = useSiteTreeStore((state) => state.selectNode);
  const selectRule = useSiteTreeStore((state) => state.selectRule);

  const [panelOpen, setPanelOpen] = useState(false);
  const [drafts, setDrafts] = useState<ReverseImportListItem[]>([]);
  const [draftId, setDraftId] = useState('');
  const [draft, setDraft] = useState<ReverseCrawlResult | null>(null);
  const [draftError, setDraftError] = useState('');
  const [listError, setListError] = useState('');
  const [revision, setRevision] = useState(0);
  const wsStatus = useEditorStore((state) => state.wsStatus);

  useEffect(() => subscribeRealtimeEvents((event) => {
    if (event.type === 'reverse-imports:updated') setRevision((value) => value + 1);
  }), []);

  useEffect(() => {
    if (wsStatus === 'connecting') return;
    let current = true;
    void api.listReverseImports().then((items) => {
      if (!current) return;
      setDrafts(items);
      setListError('');
    }).catch((error: Error) => {
      if (current) setListError(error.message);
    });
    return () => { current = false; };
  }, [revision, wsStatus]);

  useEffect(() => {
    if (!draftId) return;
    let current = true;
    setDraftError('');
    void api.getReverseImport(draftId).then((value) => {
      if (current) setDraft(value);
    }).catch((error: Error) => {
      if (current) {
        setDraft(null);
        setDraftError(error.message);
      }
    });
    return () => { current = false; };
  }, [draftId, revision, wsStatus]);

  useEffect(() => {
    void loadSiteTree();
  }, [loadSiteTree]);

  useEffect(() => {
    if (selectedNodeId) setPanelOpen(true);
  }, [selectedNodeId]);

  const nodeCount = flattenSiteNodes(siteTree.nodes).length;

  const handleSelectNode = (nodeId: string | null) => {
    selectNode(nodeId);
    if (nodeId) setPanelOpen(true);
  };

  const handleSelectRule = (ruleId: string | null) => {
    selectRule(ruleId);
    if (!ruleId) return;
    const rule = siteTree.interactions.find((item) => item.id === ruleId);
    if (!rule) return;
    // selectNode 会清空规则选中，所以先切节点再回填规则
    selectNode(rule.sourceNodeId);
    selectRule(ruleId);
    setPanelOpen(true);
  };

  return (
    <div className={`flex h-full min-h-0 flex-col bg-white ${className ?? ''}`}>
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-line px-3">
        <div className="flex min-w-0 items-center gap-2">
          <GitBranch size={15} className="shrink-0 text-brand" />
          <span className="text-[13px] font-semibold text-ink">页面组织树</span>
          {!draftId && <span className="truncate text-[11px] text-ink-4">
            {nodeCount} 个节点 · {siteTree.interactions.length} 条交互逻辑
          </span>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <select
            aria-label="页面树来源"
            value={draftId}
            onChange={(event) => {
              setDraft(null);
              setDraftError('');
              setDraftId(event.target.value);
            }}
            className="h-7 max-w-64 rounded-md border border-line bg-white px-2 text-[12px] text-ink"
          >
            <option value="">工作区页面树</option>
            {drafts.map((item) => <option key={item.id} value={item.id}>逆向草案 · {item.title}（{item.pageCount} 页）</option>)}
            {draftId && !drafts.some((item) => item.id === draftId) &&
              <option value={draftId}>逆向草案 · {draftId}</option>}
            {!drafts.length && !draftId && <option disabled>暂无逆向草案</option>}
          </select>
          {onReverseImport && draftId && draft?.id === draftId && (
            <button type="button" onClick={() => onReverseImport(`${draftId}.json`)}
              className="h-7 rounded-md bg-brand px-2 text-[12px] text-white">
              导入到画布
            </button>
          )}
          {!draftId && <>
          <span
            className={`text-[11px] ${saveStatus === 'error' ? 'text-danger' : 'text-ink-4'}`}
            data-testid="site-tree-save-status"
          >
            {SAVE_STATUS_LABEL[saveStatus]}
          </span>
          <button
            type="button"
            data-testid="toggle-rule-panel"
            onClick={() => setPanelOpen((value) => !value)}
            className="flex h-7 items-center rounded-md border border-line px-2 text-[12px] text-ink-3 hover:border-brand hover:text-brand"
          >
            {panelOpen ? '收起面板' : '节点与交互'}
          </button>
          </>}
        </div>
      </header>

      {listError && (
        <div className="flex shrink-0 items-center justify-between border-b border-danger-line bg-danger-soft px-3 py-1.5 text-[12px] text-danger">
          <span>逆向草案列表加载失败：{listError}</span>
          <button type="button" onClick={() => setRevision((value) => value + 1)}>重试</button>
        </div>
      )}
      {draftId ? draft?.id === draftId ? <ReverseDraftPreview key={draftId} draft={draft} /> :
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-ink-3" role="status">
          {draftError ? `草案加载失败：${draftError}` : '正在加载逆向草案…'}
          {draftError && <button type="button" className="text-brand"
            onClick={() => setRevision((value) => value + 1)}>重试</button>}
        </div>
      : <>
      {loadError ? (
        <div className="flex shrink-0 items-center justify-between border-b border-danger-line bg-danger-soft px-3 py-1.5 text-[12px] text-danger">
          <span className="truncate">站点树加载失败：{loadError}</span>
          <button
            type="button"
            onClick={() => void loadSiteTree()}
            className="flex h-6 shrink-0 items-center gap-1 rounded border border-danger-line bg-white px-1.5 text-[11px]"
          >
            <RefreshCw size={11} />
            重试
          </button>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1">
          <SiteTreeGraph
            siteTree={siteTree}
            selectedNodeId={selectedNodeId}
            selectedRuleId={selectedRuleId}
            onSelectNode={handleSelectNode}
            onSelectRule={handleSelectRule}
            onJumpToPage={onJumpToPage}
          />
          {loading ? <div className="absolute inset-x-0 top-0 z-30 h-0.5 animate-pulse bg-brand" /> : null}
        </div>
        <InteractionRuleEditor
          open={panelOpen}
          onClose={() => setPanelOpen(false)}
          onJumpToPage={onJumpToPage}
        />
      </div>
      </>}
    </div>
  );
}

export default SiteTreeWorkspace;
