import { BLOCK_TYPES, activeVariantOf, createId, findBlock, walkBlocks } from '@fk/shared';
import type {
  ActionItem,
  BlockNode,
  BlockPropsMap,
  BlockType,
  CellValue,
  ChartPoint,
  ColumnType,
  ControlType,
  DataColumn,
  DataRow,
  FieldType,
  FilterItem,
  GridLayout,
  KpiItem,
  Option,
  StatusOption,
  StatusTab,
  Tone,
} from '@fk/shared';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useEditorStore } from '../store/editorStore';
import { getDefaultBlockProps } from '../blocks/registry';
import { EnhancedLayoutEditor, EnhancedPropertyEditor, isEnhancedBlockType } from '../blocks/enhanced';
import { ActionBindingEditor } from '../preview/ActionBindingEditor';
import { BLOCK_SPECS } from './blockBridge';
import { CommitInput, CommitTextarea, ListRow } from './InlineEditors';

type BlockOf<T extends BlockType> = Extract<BlockNode, { type: T }>;

const SELECT =
  'rounded border border-line bg-white px-1 py-1 text-xs text-ink outline-none transition-colors focus:border-brand';

const DEFAULT_STATUS_MAP: StatusOption[] = [
  { value: 'done', label: '已完成', tone: 'success' },
  { value: 'processing', label: '进行中', tone: 'info' },
  { value: 'pending', label: '待处理', tone: 'warning' },
];

const DEFAULT_OPTIONS: Option[] = [
  { label: '选项一', value: 'option-1' },
  { label: '选项二', value: 'option-2' },
];

const EMPTY_BLOCKS: BlockNode[] = [];

const TONE_OPTIONS: Array<{ value: Tone; label: string }> = [
  { value: 'default', label: '默认' },
  { value: 'success', label: '成功' },
  { value: 'warning', label: '警告' },
  { value: 'danger', label: '风险' },
  { value: 'info', label: '信息' },
];

const COLUMN_TYPE_OPTIONS: Array<{ value: ColumnType; label: string }> = [
  { value: 'text', label: '文本' },
  { value: 'number', label: '数字' },
  { value: 'status', label: '状态标签' },
  { value: 'action', label: '操作链接' },
];

const FILTER_CONTROL_OPTIONS: Array<{ value: ControlType; label: string }> = [
  { value: 'input', label: '输入框' },
  { value: 'select', label: '下拉框' },
  { value: 'date', label: '日期' },
  { value: 'radioCards', label: '单选卡片' },
];

const FIELD_CONTROL_OPTIONS: Array<{ value: FieldType; label: string }> = [
  { value: 'input', label: '输入框' },
  { value: 'textarea', label: '多行文本' },
  { value: 'number', label: '数字' },
  { value: 'select', label: '下拉框' },
  { value: 'date', label: '日期' },
  { value: 'radioCards', label: '单选卡片' },
  { value: 'switch', label: '开关' },
];

function latestBlock(blockId: string): BlockNode | null {
  const { currentPage, activeVariantId } = useEditorStore.getState();
  if (!currentPage) return null;
  return findBlock(activeVariantOf(currentPage, activeVariantId)?.blocks ?? EMPTY_BLOCKS, blockId) ?? null;
}

function freshProps<T extends BlockType>(block: BlockNode, type: T): BlockPropsMap[T] | null {
  const latest = latestBlock(block.id);
  if (!latest || latest.type !== type) return null;
  return latest.props as BlockPropsMap[T];
}

function toNumber(raw: string): number | undefined {
  const value = Number(raw);
  return raw.trim() === '' || Number.isNaN(value) ? undefined : value;
}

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
      <span className="w-12 shrink-0 text-[11px] text-ink-3">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function InfoRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <span className="shrink-0 text-[11px] text-ink-3">{label}</span>
      <span className={`min-w-0 truncate text-right text-[11px] text-ink ${mono ? 'font-mono text-[10px]' : ''}`} title={value}>
        {value}
      </span>
    </div>
  );
}

function EmptyHint({ children }: { children: ReactNode }) {
  return <div className="rounded border border-dashed border-fill px-2 py-1.5 text-center text-[10px] text-placeholder">{children}</div>;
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

function SwitchRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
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

function moveItem<T>(list: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item!);
  return next;
}

