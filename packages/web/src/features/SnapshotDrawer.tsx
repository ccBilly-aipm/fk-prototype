import { useCallback, useEffect, useRef, useState } from 'react';
import type { SnapshotMeta } from '@fk/shared';
import { Check, Loader2, RotateCcw, X } from 'lucide-react';
import { api } from '../api/client';
import { useEditorStore } from '../store/editorStore';

export type SnapshotDrawerMode = 'save' | 'history';

export interface SnapshotDrawerProps {
  open: boolean;
  mode: SnapshotDrawerMode;
  onClose: () => void;
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('zh-CN', { hour12: false });
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function SnapshotDrawer({ open, mode, onClose }: SnapshotDrawerProps) {
  const pageId = useEditorStore((s) => s.currentPage?.id ?? null);
  const pageTitle = useEditorStore((s) => s.currentPage?.title ?? '');
  const [note, setNote] = useState('');
  const [snapshots, setSnapshots] = useState<SnapshotMeta[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [refreshTicket, setRefreshTicket] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open || !pageId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .listSnapshots(pageId)
      .then((list) => {
        if (!cancelled) setSnapshots(list);
      })
      .catch((err) => {
        if (!cancelled) setError(`快照列表加载失败：${messageOf(err)}`);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, pageId, refreshTicket]);

  useEffect(() => {
    if (!open) return;
    setNote('');
    setFlash(null);
    setError(null);
    if (mode !== 'save') return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [open, mode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const flushPendingEdits = useCallback(async (abortMessage: string): Promise<boolean> => {
    const saved = await useEditorStore.getState().saveNow();
    if (!saved) {
      setError(abortMessage);
      return false;
    }
    return true;
  }, []);

  const saveSnapshot = useCallback(async () => {
    if (!pageId || saving) return;
    const trimmed = note.trim();
    const fallbackName = `快照 ${new Date().toLocaleString('zh-CN', { hour12: false })}`;
    setSaving(true);
    setError(null);
    setFlash(null);
    try {
      if (!(await flushPendingEdits('当前编辑内容保存失败，已中止保存快照'))) return;
      await api.saveSnapshot(pageId, { name: trimmed || fallbackName, note: trimmed || undefined });
      setNote('');
      setFlash('快照已保存');
      setRefreshTicket((value) => value + 1);
    } catch (err) {
      setError(`保存失败：${messageOf(err)}`);
    } finally {
      setSaving(false);
    }
  }, [flushPendingEdits, note, pageId, saving]);

  const restoreSnapshot = useCallback(
    async (snapshotId: string) => {
      if (!pageId || restoringId) return;
      setRestoringId(snapshotId);
      setError(null);
      setFlash(null);
      try {
        if (!(await flushPendingEdits('当前编辑内容保存失败，已中止恢复快照'))) return;
        const doc = await api.restoreSnapshot(pageId, snapshotId);
        useEditorStore.getState().applyRemotePage(doc);
        onClose();
      } catch (err) {
        setError(`恢复失败：${messageOf(err)}`);
      } finally {
        setRestoringId(null);
      }
    },
    [flushPendingEdits, onClose, pageId, restoringId],
  );

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/20" onClick={onClose} />
      <aside className="relative flex h-full w-[380px] flex-col border-l border-line bg-white shadow-2xl">
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-line px-4">
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-ink">历史快照</div>
            <div className="truncate text-[12px] text-ink-4">{pageTitle || '未选择页面'}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            title="关闭"
            className="flex h-7 w-7 items-center justify-center rounded-md text-ink-3 hover:bg-fill"
          >
            <X size={16} />
          </button>
        </header>

        <section className="shrink-0 border-b border-fill px-4 py-3">
          <label className="mb-1.5 block text-[12px] font-medium text-ink-3" htmlFor="snapshot-note">
            快照备注
          </label>
          <div className="flex items-center gap-2">
            <input
              id="snapshot-note"
              ref={inputRef}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void saveSnapshot();
              }}
              placeholder="例如：表头紧凑版，已补充分摊规则列"
              className="h-8 min-w-0 flex-1 rounded-md border border-line px-2.5 text-[13px] text-ink outline-none placeholder:text-placeholder focus:border-brand"
            />
            <button
              type="button"
              onClick={() => void saveSnapshot()}
              disabled={saving || !pageId}
              className="flex h-8 shrink-0 items-center gap-1 rounded-md bg-brand px-3 text-[12px] font-medium text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:bg-brand-disabled"
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
              保存快照
            </button>
          </div>
          {flash && <div className="mt-2 text-[12px] text-success">{flash}</div>}
          {error && <div className="mt-2 text-[12px] text-danger">{error}</div>}
        </section>

        <section className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <div className="mb-2 flex items-center justify-between text-[12px] text-ink-4">
            <span>快照记录</span>
            <span>{snapshots.length} 条</span>
          </div>
          {loading && (
            <div className="flex items-center gap-2 py-6 text-[12px] text-ink-4">
              <Loader2 size={14} className="animate-spin" /> 正在读取快照…
            </div>
          )}
          {!loading && snapshots.length === 0 && (
            <div className="rounded-lg border border-dashed border-line px-3 py-8 text-center text-[12px] text-ink-4">
              还没有快照，输入备注后保存一份当前方案。
            </div>
          )}
          <ul className="flex flex-col gap-2">
            {snapshots.map((snapshot) => (
              <li
                key={snapshot.id}
                className="group flex items-start justify-between gap-3 rounded-lg border border-fill px-3 py-2.5 hover:border-line hover:bg-fill-faint"
              >
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium text-ink">{snapshot.name}</div>
                  {snapshot.note && snapshot.note !== snapshot.name && (
                    <div className="mt-0.5 truncate text-[12px] text-ink-3">{snapshot.note}</div>
                  )}
                  <div className="mt-1 text-[11px] text-ink-4">{formatTime(snapshot.createdAt)}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void restoreSnapshot(snapshot.id)}
                  disabled={restoringId !== null}
                  className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-line px-2 text-[12px] text-ink hover:border-brand hover:text-brand disabled:cursor-not-allowed disabled:text-ink-disabled"
                >
                  {restoringId === snapshot.id ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <RotateCcw size={12} />
                  )}
                  恢复
                </button>
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}

export default SnapshotDrawer;
