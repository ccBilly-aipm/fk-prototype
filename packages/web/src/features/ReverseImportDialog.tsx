import { useEffect, useRef, useState } from 'react';
import type { ReverseImportMode, ReverseImportPreview, ReverseImportRequest, ReverseImportResult } from '@fk/shared';
import { api } from '../api/client';
import { BLOCK_REGISTRY } from '../blocks/registry';

const fieldClass = 'w-full rounded-md border border-line bg-white px-2.5 py-1.5';
const buttonClass = 'rounded-md border border-line px-3 py-1.5 text-sm hover:bg-fill disabled:opacity-50';
const primaryClass = 'rounded-md bg-brand px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50';

export type AfterImport = 'canvas' | 'marks' | 'compare';

export function ReverseImportDialog({ initialFile = '', onClose, onBeforeRequest, onImported }: {
  initialFile?: string;
  onClose: () => void;
  onBeforeRequest: () => Promise<void>;
  onImported: (result: ReverseImportResult, next: AfterImport) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [sources, setSources] = useState<string[]>([]);
  const [sourceError, setSourceError] = useState('');
  const [file, setFile] = useState(initialFile);
  const [filename, setFilename] = useState('');
  const [text, setText] = useState('');
  const [mode, setMode] = useState<ReverseImportMode>('append');
  const [next, setNext] = useState<AfterImport>('canvas');
  const [preview, setPreview] = useState<ReverseImportPreview>();
  const [selected, setSelected] = useState<number[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [completed, setCompleted] = useState<ReverseImportResult>();

  useEffect(() => {
    dialog.current?.showModal();
    let active = true;
    void api.listReverseImportSources().then(
      (files) => { if (active) setSources(files); },
      (cause: unknown) => { if (active) setSourceError(cause instanceof Error ? cause.message : String(cause)); },
    );
    return () => { active = false; };
  }, []);

  const request: ReverseImportRequest = {
    source: file ? { file } : { text, filename: filename || undefined }, mode, selected,
  };
  const selection = new Set(selected ?? preview?.pages.map((page) => page.index));
  const overwriteCount = preview?.pages.filter((page) => page.action === 'overwrite' && selection.has(page.index)).length ?? 0;

  const resetPreview = () => {
    setPreview(undefined);
    setSelected(undefined);
    setError('');
  };

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try { await action(); } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const loadPreview = (input: ReverseImportRequest, flush = false) => run(async () => {
    if (flush) await onBeforeRequest();
    setPreview(await api.previewReverseImport(input));
    setSelected(input.selected);
    setMode(input.mode);
  });

  const togglePage = (index: number) => {
    if (selection.has(index)) selection.delete(index);
    else selection.add(index);
    void loadPreview({ ...request, selected: [...selection] });
  };

  const upload = (picked?: File) => {
    if (!picked) return;
    void run(async () => {
      if (picked.size > 9 * 1024 * 1024) throw new Error('导入文件超出 9 MB');
      const content = await picked.text();
      resetPreview();
      setFile('');
      setFilename(picked.name);
      setText(content);
    });
  };

  const finish = () => {
    if (completed) void run(() => onImported(completed, next));
    else onClose();
  };

  const commit = () => {
    if (!preview || !selection.size) return;
    void run(async () => {
      await onBeforeRequest();
      const result = await api.commitReverseImport({ ...request, revision: preview.revision, deriveVariant: next === 'compare' });
      if (result.configBackups.length) setCompleted(result);
      else await onImported(result, next);
    });
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby="reverse-import-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) finish(); }}
      className="m-auto max-h-[88vh] w-[min(680px,94vw)] overflow-hidden rounded-xl border border-line bg-white p-0 text-sm text-ink shadow-2xl backdrop:bg-ink/40"
    >
      <fieldset disabled={busy} className="flex max-h-[88vh] min-w-0 flex-col">
        <header className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 id="reverse-import-title" className="text-base font-semibold">逆向导入</h2>
          {!completed && <button type="button" className={buttonClass} onClick={onClose}>取消</button>}
        </header>
        {completed && (
          <div className="min-h-0 space-y-3 overflow-y-auto px-5 py-4">
            <p role="status">已导入 {completed.pages.length} 个页面。配置备份已保存到工作区：</p>
            <ul className="space-y-1 break-all font-mono text-xs text-ink-3">
              {completed.configBackups.map((backup) => <li key={backup}>{backup}</li>)}
            </ul>
          </div>
        )}
        {!completed && <div className="min-h-0 space-y-3 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span>工作区产物（reverse-imports/）</span>
              <select value={file} className={fieldClass} onChange={(event) => { resetPreview(); setFile(event.target.value); }}>
                <option value="">{sources.length ? '选择产物' : '无可选产物'}</option>
                {file && !sources.includes(file) && <option>{file}</option>}
                {sources.map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span>上传 JSON / HTML</span>
              <input type="file" accept=".json,.html,.htm" className={fieldClass}
                onChange={(event) => { upload(event.target.files?.[0]); event.currentTarget.value = ''; }} />
            </label>
          </div>
          {sourceError && <p className="text-xs text-ink-3">工作区文件列表加载失败。仍可粘贴或上传。{sourceError}</p>}
          <label className="block space-y-1">
            <span>{filename ? `导入内容（${filename}）` : '粘贴 JSON / HTML'}</span>
            <textarea value={text} disabled={Boolean(file)} rows={preview ? 2 : 5} className={`${fieldClass} resize-y font-mono text-xs`}
              placeholder={'{"version":1,"pages":[{"id":"overview","title":"概览","blocks":[]}]}'}
              onChange={(event) => { resetPreview(); setText(event.target.value); }} />
          </label>
          <label className="flex items-center gap-3">
            导入方式
            <select className={`${fieldClass} max-w-52`} value={mode} onChange={(event) => {
              const value = event.target.value as ReverseImportMode;
              if (preview) void loadPreview({ ...request, mode: value });
              else setMode(value);
            }}>
              <option value="append">追加为新页面</option>
              <option value="overwrite">覆盖同 ID 页面</option>
            </select>
          </label>
          {preview && (
            <>
              <section aria-label="壳层与联动" className="space-y-1 rounded-md bg-fill-faint px-3 py-2">
                <h3 className="font-medium">壳层与联动</h3>
                <p className="text-xs text-ink-3">{preview.shell.settings.length ? preview.shell.settings.join('、') : '沿用工作区壳层'}
                  {preview.shell.headerTitle ? ` · ${preview.shell.headerTitle}` : ''}</p>
                {preview.shell.menus.length > 0 && (
                  <ul className="text-xs text-ink-3">
                    {preview.shell.menus.map((item, index) => <li key={index}>{item.label} → {item.pageId}</li>)}
                  </ul>
                )}
                <p className="text-xs text-ink-3">导入 {preview.interactionCount} 条交互规则
                  {preview.skippedInteractions ? `，跳过 ${preview.skippedInteractions} 条缺少端点的规则` : ''}</p>
                {(preview.removedTreeNodes > 0 || preview.removedInteractionRules > 0) && (
                  <p className="text-xs text-danger">
                    将移除 {preview.removedTreeNodes} 个无法映射到新页面的树节点、{preview.removedInteractionRules} 条交互规则
                  </p>
                )}
                {selection.size < preview.pages.length &&
                  (preview.skippedUnselectedMenuItems > 0 || preview.skippedUnselectedBindings > 0) && (
                    <p className="text-xs text-danger">
                      将跳过指向未勾选页面的 {preview.skippedUnselectedMenuItems} 个菜单项、{preview.skippedUnselectedBindings} 个交互绑定
                    </p>
                  )}
              </section>
              <section aria-label="导入页面" className="space-y-2">
                {preview.pages.map((page) => (
                  <article key={page.index} className="rounded-md border border-line px-3 py-2">
                    <label className="flex flex-wrap items-center gap-2">
                      <input type="checkbox" checked={selection.has(page.index)} onChange={() => togglePage(page.index)} />
                      <strong>{page.title}</strong>
                      <span className={page.action === 'overwrite' ? 'text-danger' : 'text-brand'}>
                        {page.action === 'overwrite' ? '覆盖' : '新增'}
                      </span>
                      <span className="text-xs text-ink-3">{page.pageId}</span>
                    </label>
                    <ul className="mt-1 space-y-0.5 text-xs text-ink-3">
                      {page.blocks.map((block) => (
                        <li key={block.id} style={{ paddingInlineStart: (block.depth + 1) * 12 }}>
                          {block.label ? `${block.label} · ` : ''}{BLOCK_REGISTRY[block.type].label}
                          <span className={block.fallback ? 'ml-2 text-ink' : 'ml-2'}>
                            {block.fallback ? '自由 HTML' : '标准积木'}
                          </span>
                        </li>
                      ))}
                      {page.blocks.length === 0 && <li className="pl-3">空白页面</li>}
                    </ul>
                  </article>
                ))}
              </section>
              <label className="flex items-center gap-3">
                导入后
                <select value={next} className={`${fieldClass} max-w-64`} onChange={(event) => setNext(event.target.value as AfterImport)}>
                  <option value="canvas">打开首个导入页</option>
                  <option value="marks">打开首个导入页并显示改版标注</option>
                  <option value="compare">从首个导入页派生方案 B 并对比</option>
                </select>
              </label>
              {overwriteCount > 0 && <p className="text-xs text-danger">将覆盖 {overwriteCount} 个页面，覆盖前会保存页面快照。</p>}
            </>
          )}
        </div>}
        {error && <p role="alert" className="mx-5 mb-4 rounded-md bg-danger-soft px-3 py-2 text-danger">{error}</p>}
        <footer className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
          {busy && <span role="status" className="mr-auto text-xs text-ink-3">处理中…</span>}
          {completed ? <button type="button" className={primaryClass} onClick={finish}>完成</button> : (
            <>
              <button type="button" className={preview ? buttonClass : primaryClass} disabled={!file && !text.trim()}
                onClick={() => void loadPreview(request, true)}>{preview ? '重新预览' : '预览导入'}</button>
              {preview && <button className={primaryClass} type="button" disabled={!selection.size} onClick={commit}>
                导入 {selection.size} 个页面
              </button>}
            </>
          )}
        </footer>
      </fieldset>
    </dialog>
  );
}