function OptionsEditor({ options, onChange }: { options: Option[]; onChange: (options: Option[]) => void }) {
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

function GenericMetaSection({ block }: { block: BlockNode }) {
  const updateBlockMeta = useEditorStore((state) => state.updateBlockMeta);
  return (
    <Section title="通用属性">
      <SwitchRow label="在画布中显示" checked={!block.hidden} onChange={(value) => updateBlockMeta(block.id, { hidden: !value })} />
      <SwitchRow label="改版红框标注" checked={!!block.marked} onChange={(value) => updateBlockMeta(block.id, { marked: value })} />
    </Section>
  );
}

function ActionsEditor({
  actions,
  onAdd,
  onRemove,
  onUpdate,
}: {
  actions: ActionItem[];
  onAdd: () => void;
  onRemove: (id: string) => void;
  onUpdate: (id: string, patch: Partial<ActionItem>) => void;
}) {
  return (
    <Section title={`操作按钮（${actions.length}）`} extra={<AddButton label="加按钮" onClick={onAdd} />}>
      {actions.map((action) => (
        <ListRow key={action.id} onRemove={() => onRemove(action.id)}>
          <CommitInput value={action.label} placeholder="按钮文案" onCommit={(value) => onUpdate(action.id, { label: value })} />
          <select
            value={action.variant ?? 'default'}
            onChange={(event) => onUpdate(action.id, { variant: event.target.value as ActionItem['variant'] })}
            className={`${SELECT} mt-1 w-full`}
            aria-label="按钮样式"
          >
            <option value="default">默认按钮</option>
            <option value="primary">主按钮</option>
            <option value="danger">危险按钮</option>
          </select>
          <ActionBindingEditor label={action.label} value={action.binding}
            onChange={(binding) => onUpdate(action.id, { binding })} />
        </ListRow>
      ))}
      {actions.length === 0 && <EmptyHint>暂无操作按钮</EmptyHint>}
    </Section>
  );
}

function ActionBarEditor({ block }: { block: BlockOf<'ActionBar'> }) {
  const update = useEditorStore((state) => state.updateBlockProps);
  const editActions = (updater: (items: ActionItem[]) => ActionItem[]) => {
    const fresh = freshProps(block, 'ActionBar');
    if (fresh) update(block.id, { actions: updater(fresh.actions) });
  };

  return (
    <ActionsEditor
      actions={block.props.actions}
      onAdd={() => editActions((items) => [...items, { id: createId('action'), label: '新按钮' }])}
      onRemove={(id) => editActions((items) => items.filter((item) => item.id !== id))}
      onUpdate={(id, patch) => editActions((items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)))}
    />
  );
}

function ChartEditor({ block }: { block: BlockOf<'Chart'> }) {
  const update = useEditorStore((state) => state.updateBlockProps);
  const { kind, title, unit, points } = block.props;
  const editPoints = (updater: (items: ChartPoint[]) => ChartPoint[]) => {
    const fresh = freshProps(block, 'Chart');
    if (fresh) update(block.id, { points: updater(fresh.points) });
  };
  const editPoint = (id: string, patch: Partial<ChartPoint>) =>
    editPoints((items) => items.map((point) => point.id === id ? { ...point, ...patch } : point));

  return (
    <>
      <Section title="图表设置">
        <Field label="类型">
          <select aria-label="图表类型" className={`${SELECT} w-full`} value={kind}
            onChange={(event) => update(block.id, { kind: event.target.value })}>
            <option value="bar">柱状图</option><option value="line">折线图</option>
          </select>
        </Field>
        <Field label="标题"><CommitInput value={title} placeholder="图表标题" className="w-full" onCommit={(value) => update(block.id, { title: value })} /></Field>
        <Field label="单位"><CommitInput value={unit ?? ''} placeholder="可选" className="w-full" onCommit={(value) => update(block.id, { unit: value })} /></Field>
      </Section>
      <Section title={`数据点（${points.length}）`} extra={<AddButton label="加数据点" onClick={() =>
        editPoints((items) => [...items, { id: createId('point'), label: `数据 ${items.length + 1}`, value: 0 }])} />}>
        {points.map(({ id, label, value }) => (
          <ListRow key={id} onRemove={() => editPoints((items) => items.filter((point) => point.id !== id))}>
            <div className="grid grid-cols-2 gap-1">
              <CommitInput value={label} placeholder="数据标签" className="min-w-0" onCommit={(text) => editPoint(id, { label: text })} />
              <CommitInput value={String(value)} placeholder="数值" className="min-w-0" onCommit={(text) => {
                const next = toNumber(text);
                if (next !== undefined && Number.isFinite(next)) editPoint(id, { value: next });
              }} />
            </div>
          </ListRow>
        ))}
        {points.length === 0 && <EmptyHint>暂无数据点</EmptyHint>}
      </Section>
    </>
  );
}

function NoticeEditor({ block }: { block: BlockOf<'Notice'> }) {
  const update = useEditorStore((state) => state.updateBlockProps);
  const { kind, title, description } = block.props;
  return (
    <Section title="提示内容">
      <Field label="类型">
        <select aria-label="提示类型" className={`${SELECT} w-full`} value={kind}
          onChange={(event) => update(block.id, { kind: event.target.value })}>
          <option value="info">信息</option><option value="success">成功</option><option value="warning">警告</option>
          <option value="danger">错误</option><option value="empty">空态</option>
        </select>
      </Field>
      <Field label="标题"><CommitInput value={title} placeholder="提示标题" className="w-full" onCommit={(value) => update(block.id, { title: value })} /></Field>
      <Field label="说明"><CommitTextarea value={description ?? ''} rows={2} onCommit={(value) => update(block.id, { description: value })} /></Field>
    </Section>
  );
}

