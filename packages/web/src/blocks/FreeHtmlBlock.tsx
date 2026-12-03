import { useEffect, useRef, useState } from 'react';
import { API_ROUTES } from '@fk/shared';
import type { BlockComponentProps } from './types';
import { usePreviewPage } from '../features/preview/previewContext';

const SHADOW_BASE_CSS = `
:host{display:block;font:13px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:var(--color-ink);}
*,*::before,*::after{box-sizing:border-box;}
img{max-width:100%;}
.fk-html-skeleton{display:flex;flex-direction:column;gap:8px;padding:16px;border:1px solid var(--color-line);border-radius:8px;background:#fff;}
.fk-html-skeleton span{display:block;height:10px;border-radius:4px;background:var(--color-fill);}
.fk-html-skeleton span:first-child{height:12px;width:42%;background:var(--color-line);}
.fk-html-skeleton span:nth-child(2){width:82%;}
.fk-html-skeleton span:nth-child(3){width:64%;}
.fk-html-error{display:flex;align-items:center;gap:8px;padding:12px 16px;border:1px solid var(--color-danger-line);border-radius:8px;background:var(--color-danger-soft);color:var(--color-danger);font-size:13px;}
`;

const SKELETON_HTML = `<div class="fk-html-skeleton"><span></span><span></span><span></span></div>`;

let frameSeq = 0;

export function FreeHtmlBlock({ block, previewMode, refreshKey }: BlockComponentProps<'FreeHtmlBlock'>) {
  const { mode, html, filename, height, sandboxed } = block.props;
  const inFullscreenPreview = usePreviewPage() !== null;
  const hostRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [fileState, setFileState] = useState<{ filename: string; html: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    root.replaceChildren();
    const baseStyle = document.createElement('style');
    baseStyle.textContent = SHADOW_BASE_CSS;
    const mount = document.createElement('div');
    root.append(baseStyle, mount);
    mountRef.current = mount;
    return () => {
      mountRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (mode !== 'file' || !filename) {
      setLoading(false);
      setError(null);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const version = refreshKey === undefined ? '' : `?v=${refreshKey}`;
    fetch(`${API_ROUTES.htmlBlock(filename)}${version}`, {
      signal: controller.signal,
      headers: { Accept: 'text/html' },
    })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.text();
      })
      .then((text) => {
        setFileState({ filename, html: text });
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : String(cause));
        setLoading(false);
      });
    return () => controller.abort();
  }, [mode, filename, refreshKey]);

  const resolvedFile = mode === 'file' && fileState && fileState.filename === filename ? fileState.html : null;

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    if (mode === 'file' && error) {
      mount.replaceChildren();
      if (!previewMode) {
        const box = document.createElement('div');
        box.className = 'fk-html-error';
        box.textContent = `无法加载 ${filename ?? 'HTML 文件'}：${error}`;
        mount.append(box);
      }
      return;
    }
    if (mode === 'file' && loading && resolvedFile === null) {
      mount.innerHTML = SKELETON_HTML;
      return;
    }
    const content = (mode === 'file' ? resolvedFile : html) ?? '';
    if ((sandboxed || inFullscreenPreview) && content) {
      const frame = document.createElement('iframe');
      frame.title = '自由 HTML';
      // 沙箱积木：全禁。用户自建积木：预览里放开脚本（不给同源权限，iframe 是独立源）。
      frame.setAttribute('sandbox', sandboxed ? '' : 'allow-scripts');
      frame.referrerPolicy = 'no-referrer';
      frame.tabIndex = previewMode ? 0 : -1;
      frame.style.cssText = `display:block;width:100%;height:${height && height > 0 ? height : 240}px;border:0`;
      if (!previewMode) frame.style.pointerEvents = 'none';
      const frameId = sandboxed ? '' : `fk-free-html-${++frameSeq}`;
      const autoHeightScript = !sandboxed && !(height && height > 0)
        ? `<script>(function(){var d=document.documentElement,s=function(){parent.postMessage({source:'fk-free-html',id:${JSON.stringify(frameId)},height:Math.ceil(d.scrollHeight)},'*')};addEventListener('load',s);if(self.ResizeObserver)new ResizeObserver(s).observe(d);s()})();</script>`
        : '';
      frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: 'self' https:; style-src 'unsafe-inline' 'self' https:; font-src data: 'self' https:; ${sandboxed ? '' : "script-src 'unsafe-inline'; "}base-uri 'none'; form-action 'none'"><style>${sandboxed ? '' : SHADOW_BASE_CSS.replace(':host', 'body')} body{margin:0}</style>${content}${autoHeightScript}`;
      const onMessage = (event: MessageEvent) => {
        const data = event.data as { source?: string; id?: string; height?: unknown } | null;
        if (data?.source === 'fk-free-html' && data.id === frameId && typeof data.height === 'number') {
          frame.style.height = `${Math.max(1, Math.ceil(data.height))}px`;
        }
      };
      if (autoHeightScript) window.addEventListener('message', onMessage);
      mount.replaceChildren(frame);
      return () => window.removeEventListener('message', onMessage);
    }
    mount.innerHTML = content;
  }, [mode, html, filename, resolvedFile, loading, error, previewMode, sandboxed, height, inFullscreenPreview]);

  if (mode === 'file' && !filename) {
    if (previewMode) return null;
    return (
      <section className="rounded-md border border-dashed border-line bg-white/60 px-4 py-6 text-center text-xs text-ink-4">
        在右侧属性面板绑定 html-blocks 目录下的 HTML 文件
      </section>
    );
  }

  if (mode === 'inline' && !(html ?? '').trim()) {
    if (previewMode) return null;
    return (
      <section
        data-testid="free-html-empty"
        className="rounded-md border border-dashed border-line bg-white/60 px-4 py-6 text-center text-xs text-ink-4"
      >
        空的 HTML 积木，在右侧属性面板粘贴 HTML 内容
      </section>
    );
  }

  return (
    <div
      ref={hostRef}
      className="w-full"
      style={height && height > 0 ? { height, overflowY: 'auto' } : undefined}
    />
  );
}

export default FreeHtmlBlock;
