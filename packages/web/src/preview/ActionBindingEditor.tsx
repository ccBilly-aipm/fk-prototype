import { activeVariantOf, walkBlocks } from '@fk/shared';
import type { ActionBinding, InteractionAction, InteractionPayload } from '@fk/shared';
import { CommitInput } from '../canvas/InlineEditors';
import { ACTION_LABELS } from '../sitemap/siteTreeModel';
import { useEditorStore } from '../store/editorStore';

const choices = ['show-toast', 'navigate-page', 'open-modal', 'open-drawer', 'download-excel'] as const;
const inputClass = 'w-full rounded border border-line bg-white px-1.5 py-1 text-xs text-ink outline-none focus:border-brand';

export function ActionBindingEditor({
  label, value, onChange,
}: {
  label: string;
  value?: ActionBinding;
  onChange: (binding?: ActionBinding) => void;
}) {
  const page = useEditorStore((state) => state.currentPage);
  const variantId = useEditorStore((state) => state.activeVariantId);
  const pages = useEditorStore((state) => state.project?.pages);
  const action = value?.action;
  const payload = value?.payload;
  const setField = (key: keyof InteractionPayload, text: string) => {
    if (action) onChange({ action, payload: { ...payload, [key]: text.trim() || undefined } });
  };

  const targets: Array<{ id: string; title: string }> = [];
  if (action === 'navigate-page') targets.push(...pages ?? []);
  else if (page) {
    walkBlocks(activeVariantOf(page, variantId)?.blocks ?? [], (block) => {
      if (block.type === 'modal-drawer' && action === `open-${block.props.mode}`) {
        targets.push({ id: block.id, title: block.props.title || block.props.triggerLabel });
      } else if (block.type === 'excel-action' && action === 'download-excel') {
        targets.push({ id: block.id, title: block.props.buttonText });
      }
    });
  }

  const targetField = action === 'navigate-page' ? 'pageId'
    : action === 'open-modal' ? 'modalBlockId'
    : action === 'open-drawer' ? 'drawerBlockId'
    : action === 'download-excel' ? 'excelBlockId'
    : undefined;
  const targetId = targetField && payload?.[targetField];
  if (targetId && !targets.some(({ id }) => id === targetId)) targets.push({ id: targetId, title: targetId });

  return (
    <div className="mt-1.5 space-y-1.5 border-t border-fill pt-1.5">
      <label className="block space-y-1 text-[11px] text-ink-3">
        <span>点击动作</span>
        <select
          aria-label={`${label} · 点击动作`}
          value={action ?? ''}
          className={inputClass}
          onChange={(event) => {
            const selected = event.target.value as InteractionAction | '';
            onChange(selected ? { action: selected } : undefined);
          }}
        >
          <option value="">自动（站点规则或点击提示）</option>
          {choices.map((item) => <option key={item} value={item}>{ACTION_LABELS[item]}</option>)}
          {action && !choices.some((item) => item === action) && <option value={action}>{ACTION_LABELS[action]}</option>}
        </select>
      </label>
      {targetField && (
        <label className="block space-y-1 text-[11px] text-ink-3">
          <span>{action === 'navigate-page' ? '目标页面' : action === 'download-excel' ? '下载积木' : '目标弹层'}</span>
          <select className={inputClass} value={targetId ?? ''} onChange={(event) => setField(targetField, event.target.value)}>
            <option value="">{action === 'download-excel' ? '可填写文件路径' : '请选择'}</option>
            {targets.map((target) => <option key={target.id} value={target.id}>{target.title}</option>)}
          </select>
        </label>
      )}
      {action === 'show-toast' && (
        <CommitInput value={payload?.message ?? ''} placeholder="提示文案（留空用默认提示）"
          className="w-full" onCommit={(text) => setField('message', text)} />
      )}
      {action === 'download-excel' && (
        <>
          <CommitInput value={payload?.templateAssetPath ?? ''} placeholder="文件路径，如 assets/excel/list.csv"
            className="w-full" onCommit={(text) => setField('templateAssetPath', text)} />
          <CommitInput value={payload?.fileName ?? ''} placeholder="下载文件名（可选）"
            className="w-full" onCommit={(text) => setField('fileName', text)} />
        </>
      )}
    </div>
  );
}
