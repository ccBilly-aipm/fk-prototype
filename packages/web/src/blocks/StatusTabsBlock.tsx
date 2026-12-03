import { useState } from 'react';
import { usePreviewButton, usePreviewRuntime } from '../preview/PreviewRuntime';
import { ActionButton, stopCanvasGesture } from './ui';
import type { BlockComponentProps } from './types';

export function StatusTabsBlock({ block, previewMode }: BlockComponentProps<'StatusTabs'>) {
  const { tabs, activeTabId, actions } = block.props;

  const context = usePreviewRuntime();
  const runtime = previewMode ? context : null;
  const dispatch = usePreviewButton(previewMode, block.id);
  const [localTab, setLocalTab] = useState<string>();

  return (
    <section className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="状态筛选">
        {tabs.map((tab) => {
          const active = tab.id === (runtime ? runtime.activeTab(block) : (previewMode ? localTab : undefined) ?? activeTabId);
          const count = runtime?.tabCount(block, tab.id) ?? tab.count;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`inline-flex h-7 items-center gap-1 rounded border px-2.5 text-[13px] transition-colors ${
                active
                  ? 'border-brand-line bg-brand-soft font-semibold text-brand'
                  : 'border-line bg-white text-ink-2 hover:border-brand-line hover:text-brand'
              }`}
              onMouseDown={previewMode ? stopCanvasGesture : undefined}
              onPointerDown={previewMode ? stopCanvasGesture : undefined}
              onClick={previewMode ? (event) => {
                event.stopPropagation();
                if (runtime) void runtime.dispatch({ control: tab, blockId: block.id }, () => runtime.selectTab(block, tab.id));
                else setLocalTab(tab.id);
              } : undefined}
            >
              <span>{tab.label}</span>
              {count !== undefined && (
                <span className={`tabular-nums ${active ? 'text-brand' : 'text-ink-4'}`}>
                  （{count}）
                </span>
              )}
            </button>
          );
        })}
      </div>
      {actions && actions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {actions.map((action) => (
            <ActionButton key={action.id} action={action} onClick={dispatch && (() => dispatch(action))} />
          ))}
        </div>
      )}
    </section>
  );
}

export default StatusTabsBlock;
