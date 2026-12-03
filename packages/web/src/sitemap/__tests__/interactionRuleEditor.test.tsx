import type { SiteTreeSchema } from '@fk/shared';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findSiteNode, flattenSiteNodes, flushSiteTree, useSiteTreeStore } from '../../store/siteTreeStore';
import { InteractionRuleEditor } from '../InteractionRuleEditor';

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
            id: 'nav-1',
            kind: 'nav',
            label: '费用管理',
            refId: 'nav-1',
            children: [
              {
                id: 'page-1',
                kind: 'page',
                label: '账号归属与分摊',
                refId: 'account-claim',
                children: [
                  { id: 'tab-1', kind: 'tab', label: '全部', refId: 'tab-all' },
                  { id: 'block-1', kind: 'block', label: '明细表格', refId: 'claim-table' },
                  { id: 'overlay-1', kind: 'overlay', label: '编辑抽屉', refId: 'claim-drawer' },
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
        sourceNodeId: 'nav-1',
        trigger: 'click',
        action: 'navigate-page',
        targetNodeId: 'page-1',
        payload: { pageId: 'account-claim' },
      },
    ],
  };
}

function setNativeInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
}

function setNativeSelectValue(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  setter?.call(select, value);
}

let container: HTMLDivElement;
let root: Root;
let onClose: () => void;
let onJumpToPage: (pageId: string, blockId?: string) => void;

function byTestId<T extends HTMLElement = HTMLElement>(testId: string): T {
  const element = container.querySelector(`[data-testid="${testId}"]`);
  if (!element) throw new Error(`missing testid: ${testId}`);
  return element as T;
}

async function clickTestId(testId: string) {
  await act(async () => {
    byTestId(testId).click();
  });
}

