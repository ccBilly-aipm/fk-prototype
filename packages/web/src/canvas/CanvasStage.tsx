import { useDndContext, useDroppable } from '@dnd-kit/core';
import type { DraggableAttributes, DraggableSyntheticListeners } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { activeVariantOf } from '@fk/shared';
import type { BlockNode } from '@fk/shared';
import { ArrowDown, ArrowUp, Boxes, Copy, Eye, EyeOff, GripVertical, Tag, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useCanvasViewStore } from '../store/canvasViewStore';
import { useEditorStore } from '../store/editorStore';
import { useTemplateStore } from '../store/templateStore';
import { useUiStore } from '../store/uiStore';
import { BLOCK_SPECS } from './blockBridge';
import { BlockContent } from './BlockContent';
import { withoutHiddenBlocks } from './blockUtils';
import { anchoredScroll, fitZoom, stepZoom, wheelZoom } from './canvasZoom';
import { ZoomControls } from './ZoomControls';

/** 输入态 / 弹窗内：空格保持原生行为，不进入平移 */
const TEXT_ENTRY_SELECTOR = 'input, textarea, select, [contenteditable="true"], [role="textbox"], [role="dialog"], [data-enhanced-overlay]';

/** 缩放请求的锚点：缩放前后，视口内 (x, y) 处的画布内容保持不动 */
interface ZoomAnchor {
  scrollLeft: number;
  scrollTop: number;
  x: number;
  y: number;
  fromZoom: number;
}

export const CANVAS_END_DROP_ID = 'canvas-end-dropzone';

const EMPTY_BLOCKS: BlockNode[] = [];

const TOOLBAR_BTN =
  'flex h-5 w-5 items-center justify-center rounded text-ink-3 transition-colors hover:bg-fill hover:text-ink disabled:cursor-not-allowed disabled:text-line-strong disabled:hover:bg-transparent';

function BlockToolbar({
  block,
  index,
  total,
  label,
  activatorRef,
  activatorProps,
  dragListeners,
}: {
  block: BlockNode;
  index: number;
  total: number;
  label: string;
  activatorRef: (element: HTMLElement | null) => void;
  activatorProps: DraggableAttributes;
  dragListeners: DraggableSyntheticListeners;
}) {
  const moveBlock = useEditorStore((state) => state.moveBlock);
  const duplicateBlock = useEditorStore((state) => state.duplicateBlock);
  const removeBlock = useEditorStore((state) => state.removeBlock);
  const updateBlockMeta = useEditorStore((state) => state.updateBlockMeta);

  return (
    <div
      className="absolute -top-3.5 left-2 z-30 flex items-center gap-0.5 rounded-md border border-line bg-white px-1 py-0.5 shadow-md"
      onClick={(event) => event.stopPropagation()}
    >
      <span className="max-w-24 truncate px-1 text-[10px] font-medium text-ink-4">{label}</span>
      <button
        ref={activatorRef}
        type="button"
        title="拖拽排序"
        aria-label="拖拽排序"
        className={`${TOOLBAR_BTN} cursor-grab active:cursor-grabbing`}
        {...activatorProps}
        {...dragListeners}
      >
        <GripVertical size={12} />
      </button>
      <button
        type="button"
        title="上移"
        aria-label="上移"
        disabled={index <= 0}
        onClick={() => moveBlock(block.id, { index: index - 1 })}
        className={TOOLBAR_BTN}
      >
        <ArrowUp size={12} />
      </button>
      <button
        type="button"
        title="下移"
        aria-label="下移"
        disabled={index >= total - 1}
        onClick={() => moveBlock(block.id, { index: index + 1 })}
        className={TOOLBAR_BTN}
      >
        <ArrowDown size={12} />
      </button>
      <button type="button" title="复制" aria-label="复制" onClick={() => duplicateBlock(block.id)} className={TOOLBAR_BTN}>
        <Copy size={12} />
      </button>
      <button
        type="button"
        title={block.hidden ? '显示积木' : '隐藏积木'}
        aria-label={block.hidden ? '显示积木' : '隐藏积木'}
        onClick={() => updateBlockMeta(block.id, { hidden: !block.hidden })}
        className={TOOLBAR_BTN}
      >
        {block.hidden ? <EyeOff size={12} /> : <Eye size={12} />}
      </button>
      <button
        type="button"
        title={block.marked ? '取消改版标注' : '标记改版红框'}
        aria-label={block.marked ? '取消改版标注' : '标记改版红框'}
        onClick={() => updateBlockMeta(block.id, { marked: !block.marked })}
        className={`${TOOLBAR_BTN} ${block.marked ? 'bg-danger-soft text-mark' : ''}`}
      >
        <Tag size={12} />
      </button>
      <span className="mx-0.5 h-3 w-px bg-fill" />
      <button
        type="button"
        title="删除积木"
        aria-label="删除积木"
        onClick={() => removeBlock(block.id)}
        className={`${TOOLBAR_BTN} hover:bg-danger-soft hover:text-danger`}
      >
        <Trash2 size={12} />
      </button>
    </div>
  );
}

