import { useEffect, useRef, useState } from 'react';
import { Plus, Trash } from 'lucide-react';
import { createId } from '@fk/shared';
import type { ActionBinding, AppShellHeaderAction } from '@fk/shared';
import { ActionBindingEditor } from '../preview/ActionBindingEditor';
import { bindingFromRule, resolveInteractionRule } from '../preview/previewActions';
import { useSiteTreeStore } from '../store/siteTreeStore';
import {
  MIN_CONTENT_SLOT_HEIGHT,
  MIN_CONTENT_SLOT_WIDTH,
  flattenNavItems,
  useShellStore,
} from '../store/shellStore';
import type { ShellSaveStatus } from '../store/shellStore';

export interface ShellPageOption {
  id: string;
  title: string;
}

const SAVE_STATUS_LABEL: Record<ShellSaveStatus, string> = {
  idle: '',
  saving: '保存中…',
  saved: '已保存',
  error: '保存失败',
};

function CommitInput({
  value,
  onCommit,
  testId,
  placeholder,
  type = 'text',
  min,
  className = '',
}: {
  value: string;
  onCommit: (value: string) => void;
  testId?: string;
  placeholder?: string;
  type?: 'text' | 'number';
  min?: number;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setDraft(value);
  }, [value]);

  const commit = () => {
    focused.current = false;
    const next =
      type === 'number' ? String(Math.max(min ?? 0, Math.round(Number(draft) || 0))) : draft.trim();
    if (next && next !== value) onCommit(next);
    else setDraft(value);
  };

  return (
    <input
      type={type}
      min={min}
      value={draft}
      data-testid={testId}
      placeholder={placeholder}
      className={`h-7 w-full min-w-0 rounded border border-line bg-white px-2 text-[12px] text-ink outline-none transition-colors placeholder:text-placeholder focus:border-brand focus:ring-2 focus:ring-brand/10 ${className}`}
      onChange={(event) => {
        focused.current = true;
        setDraft(event.target.value);
      }}
      onFocus={() => {
        focused.current = true;
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          setDraft(value);
          event.currentTarget.blur();
        }
      }}
    />
  );
}

function pageOptionsFor(current: string, pages: ShellPageOption[]): ShellPageOption[] {
  if (!current || pages.some((page) => page.id === current)) return pages;
  return [...pages, { id: current, title: current }];
}

export interface ShellConfigPanelProps {
  pages?: ShellPageOption[];
  className?: string;
}