function PageHeaderEditor({ block }: { block: BlockOf<'PageHeader'> }) {
  const update = useEditorStore((state) => state.updateBlockProps);
  const props = block.props;

  const editBreadcrumb = (updater: (items: string[]) => string[]) => {
    const fresh = freshProps(block, 'PageHeader');
    if (fresh) update(block.id, { breadcrumb: updater(fresh.breadcrumb) });
  };
  const editActions = (updater: (items: ActionItem[]) => ActionItem[]) => {
    const fresh = freshProps(block, 'PageHeader');
    if (fresh) update(block.id, { actions: updater(fresh.actions) });
  };

  return (
    <>
      <Section title="页头内容">
        <Field label="标题">
          <CommitInput value={props.title} className="w-full" onCommit={(value) => update(block.id, { title: value })} />
        </Field>
        <Field label="描述">
          <CommitTextarea value={props.description ?? ''} rows={2} onCommit={(value) => update(block.id, { description: value })} />
        </Field>
      </Section>
      <Section title={`面包屑（${props.breadcrumb.length}）`} extra={<AddButton label="加层级" onClick={() => editBreadcrumb((items) => [...items, '新层级'])} />}>
        {props.breadcrumb.map((crumb, index) => (
          <div key={index} className="flex items-center gap-1">
            <CommitInput
              value={crumb}
              className="flex-1"
              onCommit={(value) => editBreadcrumb((items) => items.map((item, i) => (i === index ? value : item)))}
            />
            <RowIconButton title="删除层级" onClick={() => editBreadcrumb((items) => items.filter((_, i) => i !== index))} />
          </div>
        ))}
        {props.breadcrumb.length === 0 && <EmptyHint>暂无面包屑层级</EmptyHint>}
      </Section>
      <ActionsEditor
        actions={props.actions}
        onAdd={() => editActions((items) => [...items, { id: createId('action'), label: '新按钮' }])}
        onRemove={(id) => editActions((items) => items.filter((item) => item.id !== id))}
        onUpdate={(id, patch) => editActions((items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)))}
      />
    </>
  );
}

