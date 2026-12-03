import { activeVariantOf } from '@fk/shared';
import { modalFields, visiblePageBlocks } from '../../features/preview/filterRows';
import { Plus, X } from 'lucide-react';
import { createId } from '@fk/shared';
import type {
  BlockLayout,
  BlockNode,
  DropdownOption,
  ExcelColumn,
  FieldType,
  FormField,
  Option,
} from '@fk/shared';
import type { ReactNode } from 'react';
import { useEditorStore } from '../../store/editorStore';
import { CommitInput, CommitTextarea, ListRow } from '../../canvas/InlineEditors';
import { addChildAt, patchOptionAt, removeOptionAt } from './dropdownOptions';

type UpdateProps = (patch: Record<string, unknown>) => void;
type BlockOf<T extends BlockNode['type']> = Extract<BlockNode, { type: T }>;

const SELECT =
  'rounded border border-line bg-white px-1 py-1 text-xs text-ink outline-none transition-colors focus:border-brand';

const FIELD_CONTROL_OPTIONS: Array<{ value: FieldType; label: string }> = [
  { value: 'input', label: '输入框' },
  { value: 'textarea', label: '多行文本' },
  { value: 'number', label: '数字' },
  { value: 'select', label: '下拉框' },
  { value: 'date', label: '日期' },
  { value: 'radioCards', label: '单选卡片' },
  { value: 'switch', label: '开关' },
];

