import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import type { BlockNode, CellValue, FormField } from '@fk/shared';
import type { ReactNode } from 'react';
import type { BlockComponentProps } from '../types';
import { useBlockSlotApi } from '../blockSlots';
import { CONTROL_CLASS, MiniIconButton, SelectControl, stopCanvasGesture } from '../ui';
import { AdaptiveBlockShell } from './AdaptiveBlockShell';
import { usePreviewRuntime } from '../../preview/PreviewRuntime';
import { ModalFormContext } from '../../preview/modalForm';
import type { RowPatch } from '../../features/preview/filterRows';

export interface ModalDrawerBlockProps extends BlockComponentProps<'modal-drawer'> {
  renderChildren?: (children: BlockNode[]) => ReactNode;
}

const PRIMARY_BUTTON_CLASS =
  'inline-flex h-8 shrink-0 items-center justify-center rounded border border-brand bg-brand px-3 text-[13px] font-medium text-white transition-colors hover:border-brand-strong hover:bg-brand-strong';
const DEFAULT_BUTTON_CLASS =
  'inline-flex h-8 shrink-0 items-center justify-center rounded border border-line bg-white px-3 text-[13px] text-ink-2 transition-colors hover:border-brand hover:text-brand';

function initialFieldValue(field: FormField): CellValue {
  if (field.value !== undefined && field.value !== null) return field.value;
  return field.controlType === 'switch' ? false : '';
}

function ModalFieldControl({ field, setValue }: { field: FormField; setValue: (value: CellValue) => void }) {
  const value = initialFieldValue(field);
  const text = value === null || value === undefined ? '' : String(value);

  switch (field.controlType) {
    case 'textarea':
      return (
        <textarea
          value={text}
          rows={2}
          placeholder={field.placeholder}
          aria-label={field.label}
          className={`${CONTROL_CLASS} block h-auto min-h-[52px] w-full resize-y py-1.5`}
          onMouseDown={stopCanvasGesture}
          onPointerDown={stopCanvasGesture}
          onChange={(event) => setValue(event.target.value)}
        />
      );
    case 'select':
      return (
        <SelectControl
          value={text}
          options={field.options ?? []}
          placeholder={field.placeholder ?? '请选择'}
          onChange={setValue}
          className="w-full"
        />
      );
    case 'date':
      return (
        <input
          type="date"
          value={text}
          aria-label={field.label}
          className={`${CONTROL_CLASS} w-full`}
          onMouseDown={stopCanvasGesture}
          onPointerDown={stopCanvasGesture}
          onChange={(event) => setValue(event.target.value)}
        />
      );
    case 'number':
      return (
        <input
          type="number"
          value={text}
          placeholder={field.placeholder ?? '请输入数字'}
          aria-label={field.label}
          className={`${CONTROL_CLASS} w-full`}
          onMouseDown={stopCanvasGesture}
          onPointerDown={stopCanvasGesture}
          onChange={(event) => setValue(event.target.value === '' ? null : event.target.valueAsNumber)}
        />
      );
    case 'radioCards':
      return (
        <span className="flex flex-wrap items-center gap-1.5">
          {(field.options ?? []).map((option) => {
            const active = option.value === text;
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
                  setValue(option.value);
                }}
              >
                {option.label}
              </button>
            );
          })}
        </span>
      );
    case 'switch': {
      const on = value === true;
      return (
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={field.label}
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
            on ? 'bg-brand' : 'bg-line-strong'
          }`}
          onMouseDown={stopCanvasGesture}
          onPointerDown={stopCanvasGesture}
          onClick={(event) => {
            event.stopPropagation();
            setValue(!on);
          }}
        >
          <span
            className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
              on ? 'translate-x-[18px]' : 'translate-x-0.5'
            }`}
          />
        </button>
      );
    }
    default:
      return (
        <input
          value={text}
          placeholder={field.placeholder ?? '请输入'}
          aria-label={field.label}
          className={`${CONTROL_CLASS} w-full`}
          onMouseDown={stopCanvasGesture}
          onPointerDown={stopCanvasGesture}
          onChange={(event) => setValue(event.target.value)}
        />
      );
  }
}

function ModalFields({ fields, onChange }: {
  fields: FormField[];
  onChange?: (id: string, value: CellValue) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {fields.map((field) => (
        <div key={field.id} className="min-w-0">
          <div className="mb-1 flex min-w-0 items-center gap-1 text-xs text-ink-2">
            <span className="truncate">{field.label}</span>
            {field.required && <span className="shrink-0 text-danger">*</span>}
          </div>
          <ModalFieldControl field={field} setValue={(value) => onChange?.(field.id, value)} />
        </div>
      ))}
    </div>
  );
}