function SortableBlock({
  block,
  index,
  total,
  previewMode,
  showMarks,
  zoom,
}: {
  block: BlockNode;
  index: number;
  total: number;
  previewMode: boolean;
  showMarks: boolean;
  zoom: number;
}) {
  const selected = useEditorStore((state) => state.selectedBlockId === block.id) && !previewMode;
  const selectBlock = useEditorStore((state) => state.selectBlock);
  const selectMode = useTemplateStore((state) => state.selectMode);
  const isSelectedForTemplate = useTemplateStore((state) => state.selectedBlockIds.includes(block.id));
  const toggleBlockSelected = useTemplateStore((state) => state.toggleBlockSelected);
  const label = BLOCK_SPECS[block.type].label;
  const multiSelecting = selectMode && !previewMode;

  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: block.id,
    data: { source: 'canvas', blockType: block.type },
    disabled: previewMode || selectMode,
  });

  // dnd-kit 按屏幕像素计算位移，而位移作用在缩放层内部会被再乘一次 zoom，
  // 换算回布局像素后，拖拽中的积木与让位积木才能和指针、命中位置保持一致。
  const scaledTransform =
    transform && zoom !== 1 ? { ...transform, x: transform.x / zoom, y: transform.y / zoom } : transform;

  const style: CSSProperties = {
    transform: scaledTransform
      ? `translate3d(${scaledTransform.x}px, ${scaledTransform.y}px, 0) scaleX(${scaledTransform.scaleX}) scaleY(${scaledTransform.scaleY})`
      : undefined,
    transition,
    opacity: isDragging ? 0.35 : undefined,
    zIndex: isDragging ? 40 : undefined,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-block-id={block.id}
      data-block-selected={multiSelecting ? isSelectedForTemplate : undefined}
      className={`group relative rounded-md ${
        multiSelecting && isSelectedForTemplate
          ? 'outline outline-2 outline-offset-2 outline-brand bg-brand-softer/20'
          : selected
            ? 'z-20'
            : ''
      }`}
      onClick={(event) => {
        event.stopPropagation();
        if (multiSelecting) {
          toggleBlockSelected(block.id);
          return;
        }
        if (!previewMode) selectBlock(block.id);
      }}
    >
      {multiSelecting && (
        <input
          type="checkbox"
          readOnly
          data-testid="block-select-checkbox"
          data-block-selected={isSelectedForTemplate}
          aria-label={`选择积木 ${label}`}
          checked={isSelectedForTemplate}
          onClick={(event) => event.stopPropagation()}
          onChange={() => toggleBlockSelected(block.id)}
          className="absolute left-1.5 top-1.5 z-30 h-4 w-4 cursor-pointer accent-brand"
        />
      )}
      <div
        className={`rounded-md transition-[outline-color] ${
          multiSelecting
            ? 'outline outline-1 outline-offset-0 outline-transparent group-hover:outline-line-strong'
            : selected
              ? 'outline outline-2 outline-offset-2 outline-brand'
              : 'outline outline-1 outline-offset-0 outline-transparent group-hover:outline-line-strong'
        }`}
      >
        <div className={block.hidden && !previewMode ? 'pointer-events-none opacity-40' : ''}>
          <BlockContent block={block} isSelected={selected && !multiSelecting} previewMode={previewMode} />
        </div>
      </div>

      {selected && !multiSelecting && (
        <BlockToolbar
          block={block}
          index={index}
          total={total}
          label={label}
          activatorRef={setActivatorNodeRef}
          activatorProps={attributes}
          dragListeners={listeners}
        />
      )}

      {block.hidden && !previewMode && (
        <span className="pointer-events-none absolute bottom-1 left-1 z-20 rounded bg-ink/75 px-1 py-0.5 text-[10px] text-white">
          已隐藏
        </span>
      )}

      {block.marked && showMarks && !previewMode && (
        <div className="pointer-events-none absolute -inset-0.5 z-10 rounded-md border-2 border-dashed border-mark">
          <span className="absolute -top-2 right-2 rounded-sm bg-mark px-1.5 text-[10px] font-medium leading-4 text-white">
            改版
          </span>
        </div>
      )}
    </div>
  );
}

