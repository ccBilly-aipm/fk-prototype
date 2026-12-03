import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { activeVariantOf } from '@fk/shared';
import type { PageDocument } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCanvasViewStore } from '../../store/canvasViewStore';
import { useEditorStore } from '../../store/editorStore';
import { useTemplateStore } from '../../store/templateStore';
import { useUiStore } from '../../store/uiStore';
import { CanvasWorkspace } from '../CanvasWorkspace';
import { CANVAS_ZOOM_MAX, CANVAS_ZOOM_MIN } from '../canvasZoom';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PALETTE_KEY = 'fk-prototype:sidebar-collapsed:palette';
const PROPS_KEY = 'fk-prototype:sidebar-collapsed:props';

function makePage(): PageDocument {
  return {
    id: 'p-canvas-view',
    title: '画布视图页',
    breadcrumb: [],
    activeVariantId: 'v-a',
    variants: [
      {
        id: 'v-a',
        name: '方案 A',
        blocks: [
          { id: 'b-header', type: 'PageHeader', props: { breadcrumb: [], title: '页头', actions: [] } },
          { id: 'b-mid', type: 'PageHeader', props: { breadcrumb: [], title: '中间', actions: [] } },
          { id: 'b-footer', type: 'PageHeader', props: { breadcrumb: [], title: '页尾', actions: [] } },
        ],
      },
    ],
    updatedAt: '2026-12-03T00:00:00.000Z',
  };
}

function currentBlockIds(): string[] {
  const { currentPage, activeVariantId } = useEditorStore.getState();
  return (currentPage && activeVariantOf(currentPage, activeVariantId)?.blocks.map((block) => block.id)) || [];
}

let container: HTMLDivElement;
let root: Root;

function scroller(): HTMLElement {
  const element = container.querySelector('.overflow-auto');
  if (!element) throw new Error('scroll container not found');
  return element as HTMLElement;
}

function block(id: string): HTMLElement {
  const element = container.querySelector(`[data-block-id="${id}"]`);
  if (!element) throw new Error(`block ${id} not found`);
  return element as HTMLElement;
}

const paletteAside = () => container.querySelectorAll('aside')[0];
const propsAside = () => container.querySelectorAll('aside')[1];
const button = (title: string) => container.querySelector<HTMLButtonElement>(`button[title="${title}"]`);
const zoomValue = () => container.querySelector('[data-testid="canvas-zoom-value"]')?.textContent;
const zoom = () => useCanvasViewStore.getState().zoom;

async function click(element: Element | null | undefined) {
  if (!element) throw new Error('element not found');
  await act(async () => {
    (element as HTMLElement).click();
  });
}

function dispatch(target: EventTarget, type: string, init: PointerEventInit = {}): boolean {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    isPrimary: true,
    pointerId: 1,
    pointerType: 'mouse',
    ...init,
  });
  target.dispatchEvent(event);
  return !event.defaultPrevented;
}

async function fire(target: EventTarget, type: string, init: PointerEventInit = {}): Promise<boolean> {
  let allowed = true;
  await act(async () => {
    allowed = dispatch(target, type, init);
  });
  return allowed;
}

/** 派发滚轮事件，返回是否未被拦截（普通滚轮应保持默认滚动） */
async function wheel(init: WheelEventInit): Promise<boolean> {
  let allowed = true;
  await act(async () => {
    allowed = scroller().dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init }));
  });
  return allowed;
}

/** 在 body 上按下 / 松开空格，返回是否未被拦截（输入态下空格必须保持原生行为） */
function pressSpace(type: 'keydown' | 'keyup', target: EventTarget = document.body): boolean {
  const event = new KeyboardEvent(type, { code: 'Space', key: ' ', bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return !event.defaultPrevented;
}

async function spaceKey(type: 'keydown' | 'keyup', target?: EventTarget): Promise<boolean> {
  let allowed = true;
  await act(async () => {
    allowed = pressSpace(type, target);
  });
  return allowed;
}

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

beforeEach(async () => {
  localStorage.clear();
  useCanvasViewStore.setState({ zoom: 1, spaceHeld: false, panning: false, paletteCollapsed: false, propsPanelCollapsed: false });
  useUiStore.setState({ previewMode: false });
  useTemplateStore.setState({ selectMode: false, selectedBlockIds: [] });
  useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a', selectedBlockId: null, past: [], future: [] });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root.render(<CanvasWorkspace />);
  });
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.restoreAllMocks();
  useUiStore.setState({ previewMode: false });
  useTemplateStore.setState({ selectMode: false, selectedBlockIds: [] });
});

