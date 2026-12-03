import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, connectWs } from '../api/client';
import type { WsHandlers } from '../api/client';
import { handleRealtimeEvent, hasPendingSave, startRealtimeSync, useEditorStore } from './editorStore';
import { RECONCILE_DELAY_MS } from './editorStore';
import type { PageDocument, ProjectDocument, TypedBlockNode } from '@fk/shared';

vi.mock('../api/client', () => ({
  api: {
    getProject: vi.fn(),
    getPage: vi.fn(),
    savePage: vi.fn(),
  },
  connectWs: vi.fn(),
}));

function makePage(blocks: PageDocument['variants'][number]['blocks'] = []): PageDocument {
  return {
    id: 'p1',
    title: '页面',
    breadcrumb: [],
    activeVariantId: 'v-a',
    variants: [
      { id: 'v-a', name: '方案 A', blocks },
      { id: 'v-b', name: '方案 B', blocks: [] },
    ],
    updatedAt: '2026-12-02T00:00:00.000Z',
  };
}

const blocksOf = () => useEditorStore.getState().currentPage!.variants[0]!.blocks;
const firstProps = () => (blocksOf()[0] as TypedBlockNode<'DataTable'>).props;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

// 推进定时器后让定时器回调里发起的异步链路跑完
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

function sampleProject(): ProjectDocument {
  return {
    name: '费用管理 · 账号归属与分摊',
    pages: [{ id: 'p1', title: '页面', path: 'pages/p1.json' }],
    menu: [],
    updatedAt: '2026-12-02T00:00:00.000Z',
  };
}

function mockSocket(): { handlers: WsHandlers[]; connections: { close: () => void }[] } {
  const handlers: WsHandlers[] = [];
  const connections: { close: () => void }[] = [];
  vi.mocked(connectWs).mockImplementation((next) => {
    handlers.push(next);
    const connection = { close: vi.fn() };
    connections.push(connection);
    return connection;
  });
  return { handlers, connections };
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.clearAllTimers();
  vi.mocked(api.savePage).mockReset().mockResolvedValue(makePage());
  vi.mocked(api.getPage).mockReset();
  vi.mocked(api.getProject).mockReset();
  useEditorStore.setState({
    project: null,
    currentPage: null,
    activeVariantId: null,
    selectedBlockId: null,
    loading: false,
    loadError: null,
    saveStatus: 'idle',
    wsStatus: 'closed',
    past: [],
    future: [],
    htmlBlockVersion: {},
  });
  await useEditorStore.getState().saveNow();
});