function EmptyCanvas() {
  return (
    <div className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line bg-fill-faint px-6 py-10 text-center">
      <Boxes size={22} className="text-line-strong" />
      <span className="text-xs font-medium text-ink-3">页面还是空的</span>
      <span className="text-[11px] text-ink-4">从左侧积木库点击追加，或拖拽积木到这里</span>
    </div>
  );
}

function useCanvasEditShortcuts() {
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const inEditable = !!target?.closest('input, textarea, select, [contenteditable="true"]');
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      const store = useEditorStore.getState();
      if (mod && key === 'z') {
        if (inEditable) return;
        event.preventDefault();
        if (event.shiftKey) store.redo();
        else store.undo();
        return;
      }
      if (mod && key === 'y') {
        if (inEditable) return;
        event.preventDefault();
        store.redo();
        return;
      }
      if (!mod && !inEditable && (event.key === 'Delete' || event.key === 'Backspace')) {
        if (store.selectedBlockId && !useUiStore.getState().previewMode) {
          event.preventDefault();
          store.removeBlock(store.selectedBlockId);
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);
}

/**
 * 按住空格 + 左键拖拽（或直接中键拖拽）平移画布：只改滚动容器的 scrollLeft / scrollTop，
 * 不进入 editorStore，因此不产生撤销记录、不写页面 JSON，也不触发选中、dnd 拖拽与文案编辑。
 */
function attachCanvasPan(scroller: HTMLElement): () => void {
  let pan: {
    pointerId: number;
    clientX: number;
    clientY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null = null;

  function onPointerMove(event: PointerEvent) {
    if (!pan || event.pointerId !== pan.pointerId) return;
    scroller.scrollLeft = pan.scrollLeft - (event.clientX - pan.clientX);
    scroller.scrollTop = pan.scrollTop - (event.clientY - pan.clientY);
  }

  // 平移结束后的同一次 click / dblclick 不属于编辑操作，吞掉以免触发选中或进入文案编辑
  function swallow(event: Event) {
    event.preventDefault();
    event.stopPropagation();
  }

  function endPan() {
    if (!pan) return;
    pan = null;
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerEnd);
    window.removeEventListener('pointercancel', onPointerEnd);
    useCanvasViewStore.getState().setPanning(false);
    scroller.addEventListener('click', swallow, true);
    scroller.addEventListener('dblclick', swallow, true);
    window.setTimeout(() => {
      scroller.removeEventListener('click', swallow, true);
      scroller.removeEventListener('dblclick', swallow, true);
    }, 0);
  }

  function onPointerEnd(event: PointerEvent) {
    if (pan && event.pointerId === pan.pointerId) endPan();
  }

  function onPointerDown(event: PointerEvent) {
    if (pan || (!useCanvasViewStore.getState().spaceHeld && event.button !== 1)) return;
    if (event.button !== 0 && event.button !== 1) return;
    // 取消 pointerdown 会连带取消兼容鼠标事件：不选中文本、不转移焦点、不触发原生拖拽；
    // 阻止传播让 dnd-kit 传感器与积木的点击选中都收不到这次按下
    event.preventDefault();
    event.stopPropagation();
    pan = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      scrollLeft: scroller.scrollLeft,
      scrollTop: scroller.scrollTop,
    };
    useCanvasViewStore.getState().setPanning(true);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
  }

  // 兜底：个别浏览器取消 pointerdown 后仍派发 mousedown，这里继续取消以阻止选中文本
  function onMouseDown(event: MouseEvent) {
    if (pan) event.preventDefault();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.code !== 'Space' || event.repeat) return;
    if (event.target instanceof Element && event.target.closest(TEXT_ENTRY_SELECTOR)) return;
    event.preventDefault();
    useCanvasViewStore.getState().setSpaceHeld(true);
  }

  function onKeyUp(event: KeyboardEvent) {
    if (event.code !== 'Space' || !useCanvasViewStore.getState().spaceHeld) return;
    event.preventDefault();
    useCanvasViewStore.getState().setSpaceHeld(false);
    endPan();
  }

  function onBlur() {
    useCanvasViewStore.getState().setSpaceHeld(false);
    endPan();
  }

  scroller.addEventListener('pointerdown', onPointerDown, true);
  scroller.addEventListener('mousedown', onMouseDown, true);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  return () => {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerEnd);
    window.removeEventListener('pointercancel', onPointerEnd);
    scroller.removeEventListener('click', swallow, true);
    scroller.removeEventListener('dblclick', swallow, true);
    scroller.removeEventListener('pointerdown', onPointerDown, true);
    scroller.removeEventListener('mousedown', onMouseDown, true);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    useCanvasViewStore.getState().setSpaceHeld(false);
    useCanvasViewStore.getState().setPanning(false);
  };
}

