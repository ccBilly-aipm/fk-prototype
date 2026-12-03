import { usePreviewRuntime } from '../../preview/PreviewRuntime';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Plus, Search, X } from 'lucide-react';
import { createId } from '@fk/shared';
import type { DropdownOption } from '@fk/shared';
import type { BlockComponentProps } from '../types';
import { stopCanvasGesture } from '../ui';
import { DraftInput, MiniIconButton } from '../ui';
import { AdaptiveBlockShell } from './AdaptiveBlockShell';
import {
  addChildAt,
  findDropdownOptionPath,
  flattenDropdownOptions,
  normalizeDropdownValues,
  optionPathLabel,
  patchOptionAt,
  removeOptionAt,
} from './dropdownOptions';

const EDIT_INPUT_CLASS =
  'h-6 rounded border border-line bg-white px-1 text-[11px] text-ink outline-none transition-colors focus:border-brand';
const PANEL_OPTION_CLASS =
  'flex w-full items-center gap-1 rounded px-2 py-1.5 text-left text-xs text-ink transition-colors hover:bg-fill';

interface OptionEditHandlers {
  onPatch: (path: number[], patch: Partial<DropdownOption>) => void;
  onRemove: (path: number[]) => void;
  onAddChild: (path: number[]) => void;
}

function OptionEditorRows({
  options,
  path,
  depth,
  handlers,
}: {
  options: DropdownOption[];
  path: number[];
  depth: number;
  handlers: OptionEditHandlers;
}) {
  return (
    <div className="space-y-1">
      {options.map((option, index) => {
        const here = [...path, index];
        return (
          <div key={`${here.join('.')}:${option.label}`}>
            <div className="flex items-center gap-1" style={{ paddingLeft: depth * 14 }}>
              <DraftInput
                value={option.label}
                placeholder="选项文案"
                className={`${EDIT_INPUT_CLASS} min-w-0 flex-1`}
                onCommit={(label) => handlers.onPatch(here, { label })}
              />
              <DraftInput
                value={option.value}
                placeholder="选项值"
                className={`${EDIT_INPUT_CLASS} w-20 shrink-0 font-mono`}
                onCommit={(value) => handlers.onPatch(here, { value })}
              />
              <MiniIconButton title={`删除选项 ${option.label}`} danger onClick={() => handlers.onRemove(here)}>
                <X size={12} />
              </MiniIconButton>
              {depth === 0 && (
                <MiniIconButton title={`为 ${option.label} 添加子项`} onClick={() => handlers.onAddChild(here)}>
                  <Plus size={12} />
                </MiniIconButton>
              )}
            </div>
            {option.children && option.children.length > 0 && (
              <OptionEditorRows options={option.children} path={here} depth={depth + 1} handlers={handlers} />
            )}
          </div>
        );
      })}
    </div>
  );
}