describe('editorStore blocks CRUD + history', () => {
  it('starts with an empty editor', () => {
    const s = useEditorStore.getState();
    expect(s.project).toBeNull();
    expect(s.currentPage).toBeNull();
    expect(s.activeVariantId).toBeNull();
    expect(s.selectedBlockId).toBeNull();
    expect(s.past).toEqual([]);
    expect(s.future).toEqual([]);
    expect(s.saveStatus).toBe('idle');
  });

  it('adds, updates and removes blocks with undo/redo', async () => {
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a' });

    const added = useEditorStore.getState().addBlock('DataTable', { index: 0 });
    expect(blocksOf()).toHaveLength(1);
    expect(useEditorStore.getState().selectedBlockId).toBe(added.id);

    useEditorStore.getState().updateBlockProps(added.id, { pageSize: 50 });
    expect(firstProps().pageSize).toBe(50);

    useEditorStore.getState().updateBlockMeta(added.id, { marked: true, hidden: true });
    expect(blocksOf()[0]!.marked).toBe(true);
    expect(blocksOf()[0]!.hidden).toBe(true);

    useEditorStore.getState().undo();
    expect(firstProps().pageSize).toBe(50);
    expect(blocksOf()[0]!.marked).toBeUndefined();
    useEditorStore.getState().undo();
    expect(firstProps().pageSize).toBe(10);
    useEditorStore.getState().undo();
    expect(blocksOf()).toHaveLength(0);
    expect(useEditorStore.getState().past).toHaveLength(0);
    useEditorStore.getState().redo();
    useEditorStore.getState().redo();
    useEditorStore.getState().redo();
    expect(firstProps().pageSize).toBe(50);
    expect(blocksOf()[0]!.marked).toBe(true);
    expect(useEditorStore.getState().future).toHaveLength(0);

    useEditorStore.getState().removeBlock(added.id);
    expect(blocksOf()).toHaveLength(0);
    expect(useEditorStore.getState().selectedBlockId).toBeNull();
  });

  it('moves blocks into and out of a GridContainer and duplicates with fresh ids', () => {
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a' });
    const grid = useEditorStore.getState().addBlock('GridContainer');
    const kpi = useEditorStore.getState().addBlock('KpiGroup');
    const table = useEditorStore.getState().addBlock('DataTable');
    expect(blocksOf().map((b) => b.id)).toEqual([grid.id, kpi.id, table.id]);

    useEditorStore.getState().moveBlock(kpi.id, { parentId: grid.id });
    expect(blocksOf()).toHaveLength(2);
    expect(blocksOf()[0]!.children?.[0]!.id).toBe(kpi.id);

    // 拖进自己的子树必须被忽略
    useEditorStore.getState().moveBlock(grid.id, { parentId: kpi.id });
    expect(blocksOf()[0]!.id).toBe(grid.id);

    useEditorStore.getState().moveBlock(kpi.id, { index: 0 });
    expect(blocksOf().map((b) => b.id)).toEqual([kpi.id, grid.id, table.id]);
    expect(blocksOf()[1]!.children ?? []).toHaveLength(0);

    useEditorStore.getState().duplicateBlock(grid.id);
    const copy = blocksOf()[2]!;
    expect(copy.type).toBe('GridContainer');
    expect(copy.id).not.toBe(grid.id);
    expect(blocksOf().map((b) => b.id)).toEqual([kpi.id, grid.id, copy.id, table.id]);
    expect(useEditorStore.getState().selectedBlockId).toBe(copy.id);
  });

  it('edits only the active variant and clears history on variant switch', () => {
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-b' });
    useEditorStore.getState().addBlock('FilterBar');
    expect(useEditorStore.getState().currentPage!.variants[1]!.blocks).toHaveLength(1);
    expect(useEditorStore.getState().currentPage!.variants[0]!.blocks).toHaveLength(0);

    useEditorStore.getState().setActiveVariant('v-a');
    expect(useEditorStore.getState().past).toHaveLength(0);
    useEditorStore.getState().setActiveVariant('missing');
    expect(useEditorStore.getState().activeVariantId).toBe('v-a');
  });

  it('setPrimaryVariant persists the main variant into the page document', () => {
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a' });
    useEditorStore.getState().setPrimaryVariant('v-b');
    expect(useEditorStore.getState().currentPage!.activeVariantId).toBe('v-b');
    expect(useEditorStore.getState().activeVariantId).toBe('v-b');
  });
});

describe('editorStore autosave', () => {
  it('debounces saves and flushes on saveNow', async () => {
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a' });
    useEditorStore.getState().addBlock('PageHeader');
    useEditorStore.getState().addBlock('StatusTabs');
    expect(hasPendingSave()).toBe(true);
    expect(api.savePage).not.toHaveBeenCalled();

    await useEditorStore.getState().saveNow();
    expect(api.savePage).toHaveBeenCalledTimes(1);
    expect(hasPendingSave()).toBe(false);
    expect(useEditorStore.getState().saveStatus).toBe('saved');

    await useEditorStore.getState().saveNow();
    expect(api.savePage).toHaveBeenCalledTimes(1);
  });

  it('marks saveStatus error when the server rejects', async () => {
    vi.mocked(api.savePage).mockRejectedValueOnce(new Error('boom'));
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a' });
    useEditorStore.getState().addBlock('PageHeader');
    await useEditorStore.getState().saveNow();
    expect(useEditorStore.getState().saveStatus).toBe('error');
  });
});