export function ShellConfigPanel({ pages = [], className }: ShellConfigPanelProps) {
  const tree = useSiteTreeStore((state) => state.siteTree);
  const shell = useShellStore((s) => s.appShell);
  const activePageId = useShellStore((s) => s.activePageId);
  const saveStatus = useShellStore((s) => s.saveStatus);
  const updatePageOverride = useShellStore((s) => s.updatePageOverride);
  const overrideTitle = shell.pageOverrides[activePageId]?.headerTitle ?? '';
  const activePageTitle = pages.find((page) => page.id === activePageId)?.title ?? activePageId;
  const setHeaderVisible = useShellStore((s) => s.setHeaderVisible);
  const setHeaderTitle = useShellStore((s) => s.setHeaderTitle);
  const setContentSlotMode = useShellStore((s) => s.setContentSlotMode);
  const addNavItem = useShellStore((s) => s.addNavItem);
  const updateNavItem = useShellStore((s) => s.updateNavItem);
  const removeNavItem = useShellStore((s) => s.removeNavItem);

  const navRows = flattenNavItems(shell.sidebar.items);
  const slotCustom = shell.contentSlot.mode === 'custom';

  const bindHeader = (button: AppShellHeaderAction, binding?: ActionBinding) => {
    const store = useSiteTreeStore.getState();
    const rule = resolveInteractionRule(store.siteTree, '', { control: button });
    if (rule) {
      if (binding) store.updateInteractionRule(rule.id, { ...binding, targetNodeId: undefined, payload: binding.payload });
      else store.removeInteractionRule(rule.id);
    } else if (binding) {
      const existing = store.siteTree.nodes.find((node) => node.kind === 'app');
      const node = store.addNode({
        kind: 'block', label: button.label, refId: button.actionId || button.id, parentId: existing?.id,
      });
      if (node) store.addInteractionRule({ sourceNodeId: node.id, trigger: 'click', ...binding });
    }
  };

  const addItem = () => {
    addNavItem({ id: createId('nav'), label: '新菜单', pageId: pages[0]?.id ?? '' });
  };

  return (
    <aside
      data-testid="shell-config-panel"
      className={`flex w-72 shrink-0 flex-col gap-4 overflow-y-auto border-l border-line bg-white p-3 text-[13px] ${className ?? ''}`}
    >
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-semibold text-ink-4">固定顶栏</h2>
          <span
            data-testid="shell-save-status"
            className={`text-[11px] ${
              saveStatus === 'error' ? 'text-danger' : saveStatus === 'saved' ? 'text-success' : 'text-ink-4'
            }`}
          >
            {SAVE_STATUS_LABEL[saveStatus]}
          </span>
        </div>
        <label className="flex items-center justify-between gap-2 text-[12px] text-ink-2">
          显示顶栏
          <input
            type="checkbox"
            data-testid="shell-header-visible"
            checked={shell.header.visible}
            className="h-3.5 w-3.5 cursor-pointer rounded border-line-strong accent-brand"
            onChange={(event) => setHeaderVisible(event.target.checked)}
          />
        </label>
        <div>
          <div className="mb-1 text-[11px] text-ink-4">全局标题</div>
          <CommitInput
            testId="shell-header-title-input"
            value={shell.header.title}
            onCommit={setHeaderTitle}
            placeholder="输入全局标题"
          />
        </div>
        <p className="text-[11px] leading-5 text-ink-4">页面在「页面微调」里改过标题后，切页时顶栏会自动跟随。</p>
        {shell.header.actions.map((button) => {
          const rule = resolveInteractionRule(tree, '', { control: button });
          return (
            <div className="rounded border border-fill p-2" key={button.id}>
              <div className="text-xs font-medium">{button.label}</div>
              <ActionBindingEditor label={button.label} value={rule && bindingFromRule(tree, rule)}
                onChange={(binding) => bindHeader(button, binding)} />
            </div>
          );
        })}
      </section>

      <section className="flex flex-col gap-2" data-testid="shell-page-override-section">
        <h2 className="text-[11px] font-semibold text-ink-4">当前页微调</h2>
        {activePageId ? (
          <>
            <div className="flex items-center gap-1 text-[11px] text-ink-3">
              <span className="shrink-0">当前页</span>
              <span data-testid="shell-page-override-name" className="min-w-0 truncate font-medium text-ink" title={activePageId}>
                {activePageTitle}
              </span>
            </div>
            <label className="flex flex-col gap-1 text-[11px] text-ink-4">
              当前页顶栏标题覆盖
              <input
                type="text"
                data-testid="shell-page-override-title"
                placeholder="留空则沿用全局标题"
                value={overrideTitle}
                onChange={(event) =>
                  updatePageOverride(activePageId, { headerTitle: event.target.value.trim() || undefined })
                }
                onKeyDown={(event) => {
                  if (event.key === 'Escape') updatePageOverride(activePageId, { headerTitle: undefined });
                }}
                className="h-7 w-full min-w-0 rounded border border-line bg-white px-2 text-[12px] text-ink outline-none transition-colors placeholder:text-placeholder focus:border-brand focus:ring-2 focus:ring-brand/10"
              />
            </label>
          </>
        ) : (
          <p className="text-[11px] leading-5 text-ink-4">尚未打开页面，打开页面后可单独覆盖顶栏标题。</p>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-semibold text-ink-4">侧边栏菜单</h2>
          <button
            type="button"
            data-testid="shell-nav-add"
            className="flex h-6 items-center gap-1 rounded border border-line bg-white px-1.5 text-[11px] text-ink-2 transition-colors hover:border-brand hover:text-brand"
            onClick={addItem}
          >
            <Plus size={12} /> 新增
          </button>
        </div>
        {navRows.length === 0 && (
          <div className="rounded border border-dashed border-line px-2 py-2 text-[11px] text-ink-4">
            还没有菜单项，点右上角新增。
          </div>
        )}
        {navRows.map(({ item, depth }) => (
          <div
            key={item.id}
            data-nav-row={item.id}
            className="flex flex-col gap-1.5 rounded-md border border-fill bg-fill-faint p-2"
            style={{ marginLeft: depth * 12 }}
          >
            <div className="flex items-center gap-1">
              <CommitInput
                testId={`shell-nav-label-${item.id}`}
                value={item.label}
                onCommit={(label) => updateNavItem(item.id, { label })}
                placeholder="菜单名称"
              />
              <button
                type="button"
                data-testid={`shell-nav-remove-${item.id}`}
                title="删除菜单项"
                aria-label="删除菜单项"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-ink-4 transition-colors hover:bg-danger-soft hover:text-danger"
                onClick={() => removeNavItem(item.id)}
              >
                <Trash size={13} />
              </button>
            </div>
            <select
              data-testid={`shell-nav-page-${item.id}`}
              title="绑定页面"
              value={item.pageId}
              className="h-7 w-full cursor-pointer rounded border border-line bg-white px-1.5 text-[12px] text-ink-2 outline-none focus:border-brand"
              onChange={(event) => updateNavItem(item.id, { pageId: event.target.value })}
            >
              {pageOptionsFor(item.pageId, pages).map((option) => (
                <option key={option.id} value={option.id}>
                  {option.title}
                </option>
              ))}
            </select>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-[11px] font-semibold text-ink-4">子页面容器</h2>
        <div className="flex items-center rounded-md border border-line bg-fill-disabled p-0.5">
          <button
            type="button"
            data-testid="shell-slot-mode-fill"
            className={`h-7 flex-1 rounded text-[12px] transition-colors ${
              slotCustom ? 'text-ink-3 hover:text-ink' : 'bg-white text-ink shadow-sm'
            }`}
            onClick={() => setContentSlotMode('fill')}
          >
            撑满剩余
          </button>
          <button
            type="button"
            data-testid="shell-slot-mode-custom"
            className={`h-7 flex-1 rounded text-[12px] transition-colors ${
              slotCustom ? 'bg-white text-ink shadow-sm' : 'text-ink-3 hover:text-ink'
            }`}
            onClick={() => setContentSlotMode('custom')}
          >
            自定义尺寸
          </button>
        </div>
        {slotCustom && (
          <div className="flex items-center gap-2">
            <label className="flex min-w-0 flex-1 items-center gap-1 text-[11px] text-ink-4">
              宽
              <CommitInput
                type="number"
                min={MIN_CONTENT_SLOT_WIDTH}
                testId="shell-slot-width"
                value={String(shell.contentSlot.width ?? MIN_CONTENT_SLOT_WIDTH)}
                onCommit={(value) => setContentSlotMode('custom', { width: Number(value) })}
                className="text-right"
              />
            </label>
            <label className="flex min-w-0 flex-1 items-center gap-1 text-[11px] text-ink-4">
              高
              <CommitInput
                type="number"
                min={MIN_CONTENT_SLOT_HEIGHT}
                testId="shell-slot-height"
                value={String(shell.contentSlot.height ?? MIN_CONTENT_SLOT_HEIGHT)}
                onCommit={(value) => setContentSlotMode('custom', { height: Number(value) })}
                className="text-right"
              />
            </label>
          </div>
        )}
        <p className="text-[11px] leading-5 text-ink-4">
          「撑满剩余」自动占满顶栏下方与侧边栏右侧；自定义尺寸可在画布里拖右下角调整。
        </p>
      </section>
    </aside>
  );
}

export default ShellConfigPanel;
