import type { BlockNode, BlockType, ExplorationListItem } from '@fk/shared';
import { BlockRenderer } from '../blocks/BlockRenderer';
import {
  describeExplorationBlock,
  moduleBadgeText,
  pickKey,
  useExploreStore,
} from '../store/exploreStore';

const PREVIEWABLE_TYPES = new Set<BlockType>([
  'PageHeader',
  'KpiGroup',
  'StatusTabs',
  'FilterBar',
  'DataTable',
  'FormSection',
  'GridContainer',
  'FreeHtmlBlock',
  'modal-drawer',
  'dropdown-select',
  'tooltip-field',
  'excel-action',
]);

function ModulePreview({ block }: { block: BlockNode }) {
  if (!PREVIEWABLE_TYPES.has(block.type)) {
    return (
      <div className="rounded-md border border-dashed border-line-strong bg-fill-faint px-3 py-8 text-center text-[12px] text-ink-4">
        {describeExplorationBlock(block)} · 请在画布中查看完整效果
      </div>
    );
  }
  return (
    <BlockRenderer
      block={block}
      isSelected={false}
      onUpdateProps={() => undefined}
      previewMode
      refreshKey={0}
    />
  );
}

export interface VariantGalleryProps {
  batch: ExplorationListItem;
  className?: string;
}

export function VariantGallery({ batch, className }: VariantGalleryProps) {
  const picks = useExploreStore((state) => state.picks);
  const togglePickBlock = useExploreStore((state) => state.togglePickBlock);
  const pickedKeys = new Set(picks.map((pick) => pickKey(pick.variantId, pick.blockId)));

  return (
    <div
      data-testid="variant-gallery"
      className={`flex min-h-0 flex-1 items-stretch gap-3 overflow-x-auto bg-fill-disabled p-3 ${className ?? ''}`}
    >
      {batch.variants.map((variant, variantIndex) => (
        <section
          key={variant.variantId}
          data-testid={`variant-${variant.variantId}`}
          className="flex w-[360px] shrink-0 flex-col overflow-hidden rounded-xl border border-line bg-white shadow-sm"
        >
          <header className="shrink-0 border-b border-line px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[13px] font-semibold text-ink">{variant.label}</span>
              <span className="shrink-0 rounded-full bg-fill px-1.5 py-0.5 text-[11px] text-ink-4">
                {variant.blocks.length} 个模块
              </span>
            </div>
            {variant.summary ? (
              <p className="mt-1 line-clamp-2 text-[11px] leading-5 text-ink-4">{variant.summary}</p>
            ) : null}
          </header>

          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-2.5">
            {variant.blocks.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-line-strong bg-fill-faint px-4 py-12 text-center">
                <span className="text-[12px] font-medium text-ink-3">等待 Agent 写入候选方案</span>
                <span className="text-[11px] text-ink-4">复制标准探索指令交给 AI 后，画廊会自动热刷新</span>
              </div>
            ) : (
              variant.blocks.map((block, blockIndex) => {
                const picked = pickedKeys.has(pickKey(variant.variantId, block.id));
                const badge = moduleBadgeText(variantIndex, blockIndex);
                return (
                  <div
                    key={block.id}
                    data-testid={`explore-module-${variant.variantId}-${block.id}`}
                    data-picked={picked ? 'true' : 'false'}
                    className={`relative rounded-lg border p-2.5 pt-9 transition-colors ${
                      picked
                        ? 'border-brand bg-brand-softer ring-2 ring-brand/20'
                        : 'border-line bg-white hover:border-brand-line'
                    }`}
                  >
                    <div
                      className={`absolute inset-x-0 top-0 flex h-7 items-center justify-between gap-2 rounded-t-lg border-b px-2 ${
                        picked ? 'border-brand-line bg-brand-muted' : 'border-line bg-fill-faint'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            picked ? 'bg-brand text-white' : 'bg-white text-brand'
                          }`}
                        >
                          {badge}
                        </span>
                        <span className="truncate text-[10px] text-ink-4">
                          {describeExplorationBlock(block)}
                        </span>
                      </span>
                      <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] text-ink-3">
                        <input
                          type="checkbox"
                          className="h-3.5 w-3.5 cursor-pointer accent-brand"
                          aria-label={`选择 ${badge}`}
                          checked={picked}
                          onChange={() => togglePickBlock(variant.variantId, block.id)}
                        />
                        加入拼装
                      </label>
                    </div>
                    <div className="min-w-0">
                      <ModulePreview block={block} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      ))}
    </div>
  );
}