describe('realtime events', () => {
  it('ignores page:changed for other pages or while a local save is pending', async () => {
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a' });
    await handleRealtimeEvent({ type: 'page:changed', pageId: 'other', timestamp: 1 });
    expect(api.getPage).not.toHaveBeenCalled();

    useEditorStore.getState().addBlock('PageHeader');
    await handleRealtimeEvent({ type: 'page:changed', pageId: 'p1', timestamp: 2 });
    expect(api.getPage).not.toHaveBeenCalled();
    await useEditorStore.getState().saveNow();
  });

  it('applies a remote page when idle and bumps html-block versions', async () => {
    const remote = makePage();
    remote.variants[0]!.blocks = [];
    remote.title = '被 Agent 改过的标题';
    vi.mocked(api.getPage).mockResolvedValueOnce(remote);
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a', past: [] });
    vi.advanceTimersByTime(1000);

    await handleRealtimeEvent({ type: 'page:changed', pageId: 'p1', timestamp: 3 });
    expect(useEditorStore.getState().currentPage?.title).toBe('被 Agent 改过的标题');
    expect(useEditorStore.getState().past).toHaveLength(0);
    expect(useEditorStore.getState().activeVariantId).toBe('v-a');

    await handleRealtimeEvent({ type: 'html-block:changed', filename: 'custom-banner.html', timestamp: 4 });
    expect(useEditorStore.getState().htmlBlockVersion['custom-banner.html']).toBe(1);
  });

  it('keeps undo history when the broadcast is just the echo of our own save', async () => {
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a' });
    useEditorStore.getState().addBlock('PageHeader');
    await useEditorStore.getState().saveNow();
    const local = useEditorStore.getState().currentPage!;
    expect(useEditorStore.getState().past).toHaveLength(1);
    vi.advanceTimersByTime(1000);

    vi.mocked(api.getPage).mockResolvedValueOnce(JSON.parse(JSON.stringify(local)) as PageDocument);
    await handleRealtimeEvent({ type: 'page:changed', pageId: 'p1', timestamp: 5 });

    expect(useEditorStore.getState().currentPage).toBe(local);
    expect(useEditorStore.getState().past).toHaveLength(1);
  });

  it('defers a remote event that lands mid-save instead of reverting local edits', async () => {
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a' });
    const slow = deferred<PageDocument>();
    vi.mocked(api.savePage).mockReturnValueOnce(slow.promise);
    useEditorStore.getState().addBlock('PageHeader');
    const saving = useEditorStore.getState().saveNow();

    vi.mocked(api.getPage).mockResolvedValueOnce(makePage());
    await handleRealtimeEvent({ type: 'page:changed', pageId: 'p1', timestamp: 6 });

    expect(api.getPage).not.toHaveBeenCalled();
    expect(blocksOf()).toHaveLength(1);
    slow.resolve(makePage());
    expect(await saving).toBe(true);
  });

  it('applies a real external change once the local save has landed', async () => {
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a' });
    useEditorStore.getState().addBlock('PageHeader');
    const remote = makePage(useEditorStore.getState().currentPage!.variants[0]!.blocks);
    remote.title = '被 Agent 改过的标题';
    vi.mocked(api.getPage).mockResolvedValue(remote);

    await handleRealtimeEvent({ type: 'page:changed', pageId: 'p1', timestamp: 7 });
    expect(useEditorStore.getState().currentPage?.title).toBe('页面');

    await useEditorStore.getState().saveNow();
    expect(useEditorStore.getState().currentPage?.title).toBe('页面');
    await vi.advanceTimersByTimeAsync(RECONCILE_DELAY_MS);
    await settle();

    expect(useEditorStore.getState().currentPage?.title).toBe('被 Agent 改过的标题');
  });

  it('resyncs after a reconnect and retries edits made while disconnected', async () => {
    const { handlers } = mockSocket();
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a', project: sampleProject() });
    const stop = startRealtimeSync();

    handlers[0]!.onStatus?.('open');
    expect(api.getProject).not.toHaveBeenCalled();

    vi.mocked(api.getProject).mockResolvedValue(sampleProject());
    vi.mocked(api.getPage).mockResolvedValue({ ...makePage(), title: '断线期间 Agent 改的标题' });
    handlers[0]!.onStatus?.('closed');
    useEditorStore.getState().addBlock('PageHeader');
    handlers[0]!.onStatus?.('open');
    await vi.waitFor(() => expect(useEditorStore.getState().currentPage?.title).toBe('断线期间 Agent 改的标题'));

    expect(api.savePage).toHaveBeenCalledTimes(1);
    expect(api.getProject).toHaveBeenCalledTimes(1);
    expect(api.getPage).toHaveBeenCalledWith('p1');
    stop();
  });

  it('flushes pending edits when the page is hidden or closed', async () => {
    mockSocket();
    const stop = startRealtimeSync();
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a' });
    useEditorStore.getState().addBlock('PageHeader');

    window.dispatchEvent(new Event('pagehide'));

    expect(api.savePage).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.savePage).mock.calls[0]![2]).toMatchObject({ keepalive: true });
    stop();
  });

  it('keeps the socket alive until every holder has released it', async () => {
    const { handlers, connections } = mockSocket();
    const releaseBootstrap = startRealtimeSync();
    const releaseEffect = startRealtimeSync();
    releaseEffect();

    expect(connections).toHaveLength(1);
    expect(connections[0]!.close).not.toHaveBeenCalled();
    expect(useEditorStore.getState().wsStatus).toBe('closed');
    expect(handlers).toHaveLength(1);

    const releaseRemount = startRealtimeSync();
    releaseRemount();
    releaseBootstrap();
    expect(connections[0]!.close).toHaveBeenCalledTimes(1);

    const releaseRestart = startRealtimeSync();
    expect(connections).toHaveLength(2);
    handlers[1]!.onStatus?.('open');
    expect(useEditorStore.getState().wsStatus).toBe('open');
    releaseRestart();
    expect(connections[1]!.close).toHaveBeenCalledTimes(1);
  });
});