describe('R25 工作台左右侧边栏收起 / 展开', () => {
  it('积木库与属性面板各自独立收起，并把折叠状态写入 localStorage', async () => {
    expect(paletteAside().hasAttribute('data-collapsed')).toBe(false);
    expect(propsAside().hasAttribute('data-collapsed')).toBe(false);

    await click(button('收起积木库'));

    // 左侧收起为窄条：只剩召回按钮，积木库按钮不再渲染
    expect(paletteAside().dataset.collapsed).toBe('true');
    expect(paletteAside().querySelectorAll('button')).toHaveLength(1);
    expect(button('展开积木库')).toBeTruthy();
    expect(button('收起积木库')).toBeNull();
    // 右侧不受影响
    expect(propsAside().hasAttribute('data-collapsed')).toBe(false);
    expect(button('收起属性面板')).toBeTruthy();
    expect(localStorage.getItem(PALETTE_KEY)).toBe('1');
    expect(localStorage.getItem(PROPS_KEY)).toBeNull();

    await click(button('收起属性面板'));

    expect(propsAside().dataset.collapsed).toBe('true');
    expect(button('展开属性面板')).toBeTruthy();
    expect(paletteAside().dataset.collapsed).toBe('true');
    expect(localStorage.getItem(PROPS_KEY)).toBe('1');

    await click(button('展开积木库'));

    expect(paletteAside().hasAttribute('data-collapsed')).toBe(false);
    expect(button('收起积木库')).toBeTruthy();
    expect(localStorage.getItem(PALETTE_KEY)).toBe('0');
    expect(propsAside().dataset.collapsed).toBe('true');
  });

  it('重新挂载后折叠状态保持', async () => {
    await click(button('收起属性面板'));
    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    await act(async () => {
      root.render(<CanvasWorkspace />);
    });

    expect(propsAside().dataset.collapsed).toBe('true');
    expect(paletteAside().hasAttribute('data-collapsed')).toBe(false);
  });

  it('收起后画布仍是左右侧栏之间的自适应区域，编辑能力不受影响', async () => {
    await click(button('收起积木库'));
    await click(block('b-header'));

    expect(useEditorStore.getState().selectedBlockId).toBe('b-header');
    expect(block('b-header').closest('.overflow-auto')).toBe(scroller());
    // 左侧栏为 flex 自适应画布之前的固定宽窄条，画布 flex-1 占满剩余空间
    expect(scroller().parentElement?.className).toContain('flex-1');
    expect(paletteAside().className).toContain('w-9');
    expect(paletteAside().className).toContain('shrink-0');
  });
});