function Section({ title, extra, children }: { title: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b border-fill px-3 py-2.5">
      <div className="mb-1.5 flex min-h-5 items-center justify-between gap-1">
        <h3 className="text-[11px] font-semibold text-ink">{title}</h3>
        {extra}
      </div>
      <div className="space-y-1.5">{children}</div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-14 shrink-0 text-[11px] text-ink-3">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function SwitchRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-[11px] text-ink-3">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-4 w-7 shrink-0 rounded-full transition-colors ${checked ? 'bg-brand' : 'bg-line-strong'}`}
      >
        <span
          className={`absolute top-0.5 h-3 w-3 rounded-full bg-white shadow-sm transition-all ${
            checked ? 'left-3.5' : 'left-0.5'
          }`}
        />
      </button>
    </div>
  );
}

function Segmented<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex rounded-md border border-line bg-fill-disabled p-0.5">
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          onClick={() => onChange(option.value)}
          className={`flex-1 rounded px-1 py-0.5 text-[11px] transition-colors ${
            value === option.value ? 'bg-white font-medium text-ink shadow-sm' : 'text-ink-3 hover:text-ink'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function SelectBox({
  value,
  options,
  onChange,
  className = '',
}: {
  value: string | number;
  options: Array<{ value: string | number; label: string }>;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <select value={value} onChange={(event) => onChange(event.target.value)} className={`${SELECT} ${className}`}>
      {options.map((option) => (
        <option key={String(option.value)} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-0.5 rounded border border-dashed border-brand px-1.5 py-0.5 text-[10px] text-brand transition-colors hover:bg-brand-softer"
    >
      <Plus size={10} />
      {label}
    </button>
  );
}

function RowIconButton({ title, onClick }: { title: string; onClick: () => void }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-ink-4 transition-colors hover:bg-fill hover:text-danger"
    >
      <X size={11} />
    </button>
  );
}

function EmptyHint({ children }: { children: ReactNode }) {
  return (
    <div className="rounded border border-dashed border-fill px-2 py-1.5 text-center text-[10px] text-placeholder">
      {children}
    </div>
  );
}

function moveItem<T>(list: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item!);
  return next;
}

function useUpdate(blockId: string, override?: UpdateProps): UpdateProps {
  const storeUpdate = useEditorStore((state) => state.updateBlockProps);
  return (patch) => {
    if (override) override(patch);
    else storeUpdate(blockId, patch);
  };
}

function FlatOptionsEditor({ options, onChange }: { options: Option[]; onChange: (options: Option[]) => void }) {
  return (
    <div className="space-y-1">
      {options.map((option, index) => (
        <div key={index} className="flex items-center gap-1">
          <CommitInput
            value={option.label}
            placeholder="选项名"
            className="flex-1"
            onCommit={(value) => onChange(options.map((item, i) => (i === index ? { ...item, label: value } : item)))}
          />
          <CommitInput
            value={option.value}
            placeholder="值"
            className="flex-1 font-mono"
            onCommit={(value) => onChange(options.map((item, i) => (i === index ? { ...item, value } : item)))}
          />
          <RowIconButton title="删除选项" onClick={() => onChange(options.filter((_, i) => i !== index))} />
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...options, { label: `选项 ${options.length + 1}`, value: `option-${options.length + 1}` }])}
        className="text-[10px] text-brand hover:underline"
      >
        + 添加选项
      </button>
    </div>
  );
}

export function ModalDrawerEditor({
  block,
  onUpdateProps,
}: {
  block: BlockOf<'modal-drawer'>;
  onUpdateProps?: UpdateProps;
}) {
  const update = useUpdate(block.id, onUpdateProps);
  const props = block.props;
  const fields = props.fields ?? [];
  const page = useEditorStore((state) => state.currentPage);
  const variantId = useEditorStore((state) => state.activeVariantId);
  const tables = visiblePageBlocks(page ? activeVariantOf(page, variantId)?.blocks ?? [] : [])
    .filter((item) => item.type === 'DataTable');
  const submit = props.submit ?? { kind: 'toast' as const };
  const table = submit.kind === 'write-row' && submit.tableId
    ? tables.find((item) => item.id === submit.tableId)
    : tables[0];


  const setFields = (next: FormField[]) => update({ fields: next });
  const updateField = (id: string, patch: Partial<FormField>) =>
    setFields(fields.map((field) => (field.id === id ? { ...field, ...patch } : field)));

  return (
    <>
      <Section title="弹窗 / 抽屉">
        <Field label="形态">
          <Segmented
            value={props.mode}
            options={[
              { value: 'modal', label: '弹窗' },
              { value: 'drawer', label: '抽屉' },
            ]}
            onChange={(mode) => update({ mode })}
          />
        </Field>
        <Field label="按钮">
          <CommitInput value={props.triggerLabel} className="w-full" onCommit={(value) => update({ triggerLabel: value })} />
        </Field>
        <Field label="标题">
          <CommitInput value={props.title} className="w-full" onCommit={(value) => update({ title: value })} />
        </Field>
        <Field label="宽度">
          <CommitInput
            value={props.width === undefined ? '' : String(props.width)}
            type="number"
            className="w-20"
            onCommit={(value) => {
              const numeric = Number(value);
              update({
                width:
                  value.trim() === '' || !Number.isFinite(numeric)
                    ? 520
                    : Math.max(320, Math.min(1080, Math.round(numeric))),
              });
            }}
          />
        </Field>
        <Field label="描述">
          <CommitTextarea value={props.description ?? ''} rows={2} onCommit={(value) => update({ description: value })} />
        </Field>
        <Field label="内容">
          <CommitTextarea value={props.content ?? ''} rows={3} onCommit={(value) => update({ content: value })} />
        </Field>
      </Section>

      <Section title="确定按钮">
        <Field label="提交动作">
          <SelectBox className="w-full" value={submit.kind}
            options={[{ value: 'toast', label: '显示确认提示' }, { value: 'write-row', label: '写入预览表格' }]}
            onChange={(kind) => update({ submit: { kind, message: submit.message } })} />
        </Field>
        <Field label="提示文案">
          <CommitInput value={submit.message ?? ''} placeholder="提交成功" className="w-full"
            onCommit={(message) => update({ submit: { ...submit, message } })} />
        </Field>
        {submit.kind === 'write-row' && (
          <>
            <Field label="目标表格">
              <SelectBox className="w-full" value={submit.tableId ?? ''}
                options={[
                  { value: '', label: '来源表格或同页首个表格' },
                  ...tables.map((item) => ({ value: item.id, label: item.id })),
                ]}
                onChange={(tableId) => update({ submit: { ...submit, tableId: tableId || undefined, fieldMap: undefined } })} />
            </Field>
            {table && modalFields(block).map((field) => (
              <label className="block space-y-1 text-xs text-ink-3" key={field.id}>
                <span>{field.label}写入列</span>
                <SelectBox className="w-full" value={submit.fieldMap?.[field.id] ?? ''}
                  options={[
                    { value: '', label: '按字段名称自动匹配' },
                    ...table.props.columns.filter((column) => column.type !== 'action')
                      .map((column) => ({ value: column.key, label: column.title })),
                  ]}
                  onChange={(key) => {
                    const fieldMap = { ...submit.fieldMap };
                    if (key) fieldMap[field.id] = key;
                    else delete fieldMap[field.id];
                    update({ submit: { ...submit, fieldMap } });
                  }} />
              </label>
            ))}
          </>
        )}
      </Section>

      <Section
        title={`弹窗字段（${fields.length}）`}
        extra={
          <AddButton
            label="加字段"
            onClick={() =>
              setFields([...fields, { id: createId('fld'), label: '新字段', controlType: 'input', required: false }])
            }
          />
        }
      >
        {fields.map((field, index) => (
          <ListRow
            key={field.id}
            onMoveUp={index > 0 ? () => setFields(moveItem(fields, index, -1)) : undefined}
            onMoveDown={index < fields.length - 1 ? () => setFields(moveItem(fields, index, 1)) : undefined}
            onRemove={() => setFields(fields.filter((item) => item.id !== field.id))}
          >
            <div className="flex items-center gap-1">
              <CommitInput
                value={field.label}
                placeholder="字段标签"
                className="flex-1"
                onCommit={(label) => updateField(field.id, { label })}
              />
              <SelectBox
                value={field.controlType}
                options={FIELD_CONTROL_OPTIONS}
                onChange={(value) =>
                  updateField(field.id, {
                    controlType: value as FieldType,
                    options:
                      value === 'select' || value === 'radioCards'
                        ? field.options ?? [
                            { label: '选项一', value: 'option-1' },
                            { label: '选项二', value: 'option-2' },
                          ]
                        : field.options,
                  })
                }
              />
            </div>
            <div className="mt-1 flex items-center gap-2">
              <label className="flex shrink-0 items-center gap-1 text-[10px] text-ink-3">
                <input
                  type="checkbox"
                  checked={!!field.required}
                  onChange={(event) => updateField(field.id, { required: event.target.checked })}
                />
                必填
              </label>
              <CommitInput
                value={field.placeholder ?? ''}
                placeholder="占位提示"
                className="min-w-0 flex-1"
                onCommit={(value) => updateField(field.id, { placeholder: value })}
              />
            </div>
            {(field.controlType === 'select' || field.controlType === 'radioCards') && (
              <div className="mt-1 border-t border-dashed border-fill pt-1">
                <div className="mb-1 text-[10px] text-ink-4">字段选项</div>
                <FlatOptionsEditor options={field.options ?? []} onChange={(options) => updateField(field.id, { options })} />
              </div>
            )}
          </ListRow>
        ))}
        {fields.length === 0 && <EmptyHint>还没有弹窗字段</EmptyHint>}
      </Section>
    </>
  );
}

function countDropdownOptions(options: DropdownOption[]): number {
  return options.reduce((total, option) => total + 1 + countDropdownOptions(option.children ?? []), 0);
}

interface OptionTreeEditorProps {
  options: DropdownOption[];
  path: number[];
  depth: number;
  onPatch: (path: number[], patch: Partial<DropdownOption>) => void;
  onRemove: (path: number[]) => void;
  onAddChild: (path: number[]) => void;
}

function OptionTreeEditor({ options, path, depth, onPatch, onRemove, onAddChild }: OptionTreeEditorProps) {
  return (
    <div className="space-y-1">
      {options.map((option, index) => {
        const here = [...path, index];
        return (
          <div key={`${here.join('.')}:${option.label}`}>
            <ListRow>
              <div className="flex items-center gap-1" style={{ paddingLeft: depth * 10 }}>
                <CommitInput
                  value={option.label}
                  placeholder="选项文案"
                  className="min-w-0 flex-1"
                  onCommit={(label) => onPatch(here, { label })}
                />
                <CommitInput
                  value={option.value}
                  placeholder="值"
                  className="w-16 shrink-0 font-mono"
                  onCommit={(value) => onPatch(here, { value })}
                />
                {depth < 2 && (
                  <button
                    type="button"
                    title={`为 ${option.label} 添加子项`}
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-ink-4 hover:bg-fill hover:text-brand"
                    onClick={() => onAddChild(here)}
                  >
                    <Plus size={11} />
                  </button>
                )}
                <RowIconButton title={`删除选项 ${option.label}`} onClick={() => onRemove(here)} />
              </div>
            </ListRow>
            {option.children && option.children.length > 0 && (
              <OptionTreeEditor
                options={option.children}
                path={here}
                depth={depth + 1}
                onPatch={onPatch}
                onRemove={onRemove}
                onAddChild={onAddChild}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export function DropdownSelectEditor({
  block,
  onUpdateProps,
}: {
  block: BlockOf<'dropdown-select'>;
  onUpdateProps?: UpdateProps;
}) {
  const update = useUpdate(block.id, onUpdateProps);
  const props = block.props;

  const changeMultiple = (multiple: boolean) => {
    const current = props.value;
    const normalized = Array.isArray(current) ? current : current ? [current] : [];
    update({ multiple, value: multiple ? normalized : normalized[0] ?? '' });
  };

  return (
    <>
      <Section title="下拉选择">
        <Field label="标签">
          <CommitInput value={props.label} className="w-full" onCommit={(value) => update({ label: value })} />
        </Field>
        <Field label="提示">
          <CommitInput
            value={props.placeholder ?? ''}
            className="w-full"
            onCommit={(value) => update({ placeholder: value })}
          />
        </Field>
        <SwitchRow label="允许多选" checked={props.multiple} onChange={changeMultiple} />
        <SwitchRow label="支持搜索" checked={props.searchable} onChange={(searchable) => update({ searchable })} />
      </Section>

      <Section
        title={`选项（${countDropdownOptions(props.options)}）`}
        extra={
          <AddButton
            label="加选项"
            onClick={() => update({ options: [...props.options, { label: '新选项', value: createId('opt') }] })}
          />
        }
      >
        <OptionTreeEditor
          options={props.options}
          path={[]}
          depth={0}
          onPatch={(path, patch) => update({ options: patchOptionAt(props.options, path, patch) })}
          onRemove={(path) => update({ options: removeOptionAt(props.options, path) })}
          onAddChild={(path) =>
            update({ options: addChildAt(props.options, path, { label: '新子项', value: createId('opt') }) })
          }
        />
        {props.options.length === 0 && <EmptyHint>还没有选项</EmptyHint>}
        <div className="text-[10px] leading-4 text-ink-4">最多编辑三级级联；未选值的选项可作为分组标题。</div>
      </Section>
    </>
  );
}

export function TooltipFieldEditor({
  block,
  onUpdateProps,
}: {
  block: BlockOf<'tooltip-field'>;
  onUpdateProps?: UpdateProps;
}) {
  const update = useUpdate(block.id, onUpdateProps);
  const props = block.props;
  return (
    <Section title="悬浮字段">
      <Field label="字段名">
        <CommitInput value={props.label} className="w-full" onCommit={(value) => update({ label: value })} />
      </Field>
      <Field label="字段值">
        <CommitInput value={props.value} className="w-full" onCommit={(value) => update({ value })} />
      </Field>
      <Field label="触发">
        <Segmented
          value={props.trigger}
          options={[
            { value: 'hover', label: '悬浮' },
            { value: 'click', label: '点击' },
          ]}
          onChange={(trigger) => update({ trigger })}
        />
      </Field>
      <SwitchRow label="必填标记" checked={!!props.required} onChange={(required) => update({ required })} />
      <Field label="弹窗标题">
        <CommitInput
          value={props.popoverTitle ?? ''}
          className="w-full"
          onCommit={(value) => update({ popoverTitle: value })}
        />
      </Field>
      <Field label="说明内容">
        <CommitTextarea
          value={props.popoverContent}
          rows={4}
          onCommit={(value) => update({ popoverContent: value })}
        />
      </Field>
    </Section>
  );
}

export function ExcelActionEditor({
  block,
  onUpdateProps,
}: {
  block: BlockOf<'excel-action'>;
  onUpdateProps?: UpdateProps;
}) {
  const update = useUpdate(block.id, onUpdateProps);
  const props = block.props;

  const setColumns = (columns: ExcelColumn[]) => update({ columns });

  const renameColumnKey = (oldKey: string, nextKey: string) => {
    if (nextKey.trim() === '' || props.columns.some((column) => column.key === nextKey)) return;
    update({
      columns: props.columns.map((column) => (column.key === oldKey ? { ...column, key: nextKey } : column)),
      sampleRows: props.sampleRows.map((row) => {
        const copy = { ...row, [nextKey]: row[oldKey] ?? '' };
        delete copy[oldKey];
        return copy;
      }),
    });
  };

  return (
    <>
      <Section title="Excel 配置">
        <Field label="按钮文案">
          <CommitInput value={props.buttonText} className="w-full" onCommit={(value) => update({ buttonText: value })} />
        </Field>
        <Field label="文件名">
          <CommitInput value={props.fileName} className="w-full" onCommit={(value) => update({ fileName: value })} />
        </Field>
        <Field label="模板路径">
          <CommitInput
            value={props.templateAssetPath ?? ''}
            placeholder="assets/excel/template.csv"
            className="w-full font-mono"
            onCommit={(value) => update({ templateAssetPath: value.trim() })}
          />
        </Field>
        <div className="text-[10px] leading-4 text-ink-4">
          留空时按列头与示例行生成 CSV 下载；画布内的「上传模板」会写入 assets/excel 并回填这里的路径。
        </div>
      </Section>

      <Section
        title={`列头（${props.columns.length}）`}
        extra={
          <AddButton
            label="加一列"
            onClick={() => {
              const used = new Set(props.columns.map((column) => column.key));
              let seq = props.columns.length + 1;
              while (used.has(`field${seq}`)) seq += 1;
              setColumns([...props.columns, { key: `field${seq}`, title: `列 ${seq}`, width: 120 }]);
            }}
          />
        }
      >
        {props.columns.map((column, index) => (
          <ListRow
            key={column.key}
            onMoveUp={index > 0 ? () => setColumns(moveItem(props.columns, index, -1)) : undefined}
            onMoveDown={index < props.columns.length - 1 ? () => setColumns(moveItem(props.columns, index, 1)) : undefined}
            onRemove={() =>
              update({
                columns: props.columns.filter((item) => item.key !== column.key),
                sampleRows: props.sampleRows.map((row) => {
                  const copy = { ...row };
                  delete copy[column.key];
                  return copy;
                }),
              })
            }
          >
            <div className="flex items-center gap-1">
              <CommitInput
                value={column.title}
                placeholder="列头"
                className="flex-1"
                onCommit={(title) => setColumns(props.columns.map((item) => (item.key === column.key ? { ...item, title } : item)))}
              />
              <CommitInput
                value={column.key}
                placeholder="key"
                className="w-20 shrink-0 font-mono"
                onCommit={(key) => renameColumnKey(column.key, key)}
              />
            </div>
          </ListRow>
        ))}
        {props.columns.length === 0 && <EmptyHint>还没有列头</EmptyHint>}
      </Section>

      <Section
        title={`示例行（${props.sampleRows.length}）`}
        extra={
          <AddButton label="加一行" onClick={() => update({ sampleRows: [...props.sampleRows, {}] })} />
        }
      >
        {props.sampleRows.map((row, rowIndex) => (
          <ListRow
            key={rowIndex}
            onRemove={() => update({ sampleRows: props.sampleRows.filter((_, index) => index !== rowIndex) })}
          >
            <div className="space-y-1">
              {props.columns.map((column) => (
                <div key={column.key} className="flex items-center gap-1">
                  <span className="w-16 shrink-0 truncate text-[10px] text-ink-4" title={column.title}>
                    {column.title}
                  </span>
                  <CommitInput
                    value={row[column.key] === null || row[column.key] === undefined ? '' : String(row[column.key])}
                    placeholder={column.title}
                    className="min-w-0 flex-1"
                    onCommit={(value) =>
                      update({
                        sampleRows: props.sampleRows.map((item, index) =>
                          index === rowIndex ? { ...item, [column.key]: value } : item,
                        ),
                      })
                    }
                  />
                </div>
              ))}
              {props.columns.length === 0 && <div className="text-[10px] text-placeholder">先配置列头</div>}
            </div>
          </ListRow>
        ))}
        {props.sampleRows.length === 0 && <EmptyHint>下载时仅导出列头</EmptyHint>}
      </Section>
    </>
  );
}

export function EnhancedLayoutEditor({
  layout,
  onChange,
}: {
  layout?: BlockLayout;
  onChange: (layout: BlockLayout) => void;
}) {
  const current = layout ?? {};
  const patch = (next: BlockLayout) => onChange({ ...current, ...next });
  return (
    <Section title="自适应布局">
      <SwitchRow
        label="撑满剩余空间"
        checked={!!current.fillRemaining}
        onChange={(fillRemaining) => patch({ fillRemaining })}
      />
      <Field label="最小高度">
        <CommitInput
          value={current.minHeight === undefined ? '' : String(current.minHeight)}
          type="number"
          className="w-20"
          onCommit={(value) => {
            const numeric = Number(value);
            patch({
              minHeight: value.trim() === '' || !Number.isFinite(numeric) || numeric <= 0 ? undefined : Math.round(numeric),
            });
          }}
        />
      </Field>
      <Field label="栅格占比">
        <SelectBox
          value={current.colSpan ?? 0}
          options={[
            { value: 0, label: '不设置' },
            ...Array.from({ length: 12 }, (_, index) => ({ value: index + 1, label: `${index + 1} / 12` })),
          ]}
          onChange={(value) => patch({ colSpan: Number(value) === 0 ? undefined : Number(value) })}
        />
      </Field>
      <SwitchRow
        label="宽度自适应"
        checked={!!current.responsive}
        onChange={(responsive) => patch({ responsive })}
      />
      <div className="text-[10px] leading-4 text-ink-4">
        撑满剩余空间用于子页面 flex 容器；栅格占比在 12 栅格容器中生效。
      </div>
    </Section>
  );
}

export const ENHANCED_PROPERTY_EDITORS = {
  'modal-drawer': ModalDrawerEditor,
  'dropdown-select': DropdownSelectEditor,
  'tooltip-field': TooltipFieldEditor,
  'excel-action': ExcelActionEditor,
} as const;

export function EnhancedPropertyEditor({
  block,
  onUpdateProps,
}: {
  block: BlockNode;
  onUpdateProps?: UpdateProps;
}) {
  switch (block.type) {
    case 'modal-drawer':
      return <ModalDrawerEditor block={block} onUpdateProps={onUpdateProps} />;
    case 'dropdown-select':
      return <DropdownSelectEditor block={block} onUpdateProps={onUpdateProps} />;
    case 'tooltip-field':
      return <TooltipFieldEditor block={block} onUpdateProps={onUpdateProps} />;
    case 'excel-action':
      return <ExcelActionEditor block={block} onUpdateProps={onUpdateProps} />;
    default:
      return null;
  }
}

export default EnhancedPropertyEditor;
