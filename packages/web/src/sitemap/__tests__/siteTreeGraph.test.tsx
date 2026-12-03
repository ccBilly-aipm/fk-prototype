import type { SiteTreeSchema } from '@fk/shared';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SiteTreeGraph } from '../SiteTreeGraph';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function sampleTree(): SiteTreeSchema {
  return {
    nodes: [
      {
        id: 'app',
        kind: 'app',
        label: '费用管理原型',
        children: [
          {
            id: 'nav-home',
            kind: 'nav',
            label: '账号归属与分摊',
            refId: 'nav-home',
            children: [
              {
                id: 'page-home',
                kind: 'page',
                label: '账号归属与分摊',
                refId: 'home',
                children: [
                  { id: 'tab-all', kind: 'tab', label: '全部', refId: 'tab-all' },
                  { id: 'block-table', kind: 'block', label: '账号明细表格', refId: 'table-home' },
                  { id: 'overlay-edit', kind: 'overlay', label: '分摊规则抽屉', refId: 'drawer-edit' },
                ],
              },
            ],
          },
        ],
      },
    ],
    interactions: [
      {
        id: 'rule-nav',
        sourceNodeId: 'nav-home',
        trigger: 'click',
        action: 'navigate-page',
        targetNodeId: 'page-home',
        payload: { pageId: 'home' },
      },
      {
        id: 'rule-drawer',
        sourceNodeId: 'block-table',
        trigger: 'click',
        action: 'open-drawer',
        targetNodeId: 'overlay-edit',
        payload: { drawerBlockId: 'drawer-edit', note: '点击行打开抽屉' },
      },
      {
        id: 'rule-excel',
        sourceNodeId: 'block-table',
        trigger: 'click',
        action: 'download-excel',
        targetNodeId: 'block-table',
        payload: { fileName: '导出.xlsx' },
      },
    ],
  };
}

let container: HTMLDivElement;
let root: Root;
let onSelectNode: (nodeId: string | null) => void;
let onSelectRule: (ruleId: string | null) => void;
let onJumpToPage: (pageId: string, blockId?: string) => void;

async function click(element: Element | null | undefined) {
  if (!element) throw new Error('element not found');
  await act(async () => {
    (element as HTMLElement).click();
  });
}

function byNode(nodeId: string): HTMLElement | null {
  return container.querySelector(`[data-node-id="${nodeId}"]`);
}

// 真实点击 = 在目标上按下 → 视口上松开（指针捕获）；dx/dy 非 0 表示拖动
async function press(element: Element | null | undefined, dx = 0, dy = 0) {
  if (!element) throw new Error('element not found');
  const viewport = container.querySelector('[data-testid="site-tree-graph"]') as HTMLElement;
  await act(async () => {
    element.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 100, clientY: 100 }),
    );
    if (dx || dy) {
      viewport.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: 100 + dx, clientY: 100 + dy }),
      );
    }
    viewport.dispatchEvent(
      new MouseEvent('pointerup', { bubbles: true, clientX: 100 + dx, clientY: 100 + dy }),
    );
  });
}

function byTitle(title: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll('button')).find((button) => button.title === title);
}

async function renderGraph(props: Partial<Parameters<typeof SiteTreeGraph>[0]> = {}) {
  await act(async () => {
    root.render(
      <SiteTreeGraph
        siteTree={sampleTree()}
        onSelectNode={onSelectNode}
        onSelectRule={onSelectRule}
        onJumpToPage={onJumpToPage}
        {...props}
      />,
    );
  });
}

beforeEach(async () => {
  onSelectNode = vi.fn<(nodeId: string | null) => void>();
  onSelectRule = vi.fn<(ruleId: string | null) => void>();
  onJumpToPage = vi.fn<(pageId: string, blockId?: string) => void>();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await renderGraph();
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  document.body.innerHTML = '';
});

