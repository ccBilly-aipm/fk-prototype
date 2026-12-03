import type { FilterItem } from '@fk/shared';
import { usePreviewRuntime } from '../preview/PreviewRuntime';
import type { BlockComponentProps } from './types';
import { CONTROL_CLASS, DraftInput, SelectControl, stopCanvasGesture } from './ui';

const INPUT_WIDTH: Partial<Record<FilterItem['controlType'], string>> = {
  input: 'w-[200px]',
  select: 'w-[150px]',
  date: 'w-[150px]',
  radioCards: 'w-auto',
};

export function FilterBarBlock({ block, onUpdateProps, previewMode }: BlockComponentProps<'FilterBar'>) {
  const { items, showQuery = true, showReset = true } = block.props;
  const context = usePreviewRuntime();
  const runtime = previewMode ? context : null;
  const values = runtime?.filterValues(block.id, items);

  const updateValue = (id: string, value: string) => {
    if (runtime) runtime.setFilterValue(block.id, id, value);
    else if (!previewMode) onUpdateProps({ items: items.map((item) => (item.id === id ? { ...item, value } : item)) });
  };

  const renderControl = (item: FilterItem) => {
    const widthClass = INPUT_WIDTH[item.controlType] ?? 'w-[200px]';
    const value = values?.[item.id] ?? item.value ?? '';
    const inputType = item.controlType === 'date'
      ? (/^\d{4}-\d{2}$/.test(item.value ?? '') ? 'month' : 'date')
      : 'text';
    const textControl = (placeholder?: string) => runtime ? (
      <input
        type={inputType}
        className={`${CONTROL_CLASS} ${widthClass}`}
        value={value}
        placeholder={placeholder}
        onChange={(event) => updateValue(item.id, event.target.value)}
        onKeyDown={(event) => {
          if (showQuery && values && event.key === 'Enter') runtime.query(block.id, values);
        }}
      />
    ) : (
      <DraftInput value={value} inputType={inputType} placeholder={placeholder}
        onCommit={(next) => updateValue(item.id, next)} className={`${CONTROL_CLASS} ${widthClass}`} />
    );
    switch (item.controlType) {
      case 'select':
        return (
          <SelectControl
            value={value}
            options={item.options ?? []}
            placeholder={item.placeholder ?? '全部'}
            onChange={(value) => updateValue(item.id, value)}
            className={widthClass}
          />
        );
      case 'date':
        return textControl(item.placeholder ?? '请选择日期');
      case 'radioCards':
        return (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            {(item.options ?? []).map((option) => {
              const active = option.value === value;
              return (
                <button
                  key={option.value}
                  type="button"
                  className={`h-7 rounded border px-2.5 text-xs transition-colors ${
                    active
                      ? 'border-brand bg-brand-soft font-medium text-brand'
                      : 'border-line bg-white text-ink-2 hover:border-brand hover:text-brand'
                  }`}
                  onMouseDown={stopCanvasGesture}
                  onPointerDown={stopCanvasGesture}
                  onClick={(event) => {
                    event.stopPropagation();
                    updateValue(item.id, option.value);
                  }}
                >
                  {option.label}
                </button>
              );
            })}
          </span>
        );
      default:
        return textControl(item.placeholder);
    }
  };

  return (
    <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-line bg-white px-4 py-3">
      {items.map((item) => (
        <label key={item.id} className="flex min-w-0 items-center gap-2 text-xs text-ink-2">
          <span className="shrink-0 whitespace-nowrap">{item.label}</span>
          {renderControl(item)}
        </label>
      ))}
      {(showQuery || showReset) && (
        <span className="ml-auto flex items-center gap-2">
          {showReset && (
            <button
              type="button"
              className="inline-flex h-8 items-center justify-center rounded border border-line bg-white px-3 text-[13px] text-ink-2 transition-colors hover:border-brand hover:text-brand"
              onClick={runtime ? () => runtime.resetFilters() : undefined}
            >
              重置
            </button>
          )}
          {showQuery && (
            <button
              type="button"
              className="inline-flex h-8 items-center justify-center rounded border border-brand bg-brand px-3 text-[13px] font-medium text-white transition-colors hover:border-brand-strong hover:bg-brand-strong"
              onClick={runtime && values ? () => runtime.query(block.id, values) : undefined}
            >
              查询
            </button>
          )}
        </span>
      )}
    </section>
  );
}

export default FilterBarBlock;