describe('R30 主画布缩放', () => {
  it('不按修饰键的普通滚轮不缩放、不拦截，保持页面上下滚动', async () => {
    expect(await wheel({ deltaY: 240 })).toBe(true);
    expect(await wheel({ deltaY: -240 })).toBe(true);
    expect(zoom()).toBe(1);
    expect(zoomValue()).toBe('100%');
  });

  it('Ctrl+滚轮围绕鼠标位置缩放：向上放大、向下缩小，并阻止浏览器自身缩放', async () => {
    expect(await wheel({ ctrlKey: true, deltaY: -100, clientX: 300, clientY: 200 })).toBe(false);
    const zoomedIn = zoom();
    expect(zoomedIn).toBeGreaterThan(1);
    expect(zoomValue()).toBe(`${Math.round(zoomedIn * 100)}%`);

    expect(await wheel({ ctrlKey: true, deltaY: 100, clientX: 300, clientY: 200 })).toBe(false);
    expect(zoom()).toBeLessThan(zoomedIn);
    // 放大、缩小相同的量后回到 100%
    expect(zoom()).toBeCloseTo(1, 10);

    expect(await wheel({ ctrlKey: true, deltaY: 100, clientX: 300, clientY: 200 })).toBe(false);
    expect(zoom()).toBeLessThan(1);

    // Mac 的 ⌘ + 滚轮同样生效
    expect(await wheel({ metaKey: true, deltaY: -300, clientX: 300, clientY: 200 })).toBe(false);
    expect(zoom()).toBeGreaterThan(1);
  });

  it('连续滚轮停在 10% ~ 400% 区间内，且始终 preventDefault', async () => {
    for (let i = 0; i < 60; i += 1) {
      expect(await wheel({ ctrlKey: true, deltaY: -100 })).toBe(false);
    }
    expect(zoom()).toBe(CANVAS_ZOOM_MAX);
    for (let i = 0; i < 120; i += 1) {
      expect(await wheel({ ctrlKey: true, deltaY: 100 })).toBe(false);
    }
    expect(zoom()).toBe(CANVAS_ZOOM_MIN);
  });

  it('缩放控件：+/- 按档位跳转，回到 100%，适应窗口', async () => {
    expect(button('回到 100%')?.disabled).toBe(true);

    await click(button('放大'));
    expect(zoom()).toBe(1.25);
    expect(zoomValue()).toBe('125%');
    await click(button('放大'));
    expect(zoom()).toBe(1.5);

    await click(button('缩小'));
    expect(zoom()).toBe(1.25);
    await click(button('缩小'));
    expect(zoom()).toBe(1);
    expect(button('回到 100%')?.disabled).toBe(true);

    await click(button('放大'));
    await click(button('回到 100%'));
    expect(zoom()).toBe(1);

    // jsdom 没有真实布局（可视宽度与内容宽度均为 0），适应窗口回到 100%
    await click(button('放大'));
    await click(button('适应窗口'));
    expect(zoom()).toBe(1);
  });

  it('到达区间边界后对应的 +/- 按钮禁用', async () => {
    await act(async () => {
      useCanvasViewStore.getState().setZoom(CANVAS_ZOOM_MAX);
    });
    expect(button('放大')?.disabled).toBe(true);
    expect(button('缩小')?.disabled).toBe(false);
    expect(zoomValue()).toBe('400%');

    await act(async () => {
      useCanvasViewStore.getState().setZoom(CANVAS_ZOOM_MIN);
    });
    expect(button('缩小')?.disabled).toBe(true);
    expect(button('放大')?.disabled).toBe(false);
    expect(zoomValue()).toBe('10%');
  });

  it('缩放仅是视图效果：100% 时画布 DOM 保持原样，缩放后只改变缩放层样式，不写页面 JSON、不产生撤销记录', async () => {
    const pageBefore = useEditorStore.getState().currentPage;
    // 100% 时不附加任何缩放样式，现有布局与拖拽行为与改造前完全一致
    expect(scroller().querySelector('[style*="scale("]')).toBeNull();

    await click(button('放大'));
    await click(button('放大'));

    const layer = scroller().querySelector<HTMLElement>('[style*="scale("]');
    expect(layer?.style.transform).toBe('scale(1.5)');
    expect(parseFloat(layer?.style.width ?? '0')).toBeCloseTo(100 / 1.5, 3);
    expect(scroller().querySelector('[data-block-id="b-header"]')).toBeTruthy();
    expect(useEditorStore.getState().currentPage).toBe(pageBefore);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().future).toHaveLength(0);
    expect(localStorage.length).toBe(0);
  });

  it('缩放 50% 时拖拽排序：命中准确，被拖积木落到目标槽位、让位积木按比例让位', async () => {
    // jsdom 没有布局，用固定的积木位置模拟真实尺寸（屏幕像素：高 50，间距 10）
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const id = this.closest('[data-block-id]')?.getAttribute('data-block-id');
      const tops: Record<string, number> = { 'b-header': 100, 'b-mid': 160, 'b-footer': 220 };
      return id && id in tops ? new DOMRect(0, tops[id], 800, 50) : new DOMRect(0, 0, 0, 0);
    });
    // dnd-kit 在拖拽结束后 50ms 内仍会吞掉 document 上的 click，等它解除后再做后续点击
    const settle = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 60)));

    async function dragHeaderOverFooter(): Promise<{ dragged: string; shifted: string }> {
      // 选中后操作条出现拖拽把手
      await click(block('b-header'));
      await fire(block('b-header').querySelector('button[title="拖拽排序"]')!, 'pointerdown', {
        button: 0,
        clientX: 400,
        clientY: 125,
      });
      // 超过 4px 的激活距离
      await fire(document, 'pointermove', { clientX: 400, clientY: 140 });
      // 指针移动到页尾积木上
      await fire(document, 'pointermove', { clientX: 400, clientY: 235 });
      return {
        dragged: block('b-header').style.transform,
        shifted: block('b-mid').style.transform,
      };
    }
    const expectedOrder = ['b-mid', 'b-footer', 'b-header'];

    const at100 = await dragHeaderOverFooter();
    // 页头被拖到页尾的槽位（页尾底边 − 页头底边 = 120px），中间积木让出一个槽位（60px）
    expect(at100.dragged).toBe('translate3d(0px, 120px, 0px) scaleX(1) scaleY(1)');
    expect(at100.shifted).toBe('translate3d(0px, -60px, 0px) scaleX(1) scaleY(1)');
    await fire(document, 'pointerup', { clientX: 400, clientY: 235 });
    expect(currentBlockIds()).toEqual(expectedOrder);
    await settle();

    // 复位到初始顺序，在 50% 缩放下重复同样的手势
    await act(async () => {
      useEditorStore.setState({ currentPage: makePage(), selectedBlockId: null, past: [], future: [] });
      useCanvasViewStore.getState().setZoom(0.5);
    });

    const at50 = await dragHeaderOverFooter();
    // dnd-kit 按屏幕像素量测并算出同样的槽位位移；位移作用在缩放层内会被再乘 zoom，
    // 换算回布局像素（÷ zoom）后，视觉位移与 100% 时一致
    expect(at50.dragged).toBe('translate3d(0px, 240px, 0px) scaleX(1) scaleY(1)');
    expect(at50.shifted).toBe('translate3d(0px, -120px, 0px) scaleX(1) scaleY(1)');
    await fire(document, 'pointerup', { clientX: 400, clientY: 235 });
    expect(currentBlockIds()).toEqual(expectedOrder);
    await settle();
  });
});