export function DropdownSelectBlock({
  block,
  isSelected,
  onUpdateProps,
  previewMode,
}: BlockComponentProps<'dropdown-select'>) {
  const { label, placeholder, multiple, searchable, options } = block.props;
  const context = usePreviewRuntime();
  const runtime = previewMode ? context : null;
  const propValues = normalizeDropdownValues(block.props.value, multiple);
  const serializedPropValues = JSON.stringify(propValues);
  const [localSelection, setSelected] = useState<string[]>(propValues);
  const selected = runtime ? runtime.dropdownValues(block.id) ?? propValues : localSelection;
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [trail, setTrail] = useState<DropdownOption[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const editable = isSelected && !previewMode;

  useEffect(() => {
    setSelected(JSON.parse(serializedPropValues) as string[]);
  }, [serializedPropValues]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setTrail([]);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setTrail([]);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const columns = useMemo(() => {
    const result: DropdownOption[][] = [options];
    let level = options;
    for (const node of trail) {
      const next = level.find((option) => option.value === node.value)?.children ?? [];
      if (next.length === 0) break;
      result.push(next);
      level = next;
    }
    return result;
  }, [options, trail]);

  const searchLeaves = useMemo(() => {
    const trimmed = keyword.trim().toLowerCase();
    const leaves = flattenDropdownOptions(options);
    if (!trimmed) return leaves;
    return leaves.filter((leaf) => optionPathLabel(leaf.path).toLowerCase().includes(trimmed));
  }, [options, keyword]);

  const commitSelection = (next: string[]) => {
    if (runtime) {
      if (JSON.stringify(next) !== JSON.stringify(selected)) runtime.changeDropdown(block.id, next);
    } else {
      setSelected(next);
      onUpdateProps({ value: multiple ? next : next[0] ?? '' });
    }
  };

  const selectValue = (value: string) => {
    if (multiple) {
      commitSelection(
        selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value],
      );
      return;
    }
    commitSelection([value]);
    setOpen(false);
    setKeyword('');
    setTrail([]);
  };

  const selectedPathLabel = (value: string): string | null => {
    const path = findDropdownOptionPath(options, value);
    return path ? optionPathLabel(path) : null;
  };

  const singleLabel = !multiple && selected[0] !== undefined ? selectedPathLabel(selected[0]) : null;

  const updateOptions = (next: DropdownOption[]) => onUpdateProps({ options: next });
  const editHandlers: OptionEditHandlers = {
    onPatch: (path, patch) => updateOptions(patchOptionAt(options, path, patch)),
    onRemove: (path) => updateOptions(removeOptionAt(options, path)),
    onAddChild: (path) =>
      updateOptions(addChildAt(options, path, { label: '新子项', value: createId('opt') })),
  };

  const renderColumn = (list: DropdownOption[], levelIndex: number) => (
    <div className="min-w-[172px] max-w-[240px] flex-1 p-1" key={`level-${levelIndex}`}>
      {levelIndex > 0 && <div className="mb-1 truncate px-2 text-[10px] text-ink-4">{trail[levelIndex - 1]?.label}</div>}
      {list.length === 0 ? (
        <div className="px-2 py-2 text-xs text-placeholder">暂无可选项</div>
      ) : (
        list.map((option) => {
          const hasChildren = (option.children?.length ?? 0) > 0;
          const active = selected.includes(option.value);
          return (
            <button
              key={option.value}
              type="button"
              data-option-value={option.value}
              className={`${PANEL_OPTION_CLASS} ${hasChildren ? 'font-medium' : ''}`}
              onMouseDown={stopCanvasGesture}
              onClick={(event) => {
                event.stopPropagation();
                if (hasChildren) {
                  setTrail((previous) => [...previous.slice(0, levelIndex), option]);
                  return;
                }
                selectValue(option.value);
              }}
            >
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {hasChildren ? (
                <ChevronRight size={12} className="shrink-0 text-ink-4" />
              ) : active ? (
                <Check size={12} className="shrink-0 text-brand" />
              ) : null}
            </button>
          );
        })
      )}
    </div>
  );

  const panel = (
    <div
      className="absolute left-0 top-full z-40 mt-1 flex max-w-[min(560px,92vw)] flex-col rounded-md border border-line bg-white shadow-lg"
      data-testid="dropdown-panel"
      onMouseDown={stopCanvasGesture}
    >
      {searchable && (
        <div className="flex items-center gap-1.5 border-b border-fill px-2 py-1.5">
          <Search size={12} className="shrink-0 text-ink-4" />
          <input
            autoFocus
            value={keyword}
            placeholder="搜索选项"
            aria-label="搜索选项"
            className="h-6 min-w-0 flex-1 bg-transparent text-xs text-ink outline-none placeholder:text-placeholder"
            onChange={(event) => setKeyword(event.target.value)}
          />
          {keyword && (
            <button
              type="button"
              title="清空搜索"
              className="flex h-4 w-4 items-center justify-center rounded text-ink-4 hover:bg-fill hover:text-ink"
              onClick={() => setKeyword('')}
            >
              <X size={11} />
            </button>
          )}
        </div>
      )}
      {keyword.trim() !== '' ? (
        <div className="max-h-64 min-w-[220px] overflow-y-auto p-1" data-testid="dropdown-search-results">
          {searchLeaves.length === 0 ? (
            <div className="px-2 py-2 text-xs text-placeholder">没有匹配的选项</div>
          ) : (
            searchLeaves.map((leaf) => (
              <button
                key={leaf.option.value}
                type="button"
                data-option-value={leaf.option.value}
                className={PANEL_OPTION_CLASS}
                onMouseDown={stopCanvasGesture}
                onClick={(event) => {
                  event.stopPropagation();
                  selectValue(leaf.option.value);
                }}
              >
                <span className="min-w-0 flex-1 truncate">{optionPathLabel(leaf.path)}</span>
                {selected.includes(leaf.option.value) && <Check size={12} className="shrink-0 text-brand" />}
              </button>
            ))
          )}
        </div>
      ) : options.length === 0 ? (
        <div className="px-2 py-2 text-xs text-placeholder">暂无可选项</div>
      ) : (
        <div className="flex max-h-72 overflow-y-auto">{columns.map((list, index) => renderColumn(list, index))}</div>
      )}
    </div>
  );

  return (
    <AdaptiveBlockShell layout={block.layout} testId="enhanced-dropdown">
      <div className="rounded-md border border-line bg-white px-4 py-3">
        {label ? <div className="mb-1 text-xs text-ink-2">{label}</div> : null}
        <div ref={rootRef} className="relative">
          <div
            role="combobox"
            aria-expanded={open}
            aria-haspopup="listbox"
            data-testid="dropdown-trigger"
            className={`flex min-h-8 w-full cursor-pointer items-center gap-1.5 rounded border bg-white px-2.5 py-1 text-[13px] transition-colors ${
              open ? 'border-brand ring-2 ring-brand/10' : 'border-line hover:border-brand'
            }`}
            onMouseDown={stopCanvasGesture}
            onPointerDown={stopCanvasGesture}
            onClick={(event) => {
              event.stopPropagation();
              setOpen((value) => !value);
              if (open) {
                setKeyword('');
                setTrail([]);
              }
            }}
          >
            {multiple && selected.length > 0 ? (
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                {selected.map((value) => {
                  const text = selectedPathLabel(value);
                  if (!text) return null;
                  return (
                    <span
                      key={value}
                      className="inline-flex max-w-full items-center gap-0.5 rounded bg-brand-soft px-1.5 py-0.5 text-[11px] text-brand"
                    >
                      <span className="truncate">{text}</span>
                      <button
                        type="button"
                        title={`移除 ${text}`}
                        aria-label={`移除 ${text}`}
                        className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded hover:bg-brand-line/60"
                        onClick={(event) => {
                          event.stopPropagation();
                          commitSelection(selected.filter((item) => item !== value));
                        }}
                      >
                        <X size={10} />
                      </button>
                    </span>
                  );
                })}
              </span>
            ) : (
              <span className={`min-w-0 flex-1 truncate ${singleLabel ? 'text-ink' : 'text-placeholder'}`}>
                {singleLabel ?? placeholder ?? '请选择'}
              </span>
            )}
            <ChevronDown
              size={13}
              className={`shrink-0 text-ink-2 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </div>
          {open && panel}
        </div>

        {editable && (
          <div className="mt-2 rounded-md border border-dashed border-brand-line bg-brand-softer/40 p-2">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[10px] font-medium text-brand">选项快编</span>
              <button
                type="button"
                className="flex items-center gap-0.5 rounded border border-dashed border-brand px-1.5 py-0.5 text-[10px] text-brand transition-colors hover:bg-white"
                onMouseDown={stopCanvasGesture}
                onPointerDown={stopCanvasGesture}
                onClick={() =>
                  updateOptions([...options, { label: '新选项', value: createId('opt') }])
                }
              >
                <Plus size={10} />
                新增选项
              </button>
            </div>
            {options.length === 0 ? (
              <div className="px-1 py-1.5 text-[10px] text-placeholder">暂无选项，先新增一个</div>
            ) : (
              <OptionEditorRows options={options} path={[]} depth={0} handlers={editHandlers} />
            )}
            <div className="mt-1 text-[10px] text-ink-4">
              选项文案与值失焦即保存；带子项的选项在预览态按层级展开选择。
            </div>
          </div>
        )}
      </div>
    </AdaptiveBlockShell>
  );
}

export default DropdownSelectBlock;
