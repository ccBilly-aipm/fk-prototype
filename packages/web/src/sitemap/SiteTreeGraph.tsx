import { INTERACTION_ACTIONS } from '@fk/shared';
import type { SiteTreeSchema } from '@fk/shared';
import { ChevronDown, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useId, useMemo, useRef, useState } from 'react';
import type {
  PointerEvent as ReactPointerEvent,
  WheelEvent as ReactWheelEvent,
} from 'react';
import {
  ACTION_COLORS,
  SITE_KIND_LABELS,
  SITE_KIND_STYLES,
  resolveSiteNodeJump,
  ruleBadgeLabel,
} from './siteTreeModel';
import {
  buildInteractionLayouts,
  buildSiteTreeLayout,
  collectCollapsibleIds,
} from './siteTreeLayout';

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 1.8;
const ZOOM_STEP = 1.15;

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(value.toFixed(3))));
}

const iconButtonClass =
  'flex h-6 w-6 items-center justify-center rounded text-ink-3 hover:bg-fill hover:text-ink';
const textButtonClass =
  'flex h-6 items-center rounded px-1.5 text-[11px] text-ink-3 hover:bg-fill hover:text-ink';

export interface SiteTreeGraphProps {
  siteTree: SiteTreeSchema;
  selectedNodeId?: string | null;
  selectedRuleId?: string | null;
  onSelectNode?: (nodeId: string | null) => void;
  onSelectRule?: (ruleId: string | null) => void;
  onJumpToPage?: (pageId: string, blockId?: string) => void;
  className?: string;
}

const CLICK_SLOP = 4;

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  // 按下时的目标元素：指针捕获后 pointerup 的 target 会变成视口，需要靠它判断点的是谁
  target: Element;
  moved: boolean;
}