describe('R31 空格 + 左键拖拽平移画布', () => {
  it('按住空格时进入平移待命并显示抓手光标；拖动的是滚动容器，不选中、不产生撤销记录', async () => {
    const pageBefore = useEditorStore.getState().currentPage;

    expect(await spaceKey('keydown')).toBe(false);
    expect(useCanvasViewStore.getState().spaceHeld).toBe(true);
    expect(scroller().dataset.canvasPan).toBe('armed');

    expect(
      await fire(block('b-header'), 'pointerdown', { button: 0, clientX: 300, clientY: 400 }),
    ).toBe(false);
    expect(useCanvasViewStore.getState().panning).toBe(true);
    expect(document.documentElement.getAttribute('data-canvas-pan')).toBe('dragging');

    await fire(window, 'pointermove', { clientX: 260, clientY: 340 });
    expect(scroller().scrollLeft).toBe(40);
    expect(scroller().scrollTop).toBe(60);
    await fire(window, 'pointermove', { clientX: 250, clientY: 300 });
    expect(scroller().scrollLeft).toBe(50);
    expect(scroller().scrollTop).toBe(100);

    // 松开左键：与这次平移同源的 click / dblclick 被吞掉，不触发选中与文案编辑
    const dblclick = vi.fn();
    block('b-header').addEventListener('dblclick', dblclick);
    await act(async () => {
      dispatch(window, 'pointerup', { button: 0, clientX: 250, clientY: 300 });
      block('b-header').click();
      block('b-header').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    });

    expect(useCanvasViewStore.getState().panning).toBe(false);
    expect(useEditorStore.getState().selectedBlockId).toBeNull();
    expect(dblclick).not.toHaveBeenCalled();
    expect(useEditorStore.getState().currentPage).toBe(pageBefore);
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().future).toHaveLength(0);

    // 松开空格：立即恢复普通编辑
    expect(await spaceKey('keyup')).toBe(false);
    expect(useCanvasViewStore.getState().spaceHeld).toBe(false);
    expect(scroller().hasAttribute('data-canvas-pan')).toBe(false);
    await nextTask();
    await click(block('b-header'));
    expect(useEditorStore.getState().selectedBlockId).toBe('b-header');
  });

  it('未按空格时按住左键不会平移，正常选中', async () => {
    expect(await fire(block('b-header'), 'pointerdown', { button: 0, clientX: 300, clientY: 400 })).toBe(true);
    expect(useCanvasViewStore.getState().panning).toBe(false);
    await fire(window, 'pointermove', { clientX: 260, clientY: 340 });
    expect(scroller().scrollLeft).toBe(0);
    expect(scroller().scrollTop).toBe(0);
    await click(block('b-header'));
    expect(useEditorStore.getState().selectedBlockId).toBe('b-header');
  });

  it('平移途中松开空格立即停止平移，之后指针移动不再滚动', async () => {
    await spaceKey('keydown');
    await fire(block('b-header'), 'pointerdown', { button: 0, clientX: 300, clientY: 400 });
    await fire(window, 'pointermove', { clientX: 280, clientY: 380 });
    expect(scroller().scrollLeft).toBe(20);

    await spaceKey('keyup');
    expect(useCanvasViewStore.getState().spaceHeld).toBe(false);
    expect(useCanvasViewStore.getState().panning).toBe(false);

    await fire(window, 'pointermove', { clientX: 200, clientY: 300 });
    expect(scroller().scrollLeft).toBe(20);
    expect(scroller().scrollTop).toBe(20);
  });

  it('焦点在 input / textarea / contenteditable / 弹窗内时不触发，空格正常输入', async () => {
    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const dialogButton = document.createElement('button');
    dialog.append(dialogButton);
    container.append(input, textarea, editable, dialog);
    const targets = [input, textarea, editable, dialogButton];

    for (const target of targets) {
      const event = new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true });
      await act(async () => {
        target.dispatchEvent(event);
      });
      expect(event.defaultPrevented).toBe(false);
      expect(useCanvasViewStore.getState().spaceHeld).toBe(false);
      expect(scroller().hasAttribute('data-canvas-pan')).toBe(false);
    }

    // 行内文案编辑态（画布内的输入框）同样不触发
    await click(block('b-header'));
    const inlineInput = block('b-header').querySelector('input, textarea');
    if (inlineInput) {
      const event = new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true });
      await act(async () => {
        inlineInput.dispatchEvent(event);
      });
      expect(event.defaultPrevented).toBe(false);
      expect(useCanvasViewStore.getState().spaceHeld).toBe(false);
    }
  });

  it('窗口失焦时复位平移状态，不会卡在抓手模式', async () => {
    await spaceKey('keydown');
    await fire(block('b-header'), 'pointerdown', { button: 0, clientX: 300, clientY: 400 });
    await act(async () => {
      window.dispatchEvent(new Event('blur'));
    });
    expect(useCanvasViewStore.getState().spaceHeld).toBe(false);
    expect(useCanvasViewStore.getState().panning).toBe(false);
    await fire(window, 'pointermove', { clientX: 100, clientY: 100 });
    expect(scroller().scrollLeft).toBe(0);
  });

  it('可选：鼠标中键拖拽同样平移画布，不需要按空格', async () => {
    expect(await fire(block('b-header'), 'pointerdown', { button: 1, clientX: 300, clientY: 400 })).toBe(false);
    expect(useCanvasViewStore.getState().panning).toBe(true);
    expect(useCanvasViewStore.getState().spaceHeld).toBe(false);
    await fire(window, 'pointermove', { clientX: 270, clientY: 350 });
    expect(scroller().scrollLeft).toBe(30);
    expect(scroller().scrollTop).toBe(50);
    await act(async () => {
      dispatch(window, 'pointerup', { button: 1, clientX: 270, clientY: 350 });
      block('b-header').click();
    });
    expect(useCanvasViewStore.getState().panning).toBe(false);
    expect(useEditorStore.getState().selectedBlockId).toBeNull();
  });
});