interface OverlayProps {
  mode: 'modal' | 'drawer';
  title: string;
  description?: string;
  content?: string;
  fields: FormField[];
  width: number;
  onClose: () => void;
  initialValues?: RowPatch;
  onConfirm?: (values: RowPatch) => boolean;
  childrenSlot?: ReactNode;
}

function ModalDrawerOverlay({
  mode,
  title,
  description,
  content,
  fields,
  width,
  onClose,
  initialValues,
  onConfirm,
  childrenSlot,
}: OverlayProps) {
  const [entered, setEntered] = useState(false);
  const [values, setValues] = useState<RowPatch>(() =>
    initialValues ?? Object.fromEntries(fields.map((field) => [field.id, initialFieldValue(field)])));
  const setValue = (id: string, value: CellValue) => setValues((current) => ({ ...current, [id]: value }));
  const draft = fields.map((field) => ({ ...field, value: values[field.id] }));
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // 覆盖层优先消费 Esc：阻止同事件再触发预览退出等外层快捷键
      event.preventDefault();
      event.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose]);

  const panelStyle =
    mode === 'modal'
      ? { width: `${width}px`, maxWidth: 'calc(100vw - 32px)' }
      : { width: `${width}px`, maxWidth: '92vw' };

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex"
      data-enhanced-overlay={mode}
      data-testid="enhanced-modal-overlay"
      onMouseDown={onClose}
    >
      <div
        className={`absolute inset-0 bg-black/40 transition-opacity duration-150 ${entered ? 'opacity-100' : 'opacity-0'}`}
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={
          mode === 'modal'
            ? `relative z-10 m-auto flex max-h-[86vh] flex-col overflow-hidden rounded-lg bg-white shadow-2xl transition-all duration-150 ${
                entered ? 'scale-100 opacity-100' : 'scale-95 opacity-0'
              }`
            : `relative z-10 ml-auto flex h-full flex-col overflow-hidden border-l border-line bg-white shadow-2xl transition-transform duration-200 ${
                entered ? 'translate-x-0' : 'translate-x-full'
              }`
        }
        style={panelStyle}
        onMouseDown={stopCanvasGesture}
      >
        <header className="flex shrink-0 items-center gap-2 border-b border-fill px-4 py-3">
          <span className="h-3.5 w-[3px] shrink-0 rounded bg-brand" />
          <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{title || '未命名弹窗'}</h3>
          <MiniIconButton title={`关闭${mode === 'modal' ? '弹窗' : '抽屉'}`} onClick={onClose}>
            <X size={15} />
          </MiniIconButton>
        </header>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {description ? <p className="text-xs leading-5 text-ink-3">{description}</p> : null}
          {content ? <p className="whitespace-pre-wrap text-[13px] leading-6 text-ink-2">{content}</p> : null}
          {draft.length > 0 ? (
            <ModalFields fields={draft} onChange={setValue} />
          ) : null}
          <ModalFormContext.Provider value={{ values, setValue }}>{childrenSlot}</ModalFormContext.Provider>
        </div>
        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-fill px-4 py-3">
          <button type="button" className={DEFAULT_BUTTON_CLASS} onClick={onClose}>
            取消
          </button>
          <button type="button" className={PRIMARY_BUTTON_CLASS} onClick={() => {
            if (!onConfirm || onConfirm(values)) onClose();
          }}>
            确定
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