describe('SiteTreeGraph 层级图谱渲染', () => {
  it('渲染全部节点卡片并区分六种节点类型', () => {
    const kinds = ['app', 'nav', 'page', 'tab', 'block', 'overlay'];
    for (const kind of kinds) {
      expect(container.querySelector(`[data-node-kind="${kind}"]`)).not.toBeNull();
    }
    expect(container.textContent).toContain('费用管理原型');
    expect(container.textContent).toContain('账号明细表格');
    expect(container.querySelectorAll('[data-tree-link]')).toHaveLength(5);
  });

  it('用虚线箭头与动作徽章展示交互规则', () => {
    expect(container.querySelectorAll('[data-interaction-rule]')).toHaveLength(3);
    expect(container.textContent).toContain('点击 → 切页');
    expect(container.textContent).toContain('点击 → 开抽屉');
    expect(container.textContent).toContain('点击 → 下载 Excel');
    expect(container.querySelector('[data-rule-id="rule-excel"]')).not.toBeNull();
  });

  it('折叠节点后隐藏子孙节点与相关交互规则，展开后恢复', async () => {
    await press(container.querySelector('[data-graph-toggle="page-home"]'));

    expect(byNode('block-table')).toBeNull();
    expect(byNode('tab-all')).toBeNull();
    expect(container.querySelector('[data-rule-id="rule-drawer"]')).toBeNull();
    expect(container.querySelector('[data-rule-id="rule-nav"]')).not.toBeNull();

    await press(container.querySelector('[data-graph-toggle="page-home"]'));
    expect(byNode('block-table')).not.toBeNull();
    expect(container.querySelector('[data-rule-id="rule-drawer"]')).not.toBeNull();
  });

  it('全部收起只留根节点，全部展开恢复整棵树', async () => {
    await click(byTitle('全部收起'));
    expect(byNode('app')).not.toBeNull();
    expect(byNode('nav-home')).toBeNull();
    expect(byNode('page-home')).toBeNull();
    expect(container.querySelectorAll('[data-interaction-rule]')).toHaveLength(0);

    await click(byTitle('全部展开'));
    expect(byNode('page-home')).not.toBeNull();
    expect(container.querySelectorAll('[data-interaction-rule]')).toHaveLength(3);
  });
});

describe('SiteTreeGraph 交互连线与徽章避让', () => {
  function badgeCenter(ruleId: string): { x: number; y: number } {
    const badge = container.querySelector(`[data-rule-id="${ruleId}"]`) as HTMLElement;
    return { x: parseFloat(badge.style.left), y: parseFloat(badge.style.top) };
  }

  function nodeBox(nodeId: string): { left: number; right: number; top: number; bottom: number } {
    const node = byNode(nodeId) as HTMLElement;
    const left = parseFloat(node.style.left);
    const top = parseFloat(node.style.top);
    return { left, right: left + parseFloat(node.style.width), top, bottom: top + parseFloat(node.style.height) };
  }

  function crossColumnTree(): SiteTreeSchema {
    const tree = sampleTree();
    tree.nodes[0]!.children!.unshift({
      id: 'header-export',
      kind: 'block',
      label: '顶栏导出',
      refId: 'header-export',
    });
    tree.interactions.push({
      id: 'rule-export',
      sourceNodeId: 'header-export',
      trigger: 'click',
      action: 'download-excel',
      targetNodeId: 'block-table',
    });
    return tree;
  }

  it('同列节点之间的连线徽章落在列右侧空隙，不压在节点上', async () => {
    // block-table → overlay-edit 同处一列
    const badge = badgeCenter('rule-drawer');
    const source = nodeBox('block-table');
    expect(badge.x).toBeGreaterThan(source.right);
    for (const id of ['tab-all', 'block-table', 'overlay-edit']) {
      const box = nodeBox(id);
      const overlaps = badge.x - 52 < box.right && badge.x + 52 > box.left;
      const sameRow = badge.y - 11 < box.bottom && badge.y + 11 > box.top;
      expect(overlaps && sameRow).toBe(false);
    }
  });

  it('同列连线走直角折线并从右侧水平指向目标，多条连线各占一条通道', async () => {
    await renderGraph({
      siteTree: {
        ...sampleTree(),
        interactions: [
          { id: 'rule-a', sourceNodeId: 'block-table', trigger: 'click', action: 'open-drawer', targetNodeId: 'overlay-edit' },
          { id: 'rule-b', sourceNodeId: 'block-table', trigger: 'click', action: 'open-modal', targetNodeId: 'overlay-edit' },
        ],
      },
    });
    const a = badgeCenter('rule-a');
    const b = badgeCenter('rule-b');
    expect(b.x - a.x).toBe(22);
    const target = nodeBox('overlay-edit');
    for (const ruleId of ['rule-a', 'rule-b']) {
      const path = container.querySelector(`[data-interaction-rule="${ruleId}"]`)!.getAttribute('d')!;
      // 以水平向左的线段收尾，箭头方向明确指向目标右边缘
      expect(path).toMatch(new RegExp(`H ${target.right}$`));
    }
  });

  it('多条同列连线的徽章彼此错开', async () => {
    await renderGraph({
      siteTree: {
        ...sampleTree(),
        interactions: [
          { id: 'rule-a', sourceNodeId: 'block-table', trigger: 'click', action: 'open-drawer', targetNodeId: 'overlay-edit' },
          { id: 'rule-b', sourceNodeId: 'block-table', trigger: 'click', action: 'show-tooltip', targetNodeId: 'overlay-edit' },
        ],
      },
    });
    const a = badgeCenter('rule-a');
    const b = badgeCenter('rule-b');
    expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(22);
  });

  it('跨多列连线沿来源行横穿，不穿过中间列的页面节点', async () => {
    await renderGraph({ siteTree: crossColumnTree() });
    const source = nodeBox('header-export');
    const page = nodeBox('page-home');
    const badge = badgeCenter('rule-export');
    // 徽章位于来源行（水平通道）上，且在页面节点上方
    expect(badge.y).toBe((source.top + source.bottom) / 2);
    expect(badge.y).toBeLessThan(page.top);
    const path = container.querySelector('[data-interaction-rule="rule-export"]')!.getAttribute('d')!;
    // 来源行到目标前列之间是一段水平直线
    expect(path).toMatch(new RegExp(`L [\\d.]+ ${badge.y} C`));
  });

  it('相邻列的多条连线中点相同时徽章纵向错开', async () => {
    await renderGraph({
      siteTree: {
        ...sampleTree(),
        interactions: [
          { id: 'rule-a', sourceNodeId: 'nav-home', trigger: 'click', action: 'navigate-page', targetNodeId: 'page-home' },
          { id: 'rule-b', sourceNodeId: 'nav-home', trigger: 'click', action: 'open-drawer', targetNodeId: 'page-home' },
        ],
      },
    });
    const a = badgeCenter('rule-a');
    const b = badgeCenter('rule-b');
    expect(a.x).toBe(b.x);
    expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(22);
  });
});

