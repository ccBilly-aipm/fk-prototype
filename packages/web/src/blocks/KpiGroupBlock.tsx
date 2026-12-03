import { InlineText, TONE_TEXT_CLASS } from './ui';
import { usePreviewPage } from '../features/preview/previewContext';
import type { BlockComponentProps } from './types';

const KPI_GRID_CLASS: Record<2 | 3 | 4 | 5 | 6, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-2 @min-[760px]:grid-cols-4',
  5: 'grid-cols-2 @min-[760px]:grid-cols-5',
  6: 'grid-cols-2 @min-[760px]:grid-cols-3 @min-[1080px]:grid-cols-6',
};

export function KpiGroupBlock({ block, onUpdateProps, previewMode }: BlockComponentProps<'KpiGroup'>) {
  const { columns, items } = block.props;
  const preview = usePreviewPage();
  const editable = !previewMode || !!preview?.editCopy;

  const updateItem = (id: string, patch: Partial<(typeof items)[number]>) => {
    onUpdateProps({ items: items.map((item) => (item.id === id ? { ...item, ...patch } : item)) });
  };

  if (items.length === 0) {
    if (previewMode) return null;
    return (
      <section className="rounded-md border border-dashed border-line bg-white/60 px-4 py-6 text-center text-xs text-ink-4">
        选中后可在右侧属性面板添加指标卡
      </section>
    );
  }

  return (
    <div className="@container">
      <section className={`grid items-stretch gap-3 ${KPI_GRID_CLASS[columns]}`}>
        {items.map((item) => (
          <div key={item.id} className="min-w-0 rounded-md border border-line bg-white px-4 py-3">
            <InlineText
              value={item.label}
              editable={editable}
              onCommit={(value) => updateItem(item.id, { label: value })}
              className="text-xs text-ink-4"
            />
            <div className="mt-1 flex min-w-0 items-baseline gap-1">
              <InlineText
                value={item.value}
                editable={editable}
                onCommit={(value) => updateItem(item.id, { value })}
                className={`truncate text-[22px] font-semibold leading-8 tabular-nums ${TONE_TEXT_CLASS[item.tone ?? 'default']}`}
              />
              {item.unit && (
                <InlineText
                  value={item.unit}
                  editable={editable}
                  onCommit={(value) => updateItem(item.id, { unit: value })}
                  className="shrink-0 text-xs text-ink-4"
                />
              )}
            </div>
            {item.delta && (
              <InlineText
                value={item.delta}
                editable={editable}
                onCommit={(value) => updateItem(item.id, { delta: value })}
                className={`mt-0.5 block truncate text-xs ${TONE_TEXT_CLASS[item.deltaTone ?? 'default']}`}
              />
            )}
          </div>
        ))}
      </section>
    </div>
  );
}

export default KpiGroupBlock;
