import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { PageDocument, SnapshotMeta } from '@fk/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../api/client';
import { useEditorStore } from '../../store/editorStore';
import { SnapshotDrawer } from '../SnapshotDrawer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const originalSaveNow = useEditorStore.getState().saveNow;

function makePage(): PageDocument {
  return {
    id: 'account-claim',
    title: '账号归属与分摊',
    breadcrumb: ['费用管理', '账号归属与分摊'],
    activeVariantId: 'v-a',
    variants: [{ id: 'v-a', name: '方案 A', blocks: [] }],
    updatedAt: '2026-12-02T00:00:00.000Z',
  };
}

const snapshot: SnapshotMeta = {
  id: 'snap-1',
  pageId: 'account-claim',
  name: '表头紧凑版',
  note: '表头紧凑版',
  createdAt: '2026-12-02T10:00:00.000Z',
};

let container: HTMLDivElement;
let root: Root;

async function flush(times = 4) {
  for (let index = 0; index < times; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function renderDrawer(mode: 'save' | 'history', onClose: () => void = () => undefined) {
  await act(async () => {
    root.render(<SnapshotDrawer open mode={mode} onClose={onClose} />);
  });
  await flush();
  if (mode === 'save') {
    // 吸收聚焦输入框的 60ms 定时器，避免 act 警告
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 80));
    });
  }
}

function findButton(text: string): HTMLButtonElement {
  const button = [...container.querySelectorAll('button')].find((item) => item.textContent?.includes(text));
  if (!button) throw new Error(`button not found: ${text}`);
  return button;
}

async function setNote(value: string) {
  const input = container.querySelector<HTMLInputElement>('#snapshot-note');
  if (!input) throw new Error('snapshot note input not found');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(async () => {
  useEditorStore.setState({
    currentPage: makePage(),
    activeVariantId: 'v-a',
    saveStatus: 'idle',
    past: [],
    future: [],
  });
  vi.spyOn(api, 'listSnapshots').mockResolvedValue([]);
  vi.spyOn(api, 'saveSnapshot').mockResolvedValue(snapshot);
  vi.spyOn(api, 'restoreSnapshot').mockResolvedValue(makePage());
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  document.body.innerHTML = '';
  useEditorStore.setState({ currentPage: null, activeVariantId: null, saveStatus: 'idle', saveNow: originalSaveNow });
  vi.restoreAllMocks();
});

describe('SnapshotDrawer 保存时序', () => {
  it('前置保存失败时中止保存快照并提示', async () => {
    const saveNow = vi.fn(async () => false);
    useEditorStore.setState({ saveNow });
    await renderDrawer('save');
    await setNote('表头紧凑版');
    await act(async () => {
      findButton('保存快照').click();
    });
    await flush();

    expect(saveNow).toHaveBeenCalledTimes(1);
    expect(api.saveSnapshot).not.toHaveBeenCalled();
    expect(container.textContent).toContain('已中止保存快照');
  });

  it('前置保存失败时中止恢复快照并提示', async () => {
    const saveNow = vi.fn(async () => false);
    useEditorStore.setState({ saveNow });
    vi.mocked(api.listSnapshots).mockResolvedValue([snapshot]);
    const onClose = vi.fn();
    await renderDrawer('history', onClose);
    expect(container.textContent).toContain('表头紧凑版');

    await act(async () => {
      findButton('恢复').click();
    });
    await flush();

    expect(saveNow).toHaveBeenCalledTimes(1);
    expect(api.restoreSnapshot).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(container.textContent).toContain('已中止恢复快照');
  });

  it('前置保存成功后才调用保存接口', async () => {
    const saveNow = vi.fn(async () => true);
    useEditorStore.setState({ saveNow });
    await renderDrawer('save');
    await setNote('表格紧凑版 v1');
    await act(async () => {
      findButton('保存快照').click();
    });
    await flush();

    expect(api.saveSnapshot).toHaveBeenCalledTimes(1);
    expect(saveNow.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(api.saveSnapshot).mock.invocationCallOrder[0]!,
    );
    expect(container.textContent).toContain('快照已保存');
  });
});