describe('SiteTreeGraph 选择、跳转与画布交互', () => {
  it('单击节点触发 onSelectNode，不触发跳转', async () => {
    await press(byNode('page-home'));
    expect(onSelectNode).toHaveBeenCalledWith('page-home');
    expect(onSelectRule).not.toHaveBeenCalled();
    expect(onJumpToPage).not.toHaveBeenCalled();
  });

  it('单击规则徽章触发 onSelectRule', async () => {
    await press(container.querySelector('[data-rule-id="rule-drawer"]'));
    expect(onSelectRule).toHaveBeenCalledWith('rule-drawer');
    expect(onSelectNode).not.toHaveBeenCalled();
  });

  it('双击页面节点跳回该页面', async () => {
    await act(async () => {
      byNode('page-home')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    expect(onJumpToPage).toHaveBeenCalledWith('home');
  });

  it('双击模组节点带上其 blockId，双击菜单节点定位到子页面', async () => {
    await act(async () => {
      byNode('block-table')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    expect(onJumpToPage).toHaveBeenLastCalledWith('home', 'table-home');

    await act(async () => {
      byNode('nav-home')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });
    expect(onJumpToPage).toHaveBeenLastCalledWith('home');
  });

  it('点击画布空白区域清空选中', async () => {
    await press(container.querySelector('[data-testid="site-tree-graph"]'));
    expect(onSelectNode).toHaveBeenCalledWith(null);
  });

  it('在节点或徽章上起手拖动只平移画布，不会误选中', async () => {
    await press(byNode('page-home'), 60, 40);
    await press(container.querySelector('[data-rule-id="rule-drawer"]'), -30, 50);
    expect(onSelectNode).not.toHaveBeenCalled();
    expect(onSelectRule).not.toHaveBeenCalled();
    const layer = (container.querySelector('[data-testid="site-tree-graph"]') as HTMLElement)
      .firstElementChild as HTMLElement;
    expect(layer.style.transform).toContain('translate(70px, 138px)');
  });

  it('缩放按钮更新缩放比例，重置视图回到 100%', async () => {
    const viewport = container.querySelector('[data-testid="site-tree-graph"]') as HTMLElement;
    expect(viewport.dataset.zoom).toBe('1.00');

    await click(byTitle('放大'));
    expect(Number(viewport.dataset.zoom)).toBeGreaterThan(1);
    expect(container.textContent).toContain('115%');

    await click(byTitle('重置视图'));
    expect(viewport.dataset.zoom).toBe('1.00');
  });

  it('拖拽画布平移节点层', async () => {
    const viewport = container.querySelector('[data-testid="site-tree-graph"]') as HTMLElement;
    const layer = viewport.firstElementChild as HTMLElement;
    expect(layer.style.transform).toContain('translate(40px, 48px)');

    await act(async () => {
      viewport.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 100, clientY: 100 }),
      );
      viewport.dispatchEvent(
        new MouseEvent('pointermove', { bubbles: true, clientX: 160, clientY: 140 }),
      );
      viewport.dispatchEvent(
        new MouseEvent('pointerup', { bubbles: true, clientX: 160, clientY: 140 }),
      );
    });

    expect(layer.style.transform).toContain('translate(100px, 88px)');
  });
});
