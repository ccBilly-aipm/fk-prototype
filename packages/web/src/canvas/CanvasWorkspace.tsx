import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { CollisionDetection, DragEndEvent, DragStartEvent } from '@dnd-kit/core';
import { activeVariantOf } from '@fk/shared';
import type { BlockType } from '@fk/shared';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useCanvasViewStore } from '../store/canvasViewStore';
import { useEditorStore } from '../store/editorStore';
import { BlockPalette } from './BlockPalette';
import { parseGridSlotId } from './blockUtils';
import { CANVAS_END_DROP_ID, CanvasStage } from './CanvasStage';
import { EditorSidebar } from './EditorSidebar';
import { PropertyPanel } from './PropertyPanel';

interface CanvasDragData {
  source?: 'palette' | 'canvas';
  blockType?: BlockType;
  label?: string;
  defaultProps?: Record<string, unknown>;
}

/**
 * 画布编辑器的拖拽上下文：左侧积木库（拖出）与中间画布（排序/接收）必须在同一个
 * DndContext 下。自定义布局时可直接用 CanvasDndProvider 包裹三块面板。
 */
export function CanvasDndProvider({ children }: { children: ReactNode }) {
  const [dragLabel, setDragLabel] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const collisionDetection: CollisionDetection = (args) => {
    const pointerHits = pointerWithin(args);
    if (pointerHits.length === 0) return closestCenter(args);
    // 容器槽位优先于其外层的整块积木，保证拖入容器命中槽位。
    return [...pointerHits].sort(
      (a, b) => Number(!parseGridSlotId(a.id)) - Number(!parseGridSlotId(b.id)),
    );
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as CanvasDragData | undefined;
    if (data?.source === 'palette') setDragLabel(data.label ?? '积木');
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setDragLabel(null);
    const { active, over } = event;
    if (!over) return;
    const data = active.data.current as CanvasDragData | undefined;
    const store = useEditorStore.getState();
    const blocks = (store.currentPage && activeVariantOf(store.currentPage, store.activeVariantId)?.blocks) || [];

    const slot = parseGridSlotId(over.id);

    if (data?.source === 'palette' && data.blockType) {
      if (slot) {
        store.addBlock(
          data.blockType,
          { parentId: slot.parentId, index: slot.index },
          data.defaultProps,
        );
        return;
      }
      let index: number | undefined;
      if (over.id !== CANVAS_END_DROP_ID) {
        const hit = blocks.findIndex((block) => block.id === over.id);
        if (hit >= 0) index = hit;
      }
      store.addBlock(data.blockType, index === undefined ? undefined : { index }, data.defaultProps);
      return;
    }

    if (active.id === over.id) return;
    if (slot) {
      store.moveBlock(String(active.id), { parentId: slot.parentId, index: slot.index });
      return;
    }
    const targetIndex =
      over.id === CANVAS_END_DROP_ID ? blocks.length : blocks.findIndex((block) => block.id === over.id);
    if (targetIndex < 0) return;
    store.moveBlock(String(active.id), { index: targetIndex });
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setDragLabel(null)}
    >
      {children}
      <DragOverlay dropAnimation={null}>
        {dragLabel ? (
          <div className="rounded-md border border-brand bg-white px-2.5 py-1 text-xs font-medium text-brand shadow-lg">
            {dragLabel} · 拖入画布
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

/** 编辑工作台主体：左侧积木库 + 中间画布 + 右侧属性面板（同一拖拽上下文）。 */
export function CanvasWorkspace({ className = '' }: { className?: string }) {
  const paletteCollapsed = useCanvasViewStore((state) => state.paletteCollapsed);
  const propsPanelCollapsed = useCanvasViewStore((state) => state.propsPanelCollapsed);
  const togglePaletteCollapsed = useCanvasViewStore((state) => state.togglePaletteCollapsed);
  const togglePropsPanelCollapsed = useCanvasViewStore((state) => state.togglePropsPanelCollapsed);
  return (
    <CanvasDndProvider>
      <div className={`flex min-h-0 flex-1 ${className}`}>
        <EditorSidebar
          side="left"
          widthClass="w-60"
          label="积木库"
          collapsed={paletteCollapsed}
          onToggle={togglePaletteCollapsed}
        >
          <BlockPalette />
        </EditorSidebar>
        <CanvasStage />
        <EditorSidebar
          side="right"
          widthClass="w-72"
          label="属性面板"
          collapsed={propsPanelCollapsed}
          onToggle={togglePropsPanelCollapsed}
        >
          <PropertyPanel />
        </EditorSidebar>
      </div>
    </CanvasDndProvider>
  );
}

export default CanvasWorkspace;