function KpiGroupEditor({ block }: { block: BlockOf<'KpiGroup'> }) {
  const update = useEditorStore((state) => state.updateBlockProps);
  const props = block.props;

  const editItems = (updater: (items: KpiItem[]) => KpiItem[]) => {
    const fresh = freshProps(block, 'KpiGroup');
    if (fresh) update(block.id, { items: updater(fresh.items) });
  };
  const updateItem = (id: string, patch: Partial<KpiItem>) =>
    editItems((items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  return (
    <>
      <Section title="指标卡组">
        <Field label="列数">
          <SelectBox
            value={props.columns}
            options={[2, 3, 4, 5, 6].map((count) => ({ value: count, label: `${count} 列` }))}
            onChange={(value) => update(block.id, { columns: Number(value) })}
          />
        </Field>
      </Section>
      <Section
        title={`指标卡（${props.items.length}）`}
        extra={
          <AddButton
            label="加指标"
            onClick={() => editItems((items) => [...items, { id: createId('kpi'), label: '新指标', value: '0', tone: 'default' }])}
          />
        }
      >
        {props.items.map((item, index) => (
          <ListRow
            key={item.id}
            onMoveUp={index > 0 ? () => editItems((items) => moveItem(items, index, -1)) : undefined}
            onMoveDown={index < props.items.length - 1 ? () => editItems((items) => moveItem(items, index, 1)) : undefined}
            onRemove={() => editItems((items) => items.filter((entry) => entry.id !== item.id))}
          >
            <CommitInput value={item.label} placeholder="指标名" onCommit={(value) => updateItem(item.id, { label: value })} />
            <div className="mt-1 flex items-center gap-1">
              <CommitInput value={item.value} placeholder="数值" className="flex-1" onCommit={(value) => updateItem(item.id, { value })} />
              <CommitInput
                value={item.unit ?? ''}
                placeholder="单位"
                className="w-12 shrink-0"
                onCommit={(value) => updateItem(item.id, { unit: value })}
              />
              <SelectBox
                value={item.tone ?? 'default'}
                options={TONE_OPTIONS}
                onChange={(value) => updateItem(item.id, { tone: value as Tone })}
              />
            </div>
          </ListRow>
        ))}
        {props.items.length === 0 && <EmptyHint>暂无指标卡</EmptyHint>}
      </Section>
    </>
  );
}

function StatusTabsEditor({ block }: { block: BlockOf<'StatusTabs'> }) {
  const update = useEditorStore((state) => state.updateBlockProps);
  const props = block.props;

  const editTabs = (updater: (tabs: StatusTab[]) => StatusTab[]) => {
    const fresh = freshProps(block, 'StatusTabs');
    if (fresh) update(block.id, { tabs: updater(fresh.tabs) });
  };
  const updateTab = (id: string, patch: Partial<StatusTab>) =>
    editTabs((tabs) => tabs.map((tab) => (tab.id === id ? { ...tab, ...patch } : tab)));
  const removeTab = (tabId: string) => {
    const fresh = freshProps(block, 'StatusTabs');
    if (!fresh) return;
    const tabs = fresh.tabs.filter((tab) => tab.id !== tabId);
    update(block.id, {
      tabs,
      activeTabId: fresh.activeTabId === tabId ? tabs[0]?.id ?? '' : fresh.activeTabId,
    });
  };
  const editActions = (updater: (items: ActionItem[]) => ActionItem[]) => {
    const fresh = freshProps(block, 'StatusTabs');
    if (fresh) update(block.id, { actions: updater(fresh.actions ?? []) });
  };

  return (
    <>
      <Section title="页签栏">
        <Field label="当前页签">
          <SelectBox
            value={props.activeTabId}
            options={props.tabs.map((tab) => ({ value: tab.id, label: tab.label }))}
            onChange={(value) => update(block.id, { activeTabId: value })}
          />
        </Field>
        <Field label="状态列">
          <CommitInput value={props.statusKey ?? ''} placeholder="默认识别状态列" className="w-full"
            onCommit={(value) => update(block.id, { statusKey: value.trim() || undefined })} />
        </Field>
      </Section>
      <Section
        title={`页签（${props.tabs.length}）`}
        extra={
          <AddButton
            label="加页签"
            onClick={() => editTabs((tabs) => [...tabs, { id: createId('tab'), label: '新页签', count: 0 }])}
          />
        }
      >
        {props.tabs.map((tab, index) => (
          <ListRow
            key={tab.id}
            onMoveUp={index > 0 ? () => editTabs((tabs) => moveItem(tabs, index, -1)) : undefined}
            onMoveDown={index < props.tabs.length - 1 ? () => editTabs((tabs) => moveItem(tabs, index, 1)) : undefined}
            onRemove={() => removeTab(tab.id)}
          >
            <CommitInput value={tab.label} placeholder="页签文案" onCommit={(value) => updateTab(tab.id, { label: value })} />
            <CommitInput value={tab.statusValue ?? ''} placeholder="状态值（* 代表全部）" className="mt-1 w-full"
              onCommit={(value) => updateTab(tab.id, { statusValue: value.trim() || undefined })} />
            <div className="mt-1 flex items-center gap-1">
              <CommitInput
                value={tab.count === undefined ? '' : String(tab.count)}
                placeholder="数量（留空不显示）"
                className="flex-1"
                onCommit={(value) => updateTab(tab.id, { count: toNumber(value) })}
              />
              <button
                type="button"
                onClick={() => update(block.id, { activeTabId: tab.id })}
                className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] ${
                  props.activeTabId === tab.id
                    ? 'border-brand bg-brand-softer text-brand'
                    : 'border-line text-ink-3 hover:border-brand hover:text-brand'
                }`}
              >
                {props.activeTabId === tab.id ? '当前' : '设为当前'}
              </button>
            </div>
          </ListRow>
        ))}
        {props.tabs.length === 0 && <EmptyHint>暂无页签</EmptyHint>}
      </Section>
      <ActionsEditor
        actions={props.actions ?? []}
        onAdd={() => editActions((items) => [...items, { id: createId('action'), label: '新按钮' }])}
        onRemove={(id) => editActions((items) => items.filter((item) => item.id !== id))}
        onUpdate={(id, patch) => editActions((items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)))}
      />
    </>
  );
}

function FilterBarEditor({ block }: { block: BlockOf<'FilterBar'> }) {
  const update = useEditorStore((state) => state.updateBlockProps);
  const props = block.props;

  const editItems = (updater: (items: FilterItem[]) => FilterItem[]) => {
    const fresh = freshProps(block, 'FilterBar');
    if (fresh) update(block.id, { items: updater(fresh.items) });
  };
  const updateItem = (id: string, patch: Partial<FilterItem>) =>
    editItems((items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  const changeControl = (id: string, controlType: ControlType) => {
    const current = props.items.find((item) => item.id === id);
    const needsOptions = controlType === 'select' || controlType === 'radioCards';
    updateItem(id, {
      controlType,
      options: needsOptions ? current?.options ?? DEFAULT_OPTIONS : current?.options,
    });
  };

  return (
    <>
      <Section title="筛选栏">
        <SwitchRow label="显示查询按钮" checked={props.showQuery !== false} onChange={(value) => update(block.id, { showQuery: value })} />
        <SwitchRow label="显示重置按钮" checked={props.showReset !== false} onChange={(value) => update(block.id, { showReset: value })} />
      </Section>
      <Section
        title={`筛选项（${props.items.length}）`}
        extra={
          <AddButton
            label="加筛选项"
            onClick={() => editItems((items) => [...items, { id: createId('filter'), label: '新筛选项', controlType: 'input', placeholder: '请输入' }])}
          />
        }
      >
        {props.items.map((item, index) => (
          <ListRow
            key={item.id}
            onMoveUp={index > 0 ? () => editItems((items) => moveItem(items, index, -1)) : undefined}
            onMoveDown={index < props.items.length - 1 ? () => editItems((items) => moveItem(items, index, 1)) : undefined}
            onRemove={() => editItems((items) => items.filter((entry) => entry.id !== item.id))}
          >
            <div className="flex items-center gap-1">
              <CommitInput value={item.label} placeholder="筛选名" className="flex-1" onCommit={(value) => updateItem(item.id, { label: value })} />
              <SelectBox
                value={item.controlType}
                options={FILTER_CONTROL_OPTIONS}
                onChange={(value) => changeControl(item.id, value as ControlType)}
              />
            </div>
            <CommitInput
              value={item.placeholder ?? ''}
              placeholder="占位提示"
              className="mt-1 w-full"
              onCommit={(value) => updateItem(item.id, { placeholder: value })}
            />
            <CommitInput value={item.columnKey ?? ''} placeholder="联动列 key（可自动匹配）" className="mt-1 w-full"
              onCommit={(value) => updateItem(item.id, { columnKey: value.trim() || undefined })} />
            {(item.controlType === 'select' || item.controlType === 'radioCards') && (
              <div className="mt-1 border-t border-dashed border-fill pt-1">
                <div className="mb-1 text-[10px] text-ink-4">选项配置</div>
                <OptionsEditor options={item.options ?? []} onChange={(options) => updateItem(item.id, { options })} />
              </div>
            )}
          </ListRow>
        ))}
        {props.items.length === 0 && <EmptyHint>暂无筛选项</EmptyHint>}
      </Section>
    </>
  );
}

function DataTableEditor({ block }: { block: BlockOf<'DataTable'> }) {
  const update = useEditorStore((state) => state.updateBlockProps);
  const props = block.props;

  const editColumns = (updater: (columns: DataColumn[]) => DataColumn[]) => {
    const fresh = freshProps(block, 'DataTable');
    if (fresh) update(block.id, { columns: updater(fresh.columns) });
  };
  const editRows = (updater: (rows: DataRow[]) => DataRow[]) => {
    const fresh = freshProps(block, 'DataTable');
    if (fresh) update(block.id, { rows: updater(fresh.rows) });
  };
  const updateColumn = (id: string, patch: Partial<DataColumn>) =>
    editColumns((columns) => columns.map((column) => (column.id === id ? { ...column, ...patch } : column)));

  const editColumnActions = (id: string, updater: (items: NonNullable<DataColumn['actions']>) => NonNullable<DataColumn['actions']>) =>
    editColumns((columns) => columns.map((column) =>
      column.id === id ? { ...column, actions: updater(column.actions ?? []) } : column));

  const changeColumnType = (id: string, type: ColumnType) => {
    const column = props.columns.find((entry) => entry.id === id);
    if (!column) return;
    const patch: Partial<DataColumn> = { type };
    if (type === 'number') patch.align = 'right';
    if (type === 'status') patch.statusMap = column.statusMap ?? DEFAULT_STATUS_MAP;
    if (type === 'action') patch.actions = column.actions ?? ['查看', '编辑'];
    updateColumn(id, patch);
  };

  const addColumn = () => {
    editColumns((columns) => {
      const used = new Set(columns.map((column) => column.key));
      let seq = columns.length + 1;
      while (used.has(`field${seq}`)) seq += 1;
      return [
        ...columns,
        { id: createId('col'), key: `field${seq}`, title: `新列 ${columns.length + 1}`, type: 'text' },
      ];
    });
  };

  const addRow = () => {
    const fresh = freshProps(block, 'DataTable');
    if (!fresh) return;
    const cells: Record<string, CellValue> = {};
    for (const column of fresh.columns) {
      if (column.type === 'number') cells[column.key] = 0;
      else if (column.type === 'status') cells[column.key] = column.statusMap?.[0]?.value ?? '';
      else cells[column.key] = '';
    }
    update(block.id, { rows: [...fresh.rows, { id: createId('row'), cells }] });
  };

  return (
    <>
      <Section title={`表格列（${props.columns.length}）`} extra={<AddButton label="加一列" onClick={addColumn} />}>
        {props.columns.map((column, index) => (
          <ListRow
            key={column.id}
            onMoveUp={index > 0 ? () => editColumns((columns) => moveItem(columns, index, -1)) : undefined}
            onMoveDown={index < props.columns.length - 1 ? () => editColumns((columns) => moveItem(columns, index, 1)) : undefined}
            onRemove={() => editColumns((columns) => columns.filter((entry) => entry.id !== column.id))}
          >
            <div className="flex items-center gap-1">
              <CommitInput value={column.title} placeholder="列名" className="flex-1" onCommit={(value) => updateColumn(column.id, { title: value })} />
              <SelectBox
                value={column.type}
                options={COLUMN_TYPE_OPTIONS}
                onChange={(value) => changeColumnType(column.id, value as ColumnType)}
              />
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-placeholder">key: {column.key}</div>
            {column.type === 'action' && (
              <div className="mt-2 space-y-2">
                <AddButton label="加行内按钮" onClick={() =>
                  editColumnActions(column.id, (items) => [...items, { id: createId('action'), label: '新按钮' }])} />
                {column.actions?.map((entry, actionIndex) => {
                  const action = typeof entry === 'string' ? { id: entry, label: entry } : entry;
                  const patchAction = (patch: Partial<ActionItem>) => editColumnActions(column.id, (items) =>
                    items.map((item, itemIndex) => {
                      if (itemIndex !== actionIndex) return item;
                      const current = typeof item === 'string' ? { id: item, label: item } : item;
                      return { ...current, ...patch };
                    }));
                  return (
                    <div key={actionIndex} className="rounded border border-fill p-1.5">
                      <div className="flex items-center gap-1">
                        <CommitInput value={action.label} placeholder="行内按钮文案" className="flex-1"
                          onCommit={(label) => patchAction({ label })} />
                        <RowIconButton title="删除行内按钮" onClick={() =>
                          editColumnActions(column.id, (items) => items.filter((_, itemIndex) => itemIndex !== actionIndex))} />
                      </div>
                      <ActionBindingEditor label={action.label} value={action.binding}
                        onChange={(binding) => patchAction({ binding })} />
                    </div>
                  );
                })}
              </div>
            )}
          </ListRow>
        ))}
        {props.columns.length === 0 && <EmptyHint>还没有列，先加一列</EmptyHint>}
      </Section>

      <Section title={`数据行（${props.rows.length} 行）`} extra={<AddButton label="加一行" onClick={addRow} />}>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => editRows((rows) => rows.slice(0, -1))}
            disabled={props.rows.length === 0}
            className="rounded border border-line px-1.5 py-0.5 text-[10px] text-ink-3 transition-colors hover:border-danger hover:text-danger disabled:cursor-not-allowed disabled:border-fill disabled:text-line-strong"
          >
            删除末行
          </button>
          <span className="text-[10px] text-ink-4">双击画布单元格可改内容</span>
        </div>
      </Section>

      <Section title="表格设置">
        <SwitchRow label="显示勾选列" checked={!!props.selectable} onChange={(value) => update(block.id, { selectable: value })} />
        <SwitchRow label="显示分页" checked={props.showPagination !== false} onChange={(value) => update(block.id, { showPagination: value })} />
        <Field label="每页条数">
          <CommitInput
            value={props.pageSize === undefined ? '' : String(props.pageSize)}
            type="number"
            className="w-full"
            onCommit={(value) => update(block.id, { pageSize: Math.max(1, toNumber(value) ?? 10) })}
          />
        </Field>
        <Field label="总条数">
          <CommitInput
            value={props.total === undefined ? '' : String(props.total)}
            type="number"
            className="w-full"
            onCommit={(value) => update(block.id, { total: toNumber(value) })}
          />
        </Field>
        <Field label="空态文案">
          <CommitInput value={props.emptyText ?? ''} className="w-full" onCommit={(value) => update(block.id, { emptyText: value })} />
        </Field>
      </Section>
    </>
  );
}

function FormSectionEditor({ block }: { block: BlockOf<'FormSection'> }) {
  const update = useEditorStore((state) => state.updateBlockProps);
  const props = block.props;

  const editFields = (updater: (fields: typeof props.fields) => typeof props.fields) => {
    const fresh = freshProps(block, 'FormSection');
    if (fresh) update(block.id, { fields: updater(fresh.fields) });
  };
  const updateField = (id: string, patch: Partial<(typeof props.fields)[number]>) =>
    editFields((fields) => fields.map((field) => (field.id === id ? { ...field, ...patch } : field)));
  const changeFieldType = (id: string, controlType: FieldType) => {
    const field = props.fields.find((entry) => entry.id === id);
    const needsOptions = controlType === 'select' || controlType === 'radioCards';
    updateField(id, {
      controlType,
      options: needsOptions ? field?.options ?? DEFAULT_OPTIONS : field?.options,
    });
  };

  return (
    <>
      <Section title="表单区">
        <Field label="标题">
          <CommitInput value={props.title ?? ''} className="w-full" onCommit={(value) => update(block.id, { title: value })} />
        </Field>
        <Field label="列数">
          <Segmented
            value={props.columns}
            options={[
              { value: 1, label: '1 列' },
              { value: 2, label: '2 列' },
              { value: 3, label: '3 列' },
            ]}
            onChange={(value) => update(block.id, { columns: value })}
          />
        </Field>
      </Section>

      <Section
        title={`字段（${props.fields.length}）`}
        extra={
          <AddButton
            label="加字段"
            onClick={() => editFields((fields) => [...fields, { id: createId('field'), label: '新字段', controlType: 'input', required: false }])}
          />
        }
      >
        {props.fields.map((field, index) => (
          <ListRow
            key={field.id}
            onMoveUp={index > 0 ? () => editFields((fields) => moveItem(fields, index, -1)) : undefined}
            onMoveDown={index < props.fields.length - 1 ? () => editFields((fields) => moveItem(fields, index, 1)) : undefined}
            onRemove={() => editFields((fields) => fields.filter((entry) => entry.id !== field.id))}
          >
            <div className="flex items-center gap-1">
              <CommitInput value={field.label} placeholder="字段标签" className="flex-1" onCommit={(value) => updateField(field.id, { label: value })} />
              <SelectBox
                value={field.controlType}
                options={FIELD_CONTROL_OPTIONS}
                onChange={(value) => changeFieldType(field.id, value as FieldType)}
              />
            </div>
            <div className="mt-1 flex items-center gap-1">
              <label className="flex shrink-0 items-center gap-1 text-[10px] text-ink-3">
                <input
                  type="checkbox"
                  checked={!!field.required}
                  onChange={(event) => updateField(field.id, { required: event.target.checked })}
                />
                必填
              </label>
              <select
                value={field.span ?? 1}
                onChange={(event) => updateField(field.id, { span: Number(event.target.value) as 1 | 2 | 3 })}
                className={SELECT}
                aria-label="字段占列"
              >
                <option value={1}>占 1 列</option>
                <option value={2}>占 2 列</option>
                <option value={3}>占 3 列</option>
              </select>
              <CommitInput
                value={field.placeholder ?? ''}
                placeholder="占位提示"
                className="min-w-0 flex-1"
                onCommit={(value) => updateField(field.id, { placeholder: value })}
              />
            </div>
            {(field.controlType === 'select' || field.controlType === 'radioCards') && (
              <div className="mt-1 border-t border-dashed border-fill pt-1">
                <div className="mb-1 text-[10px] text-ink-4">选项配置</div>
                <OptionsEditor options={field.options ?? []} onChange={(options) => updateField(field.id, { options })} />
              </div>
            )}
          </ListRow>
        ))}
        {props.fields.length === 0 && <EmptyHint>暂无表单字段</EmptyHint>}
      </Section>
    </>
  );
}

function GridContainerEditor({ block }: { block: BlockOf<'GridContainer'> }) {
  const update = useEditorStore((state) => state.updateBlockProps);
  const addBlock = useEditorStore((state) => state.addBlock);
  const removeBlock = useEditorStore((state) => state.removeBlock);
  const moveBlock = useEditorStore((state) => state.moveBlock);
  const selectBlock = useEditorStore((state) => state.selectBlock);
  const selectedId = useEditorStore((state) => state.selectedBlockId);
  const [childType, setChildType] = useState<BlockType>('DataTable');
  const props = block.props;
  const children = block.children ?? [];

  const freshChildren = () => latestBlock(block.id)?.children ?? [];

  const addChild = () => {
    addBlock(
      childType,
      { parentId: block.id, index: freshChildren().length },
      getDefaultBlockProps(childType) as unknown as Record<string, unknown>,
    );
  };
  const moveChild = (childId: string, delta: number) => {
    const list = freshChildren();
    const index = list.findIndex((child) => child.id === childId);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= list.length) return;
    moveBlock(childId, { parentId: block.id, index: target });
  };

  return (
    <>
      <Section title="多栏容器">
        <Field label="布局">
          <SelectBox
            value={props.layout}
            options={[
              { value: 'two-col', label: '两栏 1:1' },
              { value: 'three-col', label: '三栏 1:1:1' },
              { value: 'left-wide', label: '左宽右窄 2:1' },
              { value: 'right-wide', label: '左窄右宽 1:2' },
            ]}
            onChange={(value) => update(block.id, { layout: value as GridLayout })}
          />
        </Field>
        <Field label="间距">
          <CommitInput
            value={String(props.gap ?? 16)}
            type="number"
            className="w-20"
            onCommit={(value) => update(block.id, { gap: Math.max(0, toNumber(value) ?? 16) })}
          />
        </Field>
        <div className="text-[10px] leading-4 text-ink-4">布局调整会实时作用于容器内的子积木。</div>
      </Section>

      <Section
        title={`子积木（${children.length}）`}
        extra={<AddButton label="添加子积木" onClick={addChild} />}
      >
        <Field label="类型">
          <SelectBox
            value={childType}
            options={BLOCK_TYPES.map((type) => ({ value: type, label: BLOCK_SPECS[type].label }))}
            onChange={(value) => setChildType(value as BlockType)}
          />
        </Field>
        <div className="text-[10px] leading-4 text-ink-4">也可以把左侧积木直接拖到画布中的容器槽位。</div>
        {children.map((child, index) => (
          <ListRow
            key={child.id}
            onMoveUp={index > 0 ? () => moveChild(child.id, -1) : undefined}
            onMoveDown={index < children.length - 1 ? () => moveChild(child.id, 1) : undefined}
            onRemove={() => removeBlock(child.id)}
          >
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => selectBlock(child.id)}
                className={`min-w-0 flex-1 truncate text-left text-[11px] ${
                  selectedId === child.id ? 'font-medium text-brand' : 'text-ink hover:text-brand'
                }`}
                title={child.id}
              >
                {BLOCK_SPECS[child.type].label} · {child.id}
              </button>
              {child.hidden && <span className="shrink-0 text-[10px] text-ink-4">已隐藏</span>}
            </div>
          </ListRow>
        ))}
        {children.length === 0 && <EmptyHint>还没有子积木，先添加一个</EmptyHint>}
      </Section>
    </>
  );
}

function FreeHtmlBlockEditor({ block }: { block: BlockOf<'FreeHtmlBlock'> }) {
  const update = useEditorStore((state) => state.updateBlockProps);
  const props = block.props;
  return (
    <>
      <Section title="自由 HTML 块">
        <Segmented
          value={props.mode}
          options={[
            { value: 'inline', label: '内联代码' },
            { value: 'file', label: '本地文件' },
          ]}
          onChange={(value) => update(block.id, { mode: value })}
        />
        {props.mode === 'inline' ? (
          <Field label="HTML">
            <CommitTextarea
              value={props.html ?? ''}
              rows={10}
              monospace
              placeholder="<div>…</div>"
              onCommit={(value) => update(block.id, { html: value })}
            />
          </Field>
        ) : (
          <Field label="文件名">
            <CommitInput
              value={props.filename ?? ''}
              placeholder="custom-banner.html"
              className="w-full font-mono"
              onCommit={(value) => update(block.id, { filename: value })}
            />
          </Field>
        )}
        <Field label="高度">
          <CommitInput
            value={props.height === undefined ? '' : String(props.height)}
            type="number"
            className="w-20"
            onCommit={(value) => update(block.id, { height: toNumber(value) })}
          />
        </Field>
        <div className="text-[10px] leading-4 text-ink-4">
          内联 HTML 在隔离容器中渲染；文件模式读取工作区 html-blocks/ 下的同名文件，外部改动会触发热刷新。
        </div>
      </Section>
    </>
  );
}

function BlockPropsEditor({ block }: { block: BlockNode }) {
  const updateBlockMeta = useEditorStore((state) => state.updateBlockMeta);
  return (
    <>
      <GenericMetaSection block={block} />
      {block.type === 'PageHeader' && <PageHeaderEditor block={block} />}
      {block.type === 'KpiGroup' && <KpiGroupEditor block={block} />}
      {block.type === 'Chart' && <ChartEditor block={block} />}
      {block.type === 'ActionBar' && <ActionBarEditor block={block} />}
      {block.type === 'Notice' && <NoticeEditor block={block} />}
      {block.type === 'StatusTabs' && <StatusTabsEditor block={block} />}
      {block.type === 'FilterBar' && <FilterBarEditor block={block} />}
      {block.type === 'DataTable' && <DataTableEditor block={block} />}
      {block.type === 'FormSection' && <FormSectionEditor block={block} />}
      {block.type === 'GridContainer' && <GridContainerEditor block={block} />}
      {block.type === 'FreeHtmlBlock' && <FreeHtmlBlockEditor block={block} />}
      {isEnhancedBlockType(block.type) && (
        <EnhancedPropertyEditor
          block={block}
          onUpdateProps={(patch) => useEditorStore.getState().updateBlockProps(block.id, patch)}
        />
      )}
      <EnhancedLayoutEditor layout={block.layout} onChange={(layout) => updateBlockMeta(block.id, { layout })} />
    </>
  );
}

function PagePropsEditor() {
  const page = useEditorStore((state) => state.currentPage);
  const variantId = useEditorStore((state) => state.activeVariantId);
  const variantName = useEditorStore((state) => {
    if (!state.currentPage) return undefined;
    return activeVariantOf(state.currentPage, state.activeVariantId)?.name;
  });

  if (!page) {
    return <div className="px-3 py-4 text-[11px] text-ink-4">项目尚未加载，等待本地服务连接…</div>;
  }

  const blocks = activeVariantOf(page, variantId)?.blocks ?? EMPTY_BLOCKS;
  let hiddenCount = 0;
  let markedCount = 0;
  walkBlocks(blocks, (block) => {
    if (block.hidden) hiddenCount += 1;
    if (block.marked) markedCount += 1;
  });

  return (
    <>
      <Section title="页面级属性">
        <InfoRow label="页面标题" value={page.title} />
        <InfoRow label="面包屑" value={page.breadcrumb.length > 0 ? page.breadcrumb.join(' / ') : '未设置'} />
        <InfoRow label="页面 ID" value={page.id} mono />
        <InfoRow label="当前方案" value={variantName ?? '未选择方案'} />
      </Section>
      <Section title="页面概况">
        <InfoRow label="积木数量" value={`${blocks.length} 个`} />
        <InfoRow label="隐藏积木" value={`${hiddenCount} 个`} />
        <InfoRow label="改版标注" value={`${markedCount} 个`} />
      </Section>
      <div className="px-3 py-2.5 text-[10px] leading-4 text-ink-4">
        页面标题与面包屑来自页面 JSON 文件；点击画布中的积木可编辑其结构化属性，双击文字可直接改文案。
      </div>
    </>
  );
}

export function PropertyPanel({ className = '' }: { className?: string }) {
  const page = useEditorStore((state) => state.currentPage);
  const variantId = useEditorStore((state) => state.activeVariantId);
  const selectedId = useEditorStore((state) => state.selectedBlockId);
  const block =
    page && selectedId
      ? findBlock(activeVariantOf(page, variantId)?.blocks ?? EMPTY_BLOCKS, selectedId) ?? null
      : null;
  const label = block ? BLOCK_SPECS[block.type].label : null;

  return (
    <div className={`flex h-full min-h-0 flex-col ${className}`}>
      <header className="shrink-0 border-b border-line px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-ink">{block ? '积木属性' : '页面属性'}</span>
          {block && label && (
            <span className="shrink-0 rounded bg-brand-softer px-1.5 py-0.5 text-[10px] font-medium text-brand">{label}</span>
          )}
        </div>
        <div className="mt-0.5 truncate text-[10px] text-ink-4" title={block ? `${block.type} · ${block.id}` : page?.title}>
          {block ? `${block.type} · ${block.id}` : page?.title ?? '未打开页面'}
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {block ? <BlockPropsEditor block={block} /> : <PagePropsEditor />}
      </div>
    </div>
  );
}

export default PropertyPanel;
