import { ArrowDown, ArrowUp, Layers, X } from 'lucide-react';
import type { CherryPickInsertMode } from '@fk/shared';
import { CONTROL_CLASS } from '../blocks/ui';
import { useEditorStore } from '../store/editorStore';
import { pickKey, useExploreStore } from '../store/exploreStore';
import { buildTargetPageOptions } from './pageOptions';

const INSERT_MODE_OPTIONS: { value: CherryPickInsertMode; label: string }[] = [
  { value: 'append', label: '追加到页面末尾' },
  { value: 'replace-slot', label: '替换指定槽位' },
  { value: 'replace-page', label: '整页替换' },
];

export interface CherryPickBasketProps {
  className?: string;
}

export function CherryPickBasket({ className }: CherryPickBasketProps) {
  const picks = useExploreStore((state) => state.picks);
  const targetPageId = useExploreStore((state) => state.targetPageId);
  const insertMode = useExploreStore((state) => state.insertMode);
  const targetContainerId = useExploreStore((state) => state.targetContainerId);
  const mergeStatus = useExploreStore((state) => state.mergeStatus);
  const mergeError = useExploreStore((state) => state.mergeError);
  const lastMerge = useExploreStore((state) => state.lastMerge);
  const reorderPicks = useExploreStore((state) => state.reorderPicks);
  const togglePickBlock = useExploreStore((state) => state.togglePickBlock);
  const clearPicks = useExploreStore((state) => state.clearPicks);
  const setTargetPageId = useExploreStore((state) => state.setTargetPageId);
  const setInsertMode = useExploreStore((state) => state.setInsertMode);
  const setTargetContainerId = useExploreStore((state) => state.setTargetContainerId);
  const executeCherryPickMerge = useExploreStore((state) => state.executeCherryPickMerge);

  const projectPages = useEditorStore((state) => state.project?.pages);
  const pageOptions = buildTargetPageOptions(projectPages, targetPageId);
  const targetPageLabel =
    pageOptions.find((option) => option.value === lastMerge?.targetPageId)?.label ??
    lastMerge?.targetPageId ??
    '';
  const canMerge = picks.length > 0 && targetPageId.trim() !== '' && mergeStatus !== 'merging';

  return (
    <section
      data-testid="cherry-pick-basket"
      className={`shrink-0 border-t border-line bg-white ${className ?? ''}`}
    >
      <header className="flex h-9 items-center justify-between gap-3 border-b border-line px-3">
        <div className="flex min-w-0 items-center gap-2">
          <Layers size={14} className="shrink-0 text-brand" />
          <span className="text-[13px] font-semibold text-ink">跨方案拼装篮</span>
          <span className="rounded-full bg-brand-soft px-1.5 py-0.5 text-[11px] font-medium text-brand">
            {picks.length} 个模块
          </span>
          <span className="truncate text-[11px] text-ink-4">
            支持跨方案任意勾选，按下方顺序一次性拼装合入
          </span>
        </div>
        <button
          type="button"
          onClick={clearPicks}
          disabled={picks.length === 0}
          className="shrink-0 rounded border border-line px-2 py-0.5 text-[11px] text-ink-3 hover:border-danger-line hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
        >
          清空
        </button>
      </header>

      <div className="flex flex-wrap items-start gap-3 px-3 py-2.5">
        {picks.length === 0 ? (
          <p className="min-w-[240px] flex-1 text-[12px] text-ink-4">
            在上方画廊勾选任意方案的任意模块，即可把「方案 A · 模块 2 + 方案 C · 模块 1」这样跨方案组合进拼装篮。
          </p>
        ) : (
          <ol className="flex min-w-[280px] flex-1 flex-wrap items-center gap-2">
            {picks.map((pick, index) => (
              <li
                key={pickKey(pick.variantId, pick.blockId)}
                data-testid={`basket-pick-${pick.variantId}-${pick.blockId}`}
                className="flex items-center gap-1 rounded-lg border border-brand-line bg-brand-softer py-1 pl-1.5 pr-1 text-[12px] text-ink-2"
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-brand text-[11px] font-semibold text-white">
                  {index + 1}
                </span>
                <span className="max-w-[260px] truncate">
                  <span className="font-medium text-ink">{pick.variantLabel}</span>
                  <span className="mx-1 text-ink-4">·</span>
                  {pick.blockLabel}
                </span>
                <button
                  type="button"
                  title="上移"
                  aria-label={`上移：${pick.variantLabel} ${pick.blockLabel}`}
                  disabled={index === 0}
                  onClick={() => reorderPicks(index, index - 1)}
                  className="flex h-5 w-5 items-center justify-center rounded text-ink-4 hover:bg-white hover:text-brand disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ArrowUp size={12} />
                </button>
                <button
                  type="button"
                  title="下移"
                  aria-label={`下移：${pick.variantLabel} ${pick.blockLabel}`}
                  disabled={index === picks.length - 1}
                  onClick={() => reorderPicks(index, index + 1)}
                  className="flex h-5 w-5 items-center justify-center rounded text-ink-4 hover:bg-white hover:text-brand disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ArrowDown size={12} />
                </button>
                <button
                  type="button"
                  title="移除"
                  aria-label={`移除：${pick.variantLabel} ${pick.blockLabel}`}
                  onClick={() => togglePickBlock(pick.variantId, pick.blockId)}
                  className="flex h-5 w-5 items-center justify-center rounded text-ink-4 hover:bg-danger-soft hover:text-danger"
                >
                  <X size={12} />
                </button>
              </li>
            ))}
          </ol>
        )}

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[11px] text-ink-4">
            目标页面
            <select
              aria-label="目标页面"
              value={targetPageId}
              onChange={(event) => setTargetPageId(event.target.value)}
              className={`${CONTROL_CLASS} max-w-[190px]`}
            >
              <option value="">请选择目标页面</option>
              {pageOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-[11px] text-ink-4">
            合入模式
            <select
              aria-label="合入模式"
              value={insertMode}
              onChange={(event) => setInsertMode(event.target.value as CherryPickInsertMode)}
              className={`${CONTROL_CLASS} max-w-[160px]`}
            >
              {INSERT_MODE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          {insertMode !== 'replace-page' ? (
            <input
              aria-label="目标容器或槽位 ID"
              value={targetContainerId}
              onChange={(event) => setTargetContainerId(event.target.value)}
              placeholder={insertMode === 'replace-slot' ? '槽位 blockId（必填）' : '容器 blockId（可选）'}
              className={`${CONTROL_CLASS} w-44`}
            />
          ) : null}

          <button
            type="button"
            disabled={!canMerge}
            onClick={() => void executeCherryPickMerge()}
            className="flex h-8 items-center gap-1.5 rounded bg-brand px-3 text-[12px] font-medium text-white transition-colors hover:bg-brand-strong disabled:cursor-not-allowed disabled:bg-brand-disabled"
          >
            {mergeStatus === 'merging' ? '拼装中…' : '一键拼装合入目标页'}
          </button>
        </div>
      </div>

      {mergeStatus === 'error' && mergeError ? (
        <div
          data-testid="merge-status"
          className="border-t border-danger-line bg-danger-soft px-3 py-1.5 text-[12px] text-danger"
        >
          拼装失败：{mergeError}
        </div>
      ) : null}

      {mergeStatus === 'success' && lastMerge ? (
        <div
          data-testid="merge-status"
          className="border-t border-success-line bg-success-soft px-3 py-1.5 text-[12px] text-success"
        >
          已合入 {lastMerge.mergedBlockCount} 个模块到「{targetPageLabel}」；合入前已自动保存快照「
          {lastMerge.snapshot.name}」，可在快照抽屉一键撤回。
        </div>
      ) : null}
    </section>
  );
}
