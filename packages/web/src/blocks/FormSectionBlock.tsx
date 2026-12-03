import { useContext } from 'react';
import { ModalFormContext } from '../preview/modalForm';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { createId } from '@fk/shared';
import type { CellValue, FormField } from '@fk/shared';
import { usePreviewPage } from '../features/preview/previewContext';
import type { BlockComponentProps } from './types';
import { CONTROL_CLASS, DraftInput, InlineText, MiniIconButton, SelectControl, stopCanvasGesture } from './ui';

function TextareaControl({ field, onChange }: { field: FormField; onChange: (value: string) => void }) {
  const value = field.value === null || field.value === undefined ? '' : String(field.value);
  return (
    <textarea
      key={`${field.id}-${value}`}
      defaultValue={value}
      rows={3}
      placeholder={field.placeholder}
      className={`${CONTROL_CLASS} block h-auto min-h-[76px] w-full resize-y py-2`}
      onMouseDown={stopCanvasGesture}
      onPointerDown={stopCanvasGesture}
      onClick={stopCanvasGesture}
      onBlur={(event) => {
        if (event.target.value !== value) onChange(event.target.value);
      }}
    />
  );
}

function SwitchControl({ field, onChange }: { field: FormField; onChange: (value: boolean) => void }) {
  const on = field.value === true;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
        on ? 'bg-brand' : 'bg-line-strong'
      }`}
      onMouseDown={stopCanvasGesture}
      onPointerDown={stopCanvasGesture}
      onClick={(event) => {
        event.stopPropagation();
        onChange(!on);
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

function FieldControl({ field, onChange }: { field: FormField; onChange: (value: string | boolean) => void }) {
  const rawValue = field.value === null || field.value === undefined ? '' : String(field.value);
  switch (field.controlType) {
    case 'textarea':
      return <TextareaControl field={field} onChange={onChange} />;
    case 'select':
      return (
        <SelectControl
          value={rawValue}
          options={field.options ?? []}
          placeholder={field.placeholder ?? '请选择'}
          onChange={onChange}
        />
      );
    case 'date':
      return (
        <DraftInput
          value={rawValue}
          inputType="date"
          placeholder={field.placeholder ?? '请选择日期'}
          onCommit={onChange}
          className={`${CONTROL_CLASS} w-full`}
        />
      );
    case 'number':
      return (
        <DraftInput
          value={rawValue}
          inputType="number"
          placeholder={field.placeholder ?? '请输入数字'}
          onCommit={onChange}
          className={`${CONTROL_CLASS} w-full`}
        />
      );
    case 'radioCards':
      return (
        <span className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))' }}>
          {(field.options ?? []).map((option) => {
            const active = option.value === rawValue;
            return (
              <button
                key={option.value}
                type="button"
                className={`h-8 rounded border text-xs transition-colors ${
                  active
                    ? 'border-brand bg-brand-soft font-medium text-brand'
                    : 'border-line bg-white text-ink-2 hover:border-brand hover:text-brand'
                }`}
                onMouseDown={stopCanvasGesture}
                onPointerDown={stopCanvasGesture}
                onClick={(event) => {
                  event.stopPropagation();
                  onChange(option.value);
                }}
              >
                {option.label}
              </button>
            );
          })}
        </span>
      );
    case 'switch':
      return <SwitchControl field={field} onChange={onChange} />;
    default:
      return (
        <DraftInput
          value={rawValue}
          placeholder={field.placeholder ?? '请输入'}
          onCommit={onChange}
          className={`${CONTROL_CLASS} w-full`}
        />
      );
  }
}

export function FormSectionBlock({
  block,
  isSelected,
  onUpdateProps,
  previewMode,
}: BlockComponentProps<'FormSection'>) {
  const { title, columns, fields } = block.props;
  const modal = useContext(ModalFormContext);
  const editable = isSelected && !previewMode;
  const preview = usePreviewPage();
  const copyEditable = !previewMode || !!preview?.editCopy;

  const updateField = (id: string, patch: Partial<FormField>) => {
    onUpdateProps({ fields: fields.map((field) => (field.id === id ? { ...field, ...patch } : field)) });
  };

  const setFieldValue = (field: FormField, raw: string | boolean) => {
    let value: CellValue = raw;
    if (typeof raw === 'string' && field.controlType === 'number') {
      const numeric = Number(raw.replace(/,/g, ''));
      value = raw.trim() === '' ? null : Number.isFinite(numeric) ? numeric : raw;
    }
    if (modal) modal.setValue(field.id, value);
    else updateField(field.id, { value });
  };

  const moveField = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= fields.length) return;
    const next = [...fields];
    const [field] = next.splice(index, 1);
    if (!field) return;
    next.splice(target, 0, field);
    onUpdateProps({ fields: next });
  };

  const addField = () => {
    const suffix = fields.length + 1;
    onUpdateProps({
      fields: [
        ...fields,
        {
          id: createId('fld'),
          label: `新增字段 ${suffix}`,
          controlType: 'input',
          placeholder: '请输入',
        },
      ],
    });
  };

  return (
    <section className="overflow-hidden rounded-md border border-line bg-white">
      {(title !== undefined && title !== '') || editable ? (
        <div className="flex items-center gap-2 border-b border-fill px-4 py-3">
          <span className="h-3.5 w-[3px] shrink-0 rounded bg-brand" />
          {title !== undefined && title !== '' ? (
            <InlineText
              value={title}
              editable={copyEditable}
              onCommit={(value) => onUpdateProps({ title: value })}
              className="text-[13px] font-semibold text-ink"
            />
          ) : (
            <span className="text-[13px] font-semibold text-line-strong">未命名字段组</span>
          )}
        </div>
      ) : null}
      <div className="grid p-4" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: 16 }}>
        {fields.map((field, index) => {
          const span = Math.min(Math.max(field.span ?? 1, 1), columns);
          return (
            <div
              key={field.id}
              className="group/field relative min-w-0"
              style={{ gridColumn: `span ${span}` }}
            >
              <div className="mb-1 flex min-w-0 items-center gap-1 text-xs text-ink-2">
                <InlineText
                  value={field.label}
                  editable={copyEditable}
                  onCommit={(value) => updateField(field.id, { label: value })}
                  className="truncate"
                />
                {field.required && <span className="shrink-0 text-danger">*</span>}
              </div>
              <FieldControl field={modal && field.id in modal.values ? { ...field, value: modal.values[field.id] } : field} onChange={(value) => setFieldValue(field, value)} />
              {field.hint && <div className="mt-1 text-xs leading-5 text-ink-4">{field.hint}</div>}
              {editable && (
                <span className="absolute -right-1 -top-1 z-10 hidden items-center gap-0.5 rounded border border-line bg-white px-0.5 py-0.5 shadow-sm group-hover/field:flex">
                  <MiniIconButton title="上移字段" disabled={index === 0} onClick={() => moveField(index, -1)}>
                    <ChevronUp size={13} />
                  </MiniIconButton>
                  <MiniIconButton
                    title="下移字段"
                    disabled={index === fields.length - 1}
                    onClick={() => moveField(index, 1)}
                  >
                    <ChevronDown size={13} />
                  </MiniIconButton>
                  <MiniIconButton
                    title="删除字段"
                    danger
                    onClick={() => onUpdateProps({ fields: fields.filter((item) => item.id !== field.id) })}
                  >
                    <X size={13} />
                  </MiniIconButton>
                </span>
              )}
            </div>
          );
        })}
      </div>
      {editable && (
        <div className="border-t border-fill px-4 py-3">
          <button
            type="button"
            className="flex w-full items-center justify-center gap-1 rounded border border-dashed border-line-strong py-2 text-xs text-ink-2 transition-colors hover:border-brand hover:text-brand"
            onMouseDown={stopCanvasGesture}
            onPointerDown={stopCanvasGesture}
            onClick={addField}
          >
            + 加字段
          </button>
        </div>
      )}
    </section>
  );
}

export default FormSectionBlock;