async function typeInput(testId: string, value: string) {
  await act(async () => {
    const input = byTestId<HTMLInputElement>(testId);
    setNativeInputValue(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function chooseSelect(testId: string, value: string) {
  await act(async () => {
    const select = byTestId<HTMLSelectElement>(testId);
    setNativeSelectValue(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

async function renderEditor() {
  await act(async () => {
    root.render(<InteractionRuleEditor open onClose={onClose} onJumpToPage={onJumpToPage} />);
  });
}

beforeEach(async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, status: 200, statusText: '', json: async () => ({}) }) as unknown as Response),
  );
  onClose = vi.fn<() => void>();
  onJumpToPage = vi.fn<(pageId: string, blockId?: string) => void>();
  useSiteTreeStore.setState({
    siteTree: sampleTree(),
    selectedNodeId: 'page-1',
    selectedRuleId: null,
    loading: false,
    loadError: null,
    saveStatus: 'idle',
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await renderEditor();
});

afterEach(async () => {
  await flushSiteTree();
  await act(async () => {
    root.unmount();
  });
  container.remove();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('InteractionRuleEditor 节点编辑', () => {
  it('展示选中节点信息与从根到节点的路径', () => {
    expect(byTestId<HTMLInputElement>('node-label').value).toBe('账号归属与分摊');
    expect(container.textContent).toContain('费用管理原型 / 费用管理 / 账号归属与分摊');
  });

  it('修改节点名称写回 store，且不会打断子节点名称输入', async () => {
    await typeInput('child-label', '待确认分摊');
    await typeInput('node-label', '账号归属与分摊 v2');

    expect(findSiteNode(useSiteTreeStore.getState().siteTree.nodes, 'page-1')!.label).toBe(
      '账号归属与分摊 v2',
    );
    expect(byTestId<HTMLInputElement>('child-label').value).toBe('待确认分摊');
  });

  it('新增子节点后自动选中，并可在面板继续编辑', async () => {
    await chooseSelect('child-kind', 'block');
    await typeInput('child-label', '导出按钮');
    await clickTestId('add-child');

    const state = useSiteTreeStore.getState();
    const added = state.selectedNodeId ? findSiteNode(state.siteTree.nodes, state.selectedNodeId) : undefined;
    expect(added?.kind).toBe('block');
    expect(added?.label).toBe('导出按钮');
    expect(added?.id).not.toBe('page-1');
    expect(byTestId<HTMLInputElement>('node-label').value).toBe('导出按钮');
  });

  it('未选中节点时可以新增根节点', async () => {
    await act(async () => {
      useSiteTreeStore.setState({ selectedNodeId: null, selectedRuleId: null });
    });
    expect(container.textContent).toContain('在左侧图谱中点击节点');

    await typeInput('root-label', '第二应用');
    await clickTestId('add-root');

    const state = useSiteTreeStore.getState();
    expect(state.siteTree.nodes).toHaveLength(2);
    const added = state.selectedNodeId ? findSiteNode(state.siteTree.nodes, state.selectedNodeId) : undefined;
    expect(added).toMatchObject({ kind: 'app', label: '第二应用' });
  });
});

describe('InteractionRuleEditor 交互规则编辑', () => {
  it('新增规则后可改触发方式、动作、目标并自动补载荷', async () => {
    await clickTestId('add-rule');
    const created = useSiteTreeStore.getState().siteTree.interactions.at(-1)!;
    expect(created.sourceNodeId).toBe('page-1');
    expect(useSiteTreeStore.getState().selectedRuleId).toBe(created.id);

    await chooseSelect('rule-action', 'open-modal');
    expect(byTestId('rule-payload-modalBlockId')).not.toBeNull();

    await chooseSelect('rule-target', 'overlay-1');
    let rule = useSiteTreeStore.getState().siteTree.interactions.find((item) => item.id === created.id)!;
    expect(rule.targetNodeId).toBe('overlay-1');
    expect(rule.payload).toEqual({ modalBlockId: 'claim-drawer' });

    await chooseSelect('rule-trigger', 'hover');
    await typeInput('rule-payload-note', '点击行打开抽屉');
    rule = useSiteTreeStore.getState().siteTree.interactions.find((item) => item.id === created.id)!;
    expect(rule.trigger).toBe('hover');
    expect(rule.action).toBe('open-modal');
    expect(rule.payload).toEqual({ modalBlockId: 'claim-drawer', note: '点击行打开抽屉' });
  });

  it('切换动作时清理不再适用的旧载荷字段', async () => {
    await clickTestId('add-rule');
    const created = useSiteTreeStore.getState().siteTree.interactions.at(-1)!;
    await chooseSelect('rule-action', 'open-drawer');
    await chooseSelect('rule-target', 'overlay-1');
    await typeInput('rule-payload-drawerBlockId', 'custom-drawer');

    await chooseSelect('rule-action', 'download-excel');
    expect(byTestId('rule-payload-fileName')).not.toBeNull();
    const rule = useSiteTreeStore.getState().siteTree.interactions.find((item) => item.id === created.id)!;
    expect(rule.payload?.drawerBlockId).toBeUndefined();

    await typeInput('rule-payload-fileName', '分摊明细.xlsx');
    const saved = useSiteTreeStore.getState().siteTree.interactions.find((item) => item.id === created.id)!;
    expect(saved.action).toBe('download-excel');
    expect(saved.payload?.fileName).toBe('分摊明细.xlsx');
  });

  it('删除规则后列表与选中态同步清空', async () => {
    await clickTestId('add-rule');
    await clickTestId('delete-rule');
    expect(useSiteTreeStore.getState().siteTree.interactions).toHaveLength(1);
    expect(useSiteTreeStore.getState().selectedRuleId).toBeNull();
    expect(container.querySelector('[data-testid="rule-action"]')).toBeNull();
  });
});

describe('InteractionRuleEditor 删除与跳转', () => {
  it('删除节点需要二次确认，删除后级联清理子节点与规则', async () => {
    await clickTestId('delete-node');
    expect(findSiteNode(useSiteTreeStore.getState().siteTree.nodes, 'page-1')).toBeDefined();
    expect(byTestId('delete-node').textContent).toContain('确认删除');

    await clickTestId('delete-node');
    const state = useSiteTreeStore.getState();
    expect(findSiteNode(state.siteTree.nodes, 'page-1')).toBeUndefined();
    expect(flattenSiteNodes(state.siteTree.nodes).map((entry) => entry.node.id)).toEqual(['app', 'nav-1']);
    expect(state.siteTree.interactions).toHaveLength(0);
    expect(state.selectedNodeId).toBeNull();
    expect(container.textContent).toContain('在左侧图谱中点击节点');
  });

  it('页面节点跳回画布只带 pageId，模组节点额外带 blockId', async () => {
    await clickTestId('jump-to-page');
    expect(onJumpToPage).toHaveBeenLastCalledWith('account-claim');

    await act(async () => {
      useSiteTreeStore.setState({ selectedNodeId: 'block-1', selectedRuleId: null });
    });
    await clickTestId('jump-to-page');
    expect(onJumpToPage).toHaveBeenLastCalledWith('account-claim', 'claim-table');
  });

  it('关闭按钮回调 onClose', async () => {
    const closeButton = Array.from(container.querySelectorAll('button')).find(
      (button) => button.title === '关闭面板',
    );
    await act(async () => {
      closeButton?.click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