describe('editorStore save pipeline', () => {
  it('saveNow waits for an in-flight save and then persists the newest state', async () => {
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a' });
    const slow = deferred<PageDocument>();
    vi.mocked(api.savePage).mockReturnValueOnce(slow.promise);
    useEditorStore.getState().addBlock('PageHeader');
    const autosave = useEditorStore.getState().saveNow();
    useEditorStore.getState().addBlock('StatusTabs');
    const flushed = useEditorStore.getState().saveNow();

    expect(api.savePage).toHaveBeenCalledTimes(1);
    slow.resolve(makePage());
    expect(await autosave).toBe(true);
    expect(await flushed).toBe(true);
    expect(api.savePage).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.savePage).mock.calls[1]![1].variants[0]!.blocks).toHaveLength(2);
    expect(hasPendingSave()).toBe(false);
  });

  it('keeps a failed save pending and retries it on the next flush', async () => {
    vi.mocked(api.savePage).mockRejectedValueOnce(new Error('server down'));
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a' });
    useEditorStore.getState().addBlock('PageHeader');

    expect(await useEditorStore.getState().saveNow()).toBe(false);
    expect(useEditorStore.getState().saveStatus).toBe('error');
    expect(hasPendingSave()).toBe(true);

    expect(await useEditorStore.getState().saveNow()).toBe(true);
    expect(api.savePage).toHaveBeenCalledTimes(2);
    expect(hasPendingSave()).toBe(false);
  });

  it('does not leave the page until pending changes are safely stored', async () => {
    vi.mocked(api.savePage).mockRejectedValueOnce(new Error('server down'));
    vi.mocked(api.getPage).mockResolvedValue({ ...makePage(), id: 'p2' });
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a' });
    useEditorStore.getState().addBlock('PageHeader');

    await useEditorStore.getState().loadPage('p2');
    expect(useEditorStore.getState().currentPage?.id).toBe('p1');
    expect(blocksOf()).toHaveLength(1);

    await useEditorStore.getState().loadPage('p2');
    expect(useEditorStore.getState().currentPage?.id).toBe('p2');
  });

  it('flushes the edits of the page being left before switching', async () => {
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a' });
    useEditorStore.getState().addBlock('PageHeader');
    vi.mocked(api.getPage).mockResolvedValueOnce({ ...makePage(), id: 'p2' });

    await useEditorStore.getState().loadPage('p2');

    expect(api.savePage).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.savePage).mock.calls[0]![0]).toBe('p1');
    expect(useEditorStore.getState().currentPage?.id).toBe('p2');
  });

  it('ignores a stale page response that arrives after a newer switch', async () => {
    useEditorStore.setState({ currentPage: makePage(), activeVariantId: 'v-a' });
    const slow = deferred<PageDocument>();
    vi.mocked(api.getPage)
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce({ ...makePage(), id: 'new' });

    const stale = useEditorStore.getState().loadPage('slow');
    await useEditorStore.getState().loadPage('new');
    slow.resolve({ ...makePage(), id: 'slow' });
    await stale;

    expect(useEditorStore.getState().currentPage?.id).toBe('new');
  });
});