export function ModalDrawerBlock({
  block,
  isSelected,
  previewMode,
  renderChildren,
}: ModalDrawerBlockProps) {
  const { mode, triggerLabel, title, width, description, content } = block.props;
  const fields = block.props.fields ?? [];
  const [open, setOpen] = useState(false);
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const slotApi = useBlockSlotApi();
  const runtime = usePreviewRuntime();
  const [submitted, setSubmitted] = useState(false);
  const children = block.children ?? [];
  const modeLabel = mode === 'drawer' ? '抽屉' : '弹窗';
  const editable = isSelected && !previewMode;

  const renderChildrenSlot = (): ReactNode => {
    if (children.length === 0) return null;
    if (renderChildren) return renderChildren(children);
    if (!slotApi) return null;
    return <div className="space-y-3">{children.map((child) => slotApi.renderBlock(child))}</div>;
  };

  if (!previewMode) {
    return (
      <AdaptiveBlockShell layout={block.layout} testId="enhanced-modal-edit">
        <section className="rounded-md border border-line bg-white px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-brand-softer px-1.5 py-0.5 text-[10px] font-medium text-brand">
              {modeLabel}
            </span>
            <button
              type="button"
              className={PRIMARY_BUTTON_CLASS}
              title={`编辑态：展开/收起${modeLabel}内容预览`}
              onMouseDown={stopCanvasGesture}
              onPointerDown={stopCanvasGesture}
              onClick={(event) => {
                event.stopPropagation();
                setPreviewExpanded((value) => !value);
              }}
            >
              {triggerLabel}
            </button>
            <button
              type="button"
              className="inline-flex h-7 items-center gap-1 rounded border border-dashed border-line-strong px-2 text-xs text-ink-3 transition-colors hover:border-brand hover:text-brand"
              aria-expanded={previewExpanded}
              onMouseDown={stopCanvasGesture}
              onPointerDown={stopCanvasGesture}
              onClick={(event) => {
                event.stopPropagation();
                setPreviewExpanded((value) => !value);
              }}
            >
              {previewExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              {previewExpanded ? '收起内容预览' : '展开内容预览'}
            </button>
            <span className="ml-auto text-[10px] text-ink-4">
              预览态点击按钮真实{mode === 'modal' ? '弹窗' : '滑出抽屉'}
            </span>
          </div>
          {previewExpanded && (
            <div
              className="mt-3 rounded-md border border-dashed border-brand-line bg-brand-softer/40 p-3"
              data-testid="enhanced-inline-preview"
            >
              <div className="mb-1 text-[13px] font-semibold text-ink">{title || '未命名弹窗'}</div>
              {description ? <div className="mb-2 text-xs leading-5 text-ink-3">{description}</div> : null}
              {content ? <div className="mb-2 whitespace-pre-wrap text-xs leading-5 text-ink-2">{content}</div> : null}
              {fields.length > 0 ? (
                <div className="pointer-events-none opacity-90">
                  <ModalFields fields={fields} />
                </div>
              ) : null}
              {renderChildrenSlot()}
              {editable ? (
                <div className="mt-2 text-[10px] text-ink-4">在右侧属性面板调整{modeLabel}标题、宽度与字段。</div>
              ) : null}
            </div>
          )}
        </section>
      </AdaptiveBlockShell>
    );
  }

  return (
    <AdaptiveBlockShell layout={block.layout} testId="enhanced-modal-preview">
      <section className="flex flex-wrap items-center gap-3 rounded-md border border-line bg-white px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium text-ink">{title || `${modeLabel}标题`}</div>
          {!runtime && <div className="text-xs text-ink-4">
            点击按钮{mode === 'modal' ? '弹出居中弹窗' : '从右侧滑出抽屉'}
          </div>}
        </div>
        <button
          type="button"
          className={PRIMARY_BUTTON_CLASS}
          onMouseDown={stopCanvasGesture}
          onPointerDown={stopCanvasGesture}
          onClick={(event) => {
            event.stopPropagation();
            setSubmitted(false);
            if (runtime) {
              void runtime.dispatch({ control: { id: block.id, label: triggerLabel }, blockId: block.id }, () => {
                runtime.openOverlay(block.id);
              });
            } else setOpen(true);
          }}
        >
          {triggerLabel}
        </button>
      </section>
      {submitted && <div role="status">{block.props.submit?.message ?? '提交成功'}</div>}
      {!runtime && open && (
        <ModalDrawerOverlay
          mode={mode}
          title={title}
          description={description}
          content={content}
          fields={fields}
          width={Math.max(320, Math.min(Number.isFinite(width ?? 520) ? Number(width) : 520, 1080))}
          onClose={() => setOpen(false)}
          onConfirm={() => { setSubmitted(true); return true; }}
          childrenSlot={renderChildrenSlot()}
        />
      )}
    </AdaptiveBlockShell>
  );
}

export function PreviewModal({ renderBlock }: { renderBlock: (block: BlockNode) => ReactNode }) {
  const runtime = usePreviewRuntime();
  const opened = runtime?.overlay;
  if (!runtime || !opened) return null;
  const { block, row } = opened;
  const { mode, title, width = 520, fields = [], description, content } = block.props;
  return (
    <ModalDrawerOverlay
      key={`${block.id}-${row?.tableId ?? ''}-${row?.rowId ?? ''}`}
      mode={mode}
      title={title}
      description={description}
      content={content}
      fields={fields}
      width={Math.max(320, Math.min(Number.isFinite(width) ? width : 520, 1080))}
      initialValues={runtime.initialValues(opened)}
      onClose={runtime.closeOverlay}
      onConfirm={(values) => runtime.submit(opened, values)}
      childrenSlot={block.children?.map(renderBlock)}
    />
  );
}

export default ModalDrawerBlock;
