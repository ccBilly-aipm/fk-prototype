import { PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from 'lucide-react';
import type { ReactNode } from 'react';

const EDGE_BUTTON =
  'absolute top-2 z-20 flex h-5 w-5 items-center justify-center rounded-full border border-line bg-white text-ink-3 shadow-sm transition-colors hover:border-brand hover:text-brand';
const RAIL_BUTTON =
  'mx-auto mt-2 flex h-7 w-7 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-fill hover:text-brand';

/**
 * 工作台左/右侧栏：边缘按钮收起为窄条、再次点击召回；收起后中间画布自动占满剩余空间。
 * 折叠状态由调用方持有（见 canvasViewStore），这里只负责结构。
 */
export function EditorSidebar({
  side,
  widthClass,
  label,
  collapsed,
  onToggle,
  children,
}: {
  side: 'left' | 'right';
  widthClass: string;
  label: string;
  collapsed: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const border = side === 'left' ? 'border-r' : 'border-l';
  const action = collapsed ? '展开' : '收起';
  const Icon =
    side === 'left' ? (collapsed ? PanelLeftOpen : PanelLeftClose) : collapsed ? PanelRightOpen : PanelRightClose;

  if (collapsed) {
    return (
      <aside
        data-testid={`editor-sidebar-${side}`}
        data-collapsed="true"
        aria-label={label}
        className={`relative z-10 flex w-9 shrink-0 flex-col ${border} border-line bg-white`}
      >
        <button
          type="button"
          title={`${action}${label}`}
          aria-label={`${action}${label}`}
          aria-expanded={false}
          onClick={onToggle}
          className={RAIL_BUTTON}
        >
          <Icon size={14} />
        </button>
      </aside>
    );
  }

  return (
    <aside
      data-testid={`editor-sidebar-${side}`}
      aria-label={label}
      className={`relative z-10 flex shrink-0 flex-col ${border} border-line bg-white ${widthClass}`}
    >
      <button
        type="button"
        title={`${action}${label}`}
        aria-label={`${action}${label}`}
        aria-expanded={true}
        onClick={onToggle}
        className={`${EDGE_BUTTON} ${side === 'left' ? '-right-3' : '-left-3'}`}
      >
        <Icon size={12} />
      </button>
      {children}
    </aside>
  );
}
