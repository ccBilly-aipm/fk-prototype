import { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { API_ROUTES, createId } from '@fk/shared';
import type { ExplorationListItem } from '@fk/shared';
import { CONTROL_CLASS } from '../blocks/ui';
import { useEditorStore } from '../store/editorStore';
import { useExploreStore } from '../store/exploreStore';
import { CherryPickBasket } from './CherryPickBasket';
import { buildExplorationAgentPrompt } from './explorationPrompt';
import { buildTargetPageOptions } from './pageOptions';
import { VariantGallery } from './VariantGallery';

const VARIANT_COUNT_OPTIONS = [3, 4, 5] as const;

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 回退到 execCommand
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.focus();
    area.select();
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/** 与画廊口径一致：只数各方案顶层可勾选模块，不含子块。 */
export function countTopLevelModules(batch: Pick<ExplorationListItem, 'variants'>): number {
  return batch.variants.reduce((total, variant) => total + variant.blocks.length, 0);
}

export interface ExploreWorkspaceProps {
  className?: string;
}

export function ExploreWorkspace({ className }: ExploreWorkspaceProps) {
  const batches = useExploreStore((state) => state.batches);
  const activeBatchId = useExploreStore((state) => state.activeBatchId);
  const fetchStatus = useExploreStore((state) => state.fetchStatus);
  const error = useExploreStore((state) => state.error);
  const fetchBatches = useExploreStore((state) => state.fetchBatches);
  const setActiveBatch = useExploreStore((state) => state.setActiveBatch);
  const createBatch = useExploreStore((state) => state.createBatch);
  const deleteBatch = useExploreStore((state) => state.deleteBatch);

  const projectPages = useEditorStore((state) => state.project?.pages);
  const activeBatch = useMemo(
    () => batches.find((batch) => batch.id === activeBatchId) ?? null,
    [batches, activeBatchId],
  );

  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [idea, setIdea] = useState('');
  const [targetPageId, setTargetPageId] = useState('');
  const [variantCount, setVariantCount] = useState<number>(3);
  const [draftBatchId, setDraftBatchId] = useState(() => createId('exp'));
  const [promptPreview, setPromptPreview] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    void fetchBatches();
  }, [fetchBatches]);

  useEffect(() => {
    if (targetPageId) return;
    const fallback = activeBatch?.targetPageId ?? projectPages?.[0]?.id;
    if (fallback) setTargetPageId(fallback);
  }, [activeBatch?.targetPageId, projectPages, targetPageId]);

  useEffect(() => {
    setConfirmingDelete(false);
  }, [activeBatchId]);

  const pageOptions = buildTargetPageOptions(projectPages, targetPageId);
  const resolvedTitle = title.trim() || idea.trim().slice(0, 24) || '未命名探索';
  const canCompose = idea.trim().length > 0 && targetPageId.trim().length > 0;
  const healthUrl = `${window.location.origin}${API_ROUTES.health}`;

  const invalidatePreview = useCallback(() => {
    setPromptPreview('');
    setNotice(null);
  }, []);

  const handleGeneratePrompt = () => {
    if (!canCompose) {
      setNotice('请先填写模糊想法与目标页面');
      return;
    }
    setPromptPreview(
      buildExplorationAgentPrompt({
        batchId: draftBatchId,
        title: resolvedTitle,
        idea,
        targetPageId,
        variantCount,
        healthUrl,
      }),
    );
    setNotice(null);
  };

  const handleCopyPrompt = async (prompt: string) => {
    if (!prompt) {
      setNotice('请先生成 Agent 探索指令');
      return;
    }
    const ok = await copyToClipboard(prompt);
    setNotice(ok ? 'Agent 探索指令已复制，可直接交给 AI' : '复制失败，请手动选中指令文本复制');
  };

  const handleCreateBatch = async () => {
    if (!canCompose) {
      setNotice('请先填写模糊想法与目标页面');
      return;
    }
    setCreating(true);
    const batch = await createBatch({
      id: draftBatchId,
      title: resolvedTitle,
      prompt: idea,
      targetPageId,
      variantCount,
    });
    setCreating(false);
    if (!batch) {
      setNotice('创建空批次失败，请检查工作区服务');
      return;
    }
    setComposerOpen(false);
    setNotice(`已创建空批次「${batch.title}」，把 Agent 探索指令交给 AI 后画廊会自动热刷新`);
    setTitle('');
    setIdea('');
    setPromptPreview('');
    setDraftBatchId(createId('exp'));
  };

  const handleDeleteActive = async () => {
    if (!activeBatch) return;
    const ok = await deleteBatch(activeBatch.id);
    setConfirmingDelete(false);
    setNotice(ok ? `已删除探索批次「${activeBatch.title}」` : '删除探索批次失败');
  };

  return (
    <div className={`flex h-full min-h-0 flex-col bg-white ${className ?? ''}`}>
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-line px-3">
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles size={16} className="shrink-0 text-brand" />
          <span className="text-[14px] font-semibold text-ink">多方案探索</span>
          <span className="truncate text-[11px] text-ink-4">
            {batches.length} 个批次 · 并排对比后跨方案勾选模块
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {activeBatch ? (
            confirmingDelete ? (
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-danger">确认删除「{activeBatch.title}」？</span>
                <button
                  type="button"
                  onClick={() => void handleDeleteActive()}
                  className="h-7 rounded bg-danger px-2 text-[11px] text-white hover:bg-danger-hover"
                >
                  确认删除
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  className="h-7 rounded border border-line px-2 text-[11px] text-ink-3 hover:border-brand hover:text-brand"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                title="删除当前探索批次"
                onClick={() => setConfirmingDelete(true)}
                className="flex h-7 w-7 items-center justify-center rounded border border-line text-ink-4 hover:border-danger-line hover:text-danger"
              >
                <Trash2 size={13} />
              </button>
            )
          ) : null}
          <button
            type="button"
            title="刷新探索批次"
            onClick={() => void fetchBatches()}
            className="flex h-7 w-7 items-center justify-center rounded border border-line text-ink-4 hover:border-brand hover:text-brand"
          >
            <RefreshCw size={13} />
          </button>
          <button
            type="button"
            onClick={() => setComposerOpen((open) => !open)}
            className="flex h-7 items-center gap-1 rounded bg-brand px-2.5 text-[12px] font-medium text-white hover:bg-brand-strong"
          >
            {composerOpen ? '收起新建' : <><Plus size={13} /> 新建探索</>}
          </button>
        </div>
      </header>

      {composerOpen ? (
        <section
          data-testid="explore-composer"
          className="shrink-0 border-b border-line bg-fill-faint px-3 py-3"
        >
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            <label className="flex flex-col gap-1 text-[11px] text-ink-4">
              探索主题
              <input
                aria-label="探索主题"
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                  invalidatePreview();
                }}
                placeholder="如：首页数据概览区探索（留空自动取想法前 24 字）"
                className={CONTROL_CLASS}
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-ink-4">
              目标页面
              <select
                aria-label="探索目标页面"
                value={targetPageId}
                onChange={(event) => {
                  setTargetPageId(event.target.value);
                  invalidatePreview();
                }}
                className={CONTROL_CLASS}
              >
                <option value="">请选择目标页面</option>
                {pageOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-ink-4 md:col-span-2">
              模糊想法
              <textarea
                aria-label="模糊想法"
                rows={3}
                value={idea}
                onChange={(event) => {
                  setIdea(event.target.value);
                  invalidatePreview();
                }}
                placeholder="如：想在账号归属首页加一块数据概览区，既能快速看出总量和异常，又能直接下钻到明细。"
                className={`${CONTROL_CLASS} h-auto resize-y py-1.5`}
              />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-ink-4">
              期望方案数
              <select
                aria-label="期望方案数"
                value={variantCount}
                onChange={(event) => {
                  setVariantCount(Number(event.target.value));
                  invalidatePreview();
                }}
                className={CONTROL_CLASS}
              >
                {VARIANT_COUNT_OPTIONS.map((count) => (
                  <option key={count} value={count}>
                    {count} 套
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={handleGeneratePrompt}
                className="flex h-8 items-center gap-1 rounded border border-brand bg-white px-2.5 text-[12px] text-brand hover:bg-brand-soft"
              >
                <Sparkles size={13} />
                生成 Agent 探索指令
              </button>
              <button
                type="button"
                onClick={() => void handleCopyPrompt(promptPreview)}
                className="flex h-8 items-center gap-1 rounded border border-line bg-white px-2.5 text-[12px] text-ink-3 hover:border-brand hover:text-brand"
              >
                <Copy size={13} />
                复制指令
              </button>
              <button
                type="button"
                disabled={creating}
                onClick={() => void handleCreateBatch()}
                className="flex h-8 items-center gap-1 rounded bg-brand px-2.5 text-[12px] font-medium text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:bg-brand-disabled"
              >
                {creating ? '创建中…' : '创建空批次'}
              </button>
            </div>
          </div>

          {promptPreview ? (
            <div className="mt-2.5">
              <div className="mb-1 flex items-center justify-between text-[11px] text-ink-4">
                <span>标准 Agent 探索指令 · 批次 {draftBatchId}</span>
                <span>复制后交给 AI，产出会写入 explorations/{draftBatchId}.json</span>
              </div>
              <textarea
                aria-label="Agent 探索指令"
                readOnly
                value={promptPreview}
                rows={10}
                className="w-full resize-y rounded border border-line bg-white px-2.5 py-1.5 font-mono text-[11px] leading-5 text-ink-2 outline-none"
              />
            </div>
          ) : null}
        </section>
      ) : null}

      {notice ? (
        <div className="shrink-0 border-b border-brand-line bg-brand-soft px-3 py-1.5 text-[12px] text-brand">
          {notice}
        </div>
      ) : null}

      {error ? (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-danger-line bg-danger-soft px-3 py-1.5 text-[12px] text-danger">
          <span className="truncate">探索批次操作失败：{error}</span>
          <button
            type="button"
            onClick={() => void fetchBatches()}
            className="flex h-6 shrink-0 items-center gap-1 rounded border border-danger-line bg-white px-1.5 text-[11px]"
          >
            <RefreshCw size={11} />
            重试
          </button>
        </div>
      ) : null}

      {batches.length > 0 ? (
        <div className="flex shrink-0 items-center gap-2 border-b border-line bg-white px-3 py-1.5">
          <span className="shrink-0 text-[11px] text-ink-4">探索批次</span>
          <select
            aria-label="探索批次"
            value={activeBatchId ?? ''}
            onChange={(event) => setActiveBatch(event.target.value || null)}
            className={`${CONTROL_CLASS} max-w-[340px]`}
          >
            {batches.map((batch) => (
              <option key={batch.id} value={batch.id}>
                {batch.title}（{batch.variantCount} 套 · {countTopLevelModules(batch)} 模块）
              </option>
            ))}
          </select>
          {activeBatch?.prompt ? (
            <span className="min-w-0 truncate text-[11px] text-ink-4" title={activeBatch.prompt}>
              想法：{activeBatch.prompt}
            </span>
          ) : null}
          {activeBatch && countTopLevelModules(activeBatch) === 0 && (
            <button type="button" className="ml-auto flex h-7 shrink-0 items-center gap-1 rounded border border-line px-2 text-[11px] text-ink-3 hover:border-brand hover:text-brand"
              onClick={() => void handleCopyPrompt(buildExplorationAgentPrompt({
                batchId: activeBatch.id, title: activeBatch.title, idea: activeBatch.prompt,
                targetPageId: activeBatch.targetPageId, targetSlotId: activeBatch.targetSlotId,
                variantCount: activeBatch.variantCount, healthUrl,
              }))}>
              <Copy size={12} /> 复制当前批次指令
            </button>
          )}
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col">
        {activeBatch ? (
          <VariantGallery batch={activeBatch} />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
            <Sparkles size={28} className="text-brand-line" />
            <p className="text-[13px] font-medium text-ink-2">
              {fetchStatus === 'loading' ? '正在加载探索批次…' : '还没有探索批次'}
            </p>
            <p className="max-w-md text-[12px] leading-5 text-ink-4">
              输入一个想法，把探索指令交给 Agent 生成候选方案。画廊会并排展示，
              你可以跨方案勾选模块后一键拼装合入目标页面。
            </p>
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="mt-1 flex h-8 items-center gap-1 rounded bg-brand px-3 text-[12px] font-medium text-white hover:bg-brand-strong"
            >
              <Plus size={13} />
              新建探索
            </button>
          </div>
        )}
      </div>

      <CherryPickBasket />
    </div>
  );
}