export function CanvasStage({
  className = '',
  embeddedInShell = false,
}: {
  className?: string;
  embeddedInShell?: boolean;
}) {
  const viewportWidth = useUiStore((state) => state.viewportWidth);
  const showMarks = useUiStore((state) => state.showMarks);
  const previewMode = useUiStore((state) => state.previewMode);
  const selectMode = useTemplateStore((state) => state.selectMode);
  const selectBlock = useEditorStore((state) => state.selectBlock);
  const currentPageId = useEditorStore((state) => state.currentPage?.id ?? null);
  const blocks = useEditorStore((state) => {
    if (!state.currentPage) return EMPTY_BLOCKS;
    return activeVariantOf(state.currentPage, state.activeVariantId)?.blocks ?? EMPTY_BLOCKS;
  });
  const { active: draggingItem } = useDndContext();
  const { setNodeRef: setEndRef, isOver: endIsOver } = useDroppable({ id: CANVAS_END_DROP_ID });
  const zoom = useCanvasViewStore((state) => state.zoom);
  const spaceHeld = useCanvasViewStore((state) => state.spaceHeld);
  const panning = useCanvasViewStore((state) => state.panning);
  const scrollRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const [measuredWidth, setMeasuredWidth] = useState(embeddedInShell ? 0 : viewportWidth);
  const stageRef = useRef<HTMLDivElement>(null);
  /** DOM 当前呈现的缩放：连续滚轮时渲染可能落后于 store，锚点必须按 DOM 的实际缩放换算 */
  const appliedZoomRef = useRef(zoom);
  const zoomAnchorRef = useRef<ZoomAnchor | null>(null);
  useCanvasEditShortcuts();

  // BUG-014：切页后画布滚动条回到顶部
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
      scrollRef.current.scrollLeft = 0;
    }
  }, [currentPageId]);

  // 嵌入壳层时跟随内容槽宽度自适应，避免 1440px 画布撑爆容器
  useEffect(() => {
    if (!embeddedInShell || typeof ResizeObserver === 'undefined') return;
    const element = stageRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const width = Math.round(entries[0]?.contentRect.width ?? 0);
      setMeasuredWidth(width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [embeddedInShell]);

  // 缩放层靠 transform 缩放、不参与布局：frame 的高度需同步为缩放后的可视高度，滚动范围才正确
  const syncFrameHeight = useCallback(() => {
    const frame = frameRef.current;
    const layer = layerRef.current;
    if (!frame || !layer) return;
    frame.style.height = useCanvasViewStore.getState().zoom === 1 ? '' : `${layer.getBoundingClientRect().height}px`;
  }, []);

  useEffect(() => {
    const frame = frameRef.current;
    const layer = layerRef.current;
    if (!frame || !layer || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(syncFrameHeight);
    observer.observe(layer);
    return () => observer.disconnect();
  }, [syncFrameHeight]);

  // 无鼠标锚点的缩放（+/-、回到 100%、适应窗口）围绕视口中心进行
  const zoomTo = (nextZoom: number, anchor?: { x: number; y: number }) => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    // 缩放值不变时不挂锚点，避免之后的缩放误用陈旧锚点
    if (nextZoom === useCanvasViewStore.getState().zoom) return;
    zoomAnchorRef.current = {
      scrollLeft: scroller.scrollLeft,
      scrollTop: scroller.scrollTop,
      x: anchor?.x ?? scroller.clientWidth / 2,
      y: anchor?.y ?? scroller.clientHeight / 2,
      fromZoom: appliedZoomRef.current,
    };
    useCanvasViewStore.getState().setZoom(nextZoom);
  };

  // 缩放已提交到 DOM 后，把锚点处的画布内容滚回视口原位
  useLayoutEffect(() => {
    appliedZoomRef.current = zoom;
    const anchor = zoomAnchorRef.current;
    zoomAnchorRef.current = null;
    if (!anchor) return;
    syncFrameHeight();
    const scroller = scrollRef.current;
    if (!scroller) return;
    scroller.scrollLeft = anchoredScroll(anchor.scrollLeft, anchor.x, anchor.fromZoom, zoom);
    scroller.scrollTop = anchoredScroll(anchor.scrollTop, anchor.y, anchor.fromZoom, zoom);
  }, [zoom, syncFrameHeight]);

  // Ctrl（Mac 为 ⌘）+ 滚轮围绕鼠标位置缩放；不按修饰键的普通滚轮不拦截，保持页面上下滚动
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      // 阻止浏览器自身的 Ctrl+滚轮 / 触控板双指捏合缩放
      event.preventDefault();
      const store = useCanvasViewStore.getState();
      const nextZoom = wheelZoom(store.zoom, event.deltaY, event.deltaMode);
      if (nextZoom === store.zoom) return;
      const rect = scroller.getBoundingClientRect();
      zoomAnchorRef.current = {
        scrollLeft: scroller.scrollLeft,
        scrollTop: scroller.scrollTop,
        x: event.clientX - rect.left - scroller.clientLeft,
        y: event.clientY - rect.top - scroller.clientTop,
        fromZoom: appliedZoomRef.current,
      };
      store.setZoom(nextZoom);
    };
    scroller.addEventListener('wheel', onWheel, { passive: false });
    return () => scroller.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    return attachCanvasPan(scroller);
  }, []);

  // 拖拽平移期间指针可能移出画布，整个页面保持抓手光标
  useEffect(() => {
    if (!panning) return;
    document.documentElement.setAttribute('data-canvas-pan', 'dragging');
    return () => document.documentElement.removeAttribute('data-canvas-pan');
  }, [panning]);

  const fitToWindow = () => {
    const scroller = scrollRef.current;
    const stage = stageRef.current;
    if (!scroller || !stage) return;
    // 嵌入壳层时舞台宽度自适应容器、不会溢出，适应窗口即回到 100%
    const contentWidth = embeddedInShell ? scroller.clientWidth : Math.max(scroller.clientWidth, stage.offsetWidth);
    // 画布层左右各留 24px 内边距（px-6），需从可视宽度里扣除才不会残留横向滚动条
    const availableWidth = embeddedInShell ? scroller.clientWidth : scroller.clientWidth - 48;
    zoomTo(fitZoom(contentWidth, availableWidth));
  };

  const visibleBlocks = previewMode ? withoutHiddenBlocks(blocks) : blocks;
  const showEndZone = !previewMode;
  const multiSelecting = selectMode && !previewMode;

  const scaled = zoom !== 1;

  return (
    <div className={`relative flex min-h-0 min-w-0 flex-1 flex-col ${className}`}>
      <div
        ref={scrollRef}
        data-canvas-pan={spaceHeld && !panning ? 'armed' : undefined}
        className={`relative min-h-0 w-full flex-1 overflow-auto bg-fill ${spaceHeld ? 'select-none' : ''}`}
        onClick={() => {
          if (multiSelecting) return;
          if (!previewMode) selectBlock(null);
        }}
      >
        <div ref={frameRef} className="min-h-full">
          <div
            ref={layerRef}
            className={scaled ? 'origin-top-left' : undefined}
            style={scaled ? { width: `${100 / zoom}%`, transform: `scale(${zoom})` } : undefined}
          >
            <div className={embeddedInShell ? 'p-4' : 'px-6 py-6'}>
              <div
                ref={stageRef}
                className={
                  embeddedInShell
                    ? 'w-full max-w-full'
                    : 'mx-auto w-full transition-[width] duration-200'
                }
                style={embeddedInShell ? undefined : { width: viewportWidth }}
              >
                <div className="min-h-[680px] rounded-lg border border-line bg-white px-5 py-5 shadow-[0_1px_3px_rgba(31,35,41,0.06)]">
                  {visibleBlocks.length === 0 ? (
                    previewMode ? null : <EmptyCanvas />
                  ) : (
                    <SortableContext items={visibleBlocks.map((block) => block.id)} strategy={verticalListSortingStrategy}>
                      <div className="space-y-2">
                        {visibleBlocks.map((block, index) => (
                          <SortableBlock
                            key={block.id}
                            block={block}
                            index={index}
                            total={visibleBlocks.length}
                            previewMode={previewMode}
                            showMarks={showMarks}
                            zoom={zoom}
                          />
                        ))}
                      </div>
                    </SortableContext>
                  )}

                  {showEndZone && (
                    <div
                      ref={setEndRef}
                      className={`mt-2 flex items-center justify-center rounded-md border border-dashed text-[11px] transition-all ${
                        draggingItem ? 'h-16' : 'h-9'
                      } ${endIsOver ? 'border-brand bg-brand-softer text-brand' : 'border-line text-ink-4'}`}
                    >
                      {draggingItem ? '放到页面末尾' : '拖拽积木到这里，追加到页面末尾'}
                    </div>
                  )}
                </div>

                {!previewMode && (
                  <div className="mt-2 flex items-center justify-center gap-2 text-[11px] text-ink-4">
                    {embeddedInShell ? (
                      <span>自适应容器宽度 · {measuredWidth || '—'}px</span>
                    ) : (
                      <span>视口 {viewportWidth}px</span>
                    )}
                    <span className="text-line-strong">·</span>
                    <span>{visibleBlocks.length} 个积木</span>
                    <span className="text-line-strong">·</span>
                    <span>点击空白处取消选中</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      <ZoomControls
        zoom={zoom}
        onZoomIn={() => zoomTo(stepZoom(zoom, 1))}
        onZoomOut={() => zoomTo(stepZoom(zoom, -1))}
        onReset={() => zoomTo(1)}
        onFit={fitToWindow}
      />
    </div>
  );
}

export default CanvasStage;