export function SiteTreeGraph({
  siteTree,
  selectedNodeId = null,
  selectedRuleId = null,
  onSelectNode,
  onSelectRule,
  onJumpToPage,
  className,
}: SiteTreeGraphProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 40, y: 48 });
  const [dragging, setDragging] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const rawUid = useId();
  const markerPrefix = `stg${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const layout = useMemo(
    () => buildSiteTreeLayout(siteTree.nodes, collapsed),
    [siteTree.nodes, collapsed],
  );
  const interactions = useMemo(
    () => buildInteractionLayouts(siteTree.interactions, layout.byId),
    [siteTree.interactions, layout],
  );

  const markerId = (action: (typeof INTERACTION_ACTIONS)[number]) => `${markerPrefix}-arrow-${action}`;

  const zoomAt = useCallback(
    (factor: number, anchor?: { x: number; y: number }) => {
      const next = clampZoom(zoom * factor);
      if (next === zoom) return;
      const viewport = viewportRef.current;
      const ax = anchor?.x ?? (viewport ? viewport.clientWidth / 2 : 0);
      const ay = anchor?.y ?? (viewport ? viewport.clientHeight / 2 : 0);
      const ratio = next / zoom;
      setZoom(next);
      setPan((current) => ({
        x: ax - (ax - current.x) * ratio,
        y: ay - (ay - current.y) * ratio,
      }));
    },
    [zoom],
  );

  const resetView = useCallback(() => {
    setZoom(1);
    const height = viewportRef.current?.clientHeight ?? 0;
    setPan({ x: 40, y: Math.max(24, (height - layout.height) / 2) });
  }, [layout.height]);

  const toggleNode = (nodeId: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  };

  const expandAll = () => setCollapsed(new Set());
  const collapseAll = () => setCollapsed(new Set(collectCollapsibleIds(siteTree.nodes)));

  const onWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    zoomAt(event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP, {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    });
  };

  const beginPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest('[data-graph-toolbar]')) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: pan.x,
      originY: pan.y,
      target,
      moved: false,
    };
    setDragging(true);
    const element = event.currentTarget as HTMLDivElement & {
      setPointerCapture?: (pointerId: number) => void;
    };
    try {
      element.setPointerCapture?.(event.pointerId);
    } catch {
      // jsdom 等环境没有指针捕获，拖拽依然靠 pointermove 生效
    }
  };

  const movePan = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (Math.abs(event.clientX - drag.startX) > CLICK_SLOP || Math.abs(event.clientY - drag.startY) > CLICK_SLOP) {
      drag.moved = true;
    }
    setPan({
      x: drag.originX + event.clientX - drag.startX,
      y: drag.originY + event.clientY - drag.startY,
    });
  };

  // 拖动过程中不产生选中；只有原地按下再松开才算点击
  const endPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    if (drag.moved) return;
    const target = drag.target as HTMLElement;
    const toggle = target.closest('[data-graph-toggle]');
    if (toggle) {
      toggleNode((toggle as HTMLElement).dataset.graphToggle!);
      return;
    }
    const badge = target.closest('[data-graph-badge]');
    if (badge) {
      onSelectRule?.((badge as HTMLElement).dataset.ruleId!);
      return;
    }
    const node = target.closest('[data-graph-node]');
    if (node) {
      onSelectNode?.((node as HTMLElement).dataset.nodeId!);
      return;
    }
    onSelectNode?.(null);
  };

  return (
    <div
      ref={viewportRef}
      className={`relative h-full w-full select-none overflow-hidden bg-fill-faint ${className ?? ''}`}
      data-testid="site-tree-graph"
      data-zoom={zoom.toFixed(2)}
      style={{
        backgroundImage: 'radial-gradient(circle, #dee0e3 1px, transparent 1px)',
        backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
        backgroundPosition: `${pan.x}px ${pan.y}px`,
        cursor: dragging ? 'grabbing' : 'grab',
        touchAction: 'none',
      }}
      onWheel={onWheel}
      onPointerDown={beginPan}
      onPointerMove={movePan}
      onPointerUp={endPan}
      onPointerCancel={endPan}
      // 指针捕获后 click 会落到视口自己身上，统一由 endPan 判定点击，这里只拦截避免冒泡
      onClick={(event) => event.stopPropagation()}
    >
      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          width: layout.width,
          height: layout.height,
        }}
      >
        <svg
          width={layout.width}
          height={layout.height}
          className="pointer-events-none absolute left-0 top-0 overflow-visible"
          aria-hidden="true"
        >
          <defs>
            {INTERACTION_ACTIONS.map((action) => (
              <marker
                key={action}
                id={markerId(action)}
                markerWidth={7}
                markerHeight={7}
                refX={6}
                refY={3}
                orient="auto"
                markerUnits="strokeWidth"
              >
                <path d="M0,0 L6,3 L0,6 z" fill={ACTION_COLORS[action]} />
              </marker>
            ))}
          </defs>
          <g>
            {layout.links.map((link) => (
              <path
                key={`${link.parentId}->${link.childId}`}
                data-tree-link={link.childId}
                d={link.path}
                fill="none"
                stroke="#c9cdd4"
                strokeWidth={1.5}
              />
            ))}
          </g>
          <g>
            {interactions.map(({ rule, path }) => (
              <path
                key={rule.id}
                data-interaction-rule={rule.id}
                d={path}
                fill="none"
                stroke={ACTION_COLORS[rule.action]}
                strokeWidth={1.6}
                strokeDasharray="6 4"
                markerEnd={`url(#${markerId(rule.action)})`}
              />
            ))}
          </g>
        </svg>

        {layout.nodes.map((entry) => {
          const { node } = entry;
          const meta = SITE_KIND_STYLES[node.kind];
          const selected = selectedNodeId === node.id;
          const hasChildren = Boolean(node.children?.length);
          const isCollapsed = collapsed.has(node.id);
          return (
            <div
              key={node.id}
              data-graph-node=""
              data-node-id={node.id}
              data-node-kind={node.kind}
              role="button"
              tabIndex={0}
              title={`${SITE_KIND_LABELS[node.kind]}：${node.label}${node.refId ? `（${node.refId}）` : ''}`}
              className={`absolute z-0 flex cursor-pointer flex-col justify-center overflow-visible rounded-lg border bg-white py-1 pl-3 pr-2 shadow-sm transition-shadow hover:shadow-md ${
                selected ? 'border-brand ring-2 ring-brand/25' : 'border-line'
              }`}
              style={{ left: entry.x, top: entry.y, width: entry.width, height: entry.height }}
              onDoubleClick={(event) => {
                event.stopPropagation();
                const target = resolveSiteNodeJump(siteTree.nodes, node.id);
                if (target?.blockId) onJumpToPage?.(target.pageId, target.blockId);
                else if (target) onJumpToPage?.(target.pageId);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelectNode?.(node.id);
                }
              }}
            >
              <span className={`absolute left-0 top-0 h-full w-1 rounded-l-lg ${meta.accent}`} />
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className={`shrink-0 rounded px-1 text-[10px] font-medium leading-4 ${meta.chip}`}
                >
                  {SITE_KIND_LABELS[node.kind]}
                </span>
                <span className="truncate text-[13px] font-medium leading-5 text-ink">{node.label}</span>
              </div>
              {node.refId ? (
                <div className="truncate text-[10px] leading-4 text-ink-4">{node.refId}</div>
              ) : null}
              {hasChildren ? (
                <button
                  type="button"
                  data-graph-toggle={node.id}
                  title={isCollapsed ? '展开子节点' : '折叠子节点'}
                  onClick={(event) => { if (event.detail === 0) toggleNode(node.id); }}
                  onKeyDown={(event) => event.stopPropagation()}
                  className="absolute -left-2.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-white text-ink-3 shadow-sm hover:border-brand hover:text-brand"
                >
                  <ChevronDown size={12} className={isCollapsed ? '-rotate-90' : ''} />
                </button>
              ) : null}
            </div>
          );
        })}

        {interactions.map(({ rule, badgeX, badgeY }) => {
          const color = ACTION_COLORS[rule.action];
          const selected = selectedRuleId === rule.id;
          return (
            <button
              key={rule.id}
              type="button"
              data-graph-badge=""
              data-rule-id={rule.id}
              onClick={(event) => { if (event.detail === 0) onSelectRule?.(rule.id); }}
              title={rule.payload?.note ? `${ruleBadgeLabel(rule)} · ${rule.payload.note}` : ruleBadgeLabel(rule)}
              className={`absolute z-10 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border bg-white px-1.5 text-[10px] font-medium leading-4 shadow-sm ${
                selected ? 'ring-2 ring-brand/30' : ''
              }`}
              style={{ left: badgeX, top: badgeY, color, borderColor: color }}
            >
              {ruleBadgeLabel(rule)}
            </button>
          );
        })}
      </div>

      <div
        data-graph-toolbar=""
        className="absolute right-3 top-3 z-20 flex items-center gap-1 rounded-lg border border-line bg-white p-1 shadow-sm"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" title="缩小" className={iconButtonClass} onClick={() => zoomAt(1 / ZOOM_STEP)}>
          <ZoomOut size={14} />
        </button>
        <span className="w-9 text-center text-[11px] tabular-nums text-ink-3">{Math.round(zoom * 100)}%</span>
        <button type="button" title="放大" className={iconButtonClass} onClick={() => zoomAt(ZOOM_STEP)}>
          <ZoomIn size={14} />
        </button>
        <span className="mx-0.5 h-4 w-px bg-line" />
        <button type="button" title="重置视图" className={iconButtonClass} onClick={resetView}>
          <RotateCcw size={13} />
        </button>
        <span className="mx-0.5 h-4 w-px bg-line" />
        <button type="button" title="全部展开" className={textButtonClass} onClick={expandAll}>
          展开
        </button>
        <button type="button" title="全部收起" className={textButtonClass} onClick={collapseAll}>
          收起
        </button>
      </div>

      <div className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-md bg-white/85 px-2 py-1 text-[11px] text-ink-4 shadow-sm">
        拖拽平移 · 滚轮缩放 · 双击节点跳回画布
      </div>

      {siteTree.nodes.length === 0 ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="rounded-xl border border-dashed border-line bg-white/80 px-6 py-8 text-center text-[12px] text-ink-4">
            还没有页面组织节点
            <br />
            在右侧面板新增应用根节点后开始搭树
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default SiteTreeGraph;
