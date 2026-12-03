import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { ReverseImportPreview } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import { ReverseImportDialog } from './ReverseImportDialog';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sample: ReverseImportPreview = {
  revision: 'full',
  pages: [
    { index: 0, pageId: 'overview', title: '运营概览', action: 'create',
      blocks: [{ id: 'heading', type: 'PageHeader', fallback: false, depth: 0 }] },
    { index: 1, pageId: 'detail', title: '运营明细', action: 'create',
      blocks: [{ id: 'extra', type: 'FreeHtmlBlock', fallback: true, depth: 0 }] },
  ],
  shell: { settings: ['顶栏'], headerTitle: '运营工作台', menus: [] },
  interactionCount: 1,
  skippedInteractions: 0,
  removedTreeNodes: 0,
  removedInteractionRules: 0,
  skippedUnselectedMenuItems: 0,
  skippedUnselectedBindings: 0,
};

let host: HTMLElement;
let root: Root;
const onBeforeRequest = vi.fn(async () => {});
const onImported = vi.fn(async () => {});
const onClose = vi.fn();

function button(label: string): HTMLButtonElement {
  return [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)!;
}

async function change(select: HTMLSelectElement, value: string) {
  await act(async () => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

beforeEach(async () => {
  vi.stubGlobal('HTMLDialogElement', window.HTMLDialogElement);
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true, value(this: HTMLDialogElement) { this.open = true; },
  });
  onBeforeRequest.mockClear();
  onImported.mockClear();
  onClose.mockClear();
  vi.spyOn(api, 'listReverseImportSources').mockResolvedValue(['sample.json']);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(
    <ReverseImportDialog onClose={onClose} onImported={onImported} onBeforeRequest={onBeforeRequest} />,
  ));
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ReverseImportDialog', () => {
  it('previews native and HTML blocks, rechecks selected pages, and confirms the reviewed plan', async () => {
    const preview = vi.spyOn(api, 'previewReverseImport').mockResolvedValueOnce(sample).mockResolvedValueOnce({ ...sample, revision: 'partial' });
    const result = { pages: [], shellUpdated: true, configBackups: [] };
    const commit = vi.spyOn(api, 'commitReverseImport').mockResolvedValue(result);
    await change(host.querySelector('select')!, 'sample.json');
    await act(async () => button('预览导入').click());
    expect(host.textContent).toContain('运营工作台');
    expect(host.textContent).toContain('标准积木');
    expect(host.textContent).toContain('自由 HTML');
    await act(async () => host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1]!.click());
    expect(preview).toHaveBeenLastCalledWith({ source: { file: 'sample.json' }, mode: 'append', selected: [0] });
    await change(host.querySelectorAll('select')[2]!, 'compare');
    await act(async () => button('导入 1 个页面').click());
    expect(onBeforeRequest).toHaveBeenCalledTimes(2);
    expect(commit).toHaveBeenCalledWith({
      source: { file: 'sample.json' }, mode: 'append', selected: [0], revision: 'partial', deriveVariant: true,
    });
    expect(onImported).toHaveBeenCalledWith(result, 'compare');
  });

  it('reports an outdated confirmation and leaves the preview available', async () => {
    vi.spyOn(api, 'previewReverseImport').mockResolvedValue(sample);
    vi.spyOn(api, 'commitReverseImport').mockRejectedValue(new Error('工作区已变化，请重新预览'));
    await change(host.querySelector('select')!, 'sample.json');
    await act(async () => button('预览导入').click());
    await act(async () => button('导入 2 个页面').click());
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('请重新预览');
    expect(button('重新预览')).toBeDefined();
    expect(onImported).not.toHaveBeenCalled();
  });

  it('shows removal counts before confirmation and hides them when both are zero', async () => {
    vi.spyOn(api, 'previewReverseImport').mockResolvedValueOnce({
      ...sample, removedTreeNodes: 2, removedInteractionRules: 1,
    }).mockResolvedValueOnce(sample);
    await change(host.querySelector('select')!, 'sample.json');
    await act(async () => button('预览导入').click());
    expect(host.textContent).toContain('将移除 2 个无法映射到新页面的树节点、1 条交互规则');
    await act(async () => button('重新预览').click());
    expect(host.textContent).not.toContain('无法映射到新页面的树节点');
  });

  it('shows config backup paths before opening the imported page', async () => {
    vi.spyOn(api, 'previewReverseImport').mockResolvedValue(sample);
    const result = { pages: [], shellUpdated: true, configBackups: [
      '.fk-backups/reverse-import/20261203-120000-abcdefgh/site-tree.json',
      '.fk-backups/reverse-import/20261203-120000-abcdefgh/app-shell.json',
    ] };
    const commit = vi.spyOn(api, 'commitReverseImport').mockResolvedValue(result);
    await change(host.querySelector('select')!, 'sample.json');
    await act(async () => button('预览导入').click());
    await act(async () => button('导入 2 个页面').click());
    for (const backup of result.configBackups) expect(host.textContent).toContain(backup);
    expect(onImported).not.toHaveBeenCalled();
    await act(async () => button('完成').click());
    expect(commit).toHaveBeenCalledOnce();
    expect(onImported).toHaveBeenCalledWith(result, 'canvas');
  });

  it('shows skipped menu and binding counts only for a partial selection', async () => {
    vi.spyOn(api, 'previewReverseImport').mockResolvedValueOnce(sample).mockResolvedValueOnce({
      ...sample, skippedUnselectedMenuItems: 1, skippedUnselectedBindings: 2,
    }).mockResolvedValueOnce(sample);
    await change(host.querySelector('select')!, 'sample.json');
    await act(async () => button('预览导入').click());
    expect(host.textContent).not.toContain('指向未勾选页面');
    const detail = host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1]!;
    await act(async () => detail.click());
    expect(host.textContent).toContain('将跳过指向未勾选页面的 1 个菜单项、2 个交互绑定');
    await act(async () => detail.click());
    expect(host.textContent).not.toContain('指向未勾选页面');
  });
});
