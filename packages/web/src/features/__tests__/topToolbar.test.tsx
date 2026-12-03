import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { PageDocument, ProjectDocument } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useEditorStore } from '../../store/editorStore';
import { useUiStore } from '../../store/uiStore';
import { TopToolbar } from '../TopToolbar';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const project: ProjectDocument = {
  name: '费用管理 · 账号归属与分摊',
  pages: [
    { id: 'account-claim', title: '账号归属与分摊', path: 'pages/account-claim.json' },
    { id: 'account-control', title: '账号归属管控', path: 'pages/account-control.json' },
  ],
  menu: [],
  updatedAt: '2026-12-02T00:00:00.000Z',
};

function makePage(): PageDocument {
  return {
    id: 'account-claim',
    title: '账号归属与分摊',
    breadcrumb: ['费用管理', '账号归属与分摊'],
    activeVariantId: 'v-a',
    variants: [{ id: 'v-a', name: '方案 A（账号明细视角）', blocks: [] }],
    updatedAt: '2026-12-02T00:00:00.000Z',
  };
}

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  useEditorStore.setState({
    project,
    currentPage: makePage(),
    activeVariantId: 'v-a',
    selectedBlockId: null,
    saveStatus: 'idle',
    wsStatus: 'open',
    past: [],
    future: [],
  });
  useUiStore.setState({ compareMode: false, previewMode: false, showMarks: true, viewportWidth: 1440 });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root.render(<TopToolbar onOpenSnapshots={() => undefined} />);
  });
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  document.body.innerHTML = '';
});

describe('TopToolbar 下拉菜单', () => {
  it('顶栏不再使用 overflow-hidden，避免裁切绝对定位菜单', () => {
    const header = container.querySelector('header');
    expect(header).not.toBeNull();
    expect(header!.className).not.toContain('overflow-hidden');
  });

  it('点击「切换页面」渲染出完整页面下拉菜单', async () => {
    const trigger = container.querySelector<HTMLButtonElement>('header button[title="切换页面"]');
    expect(trigger).not.toBeNull();
    await act(async () => {
      trigger!.click();
    });
    const menu = container.querySelector('header div.absolute');
    expect(menu).not.toBeNull();
    const labels = [...menu!.querySelectorAll('button')].map((button) => button.textContent?.trim());
    expect(labels).toContain('账号归属管控');
  });
});
