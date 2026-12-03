import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';

export interface InlineTextProps {
  value: string;
  onCommit: (value: string) => void;
  className?: string;
  inputClassName?: string;
  placeholder?: string;
  multiline?: boolean;
  rows?: number;
  disabled?: boolean;
  title?: string;
}

/**
 * 双击原地改字：Enter 保存、Esc 取消、失焦保存。
 * 画布与属性面板共用同一套交互。
 */
export function InlineText({
  value,
  onCommit,
  className = '',
  inputClassName = '',
  placeholder = '双击编辑',
  multiline = false,
  rows = 2,
  disabled = false,
  title,
}: InlineTextProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const skipCommit = useRef(false);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  useEffect(() => {
    if (!editing) return;
    const el = inputRef.current;
    el?.focus();
    el?.select();
  }, [editing]);

  const commit = () => {
    if (skipCommit.current) {
      skipCommit.current = false;
      return;
    }
    setEditing(false);
    if (draft !== value) onCommit(draft);
  };

  const cancel = () => {
    skipCommit.current = true;
    setDraft(value);
    setEditing(false);
  };

  if (disabled) {
    return <span className={`truncate ${className}`}>{value || placeholder}</span>;
  }

  if (editing) {
    const shared = {
      value: draft,
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(event.target.value),
      onBlur: commit,
      className: `min-w-0 rounded border border-brand bg-white px-1 py-0.5 text-inherit outline-none ${inputClassName}`,
      'aria-label': title ?? placeholder,
    };
    if (multiline) {
      return (
        <textarea
          {...shared}
          ref={(el) => {
            inputRef.current = el;
          }}
          rows={rows}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              cancel();
            }
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
        />
      );
    }
    return (
      <input
        {...shared}
        ref={(el) => {
          inputRef.current = el;
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            cancel();
          }
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
    );
  }

  return (
    <span
      role="button"
      tabIndex={0}
      title={title ?? `双击编辑：${value || placeholder}`}
      className={`cursor-text rounded outline-none hover:bg-brand-softer focus-visible:ring-1 focus-visible:ring-brand ${className}`}
      onDoubleClick={() => setEditing(true)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') setEditing(true);
      }}
    >
      {value || <span className="text-ink-4">{placeholder}</span>}
    </span>
  );
}

export interface CommitInputProps {
  value: string;
  onCommit: (value: string) => void;
  className?: string;
  placeholder?: string;
  type?: 'text' | 'number';
  disabled?: boolean;
  title?: string;
}

/** 缓冲输入：失焦 / Enter 才写回 store，避免逐字编辑灌满撤销历史。 */
export function CommitInput({
  value,
  onCommit,
  className = '',
  placeholder,
  type = 'text',
  disabled = false,
  title,
}: CommitInputProps) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  const skipCommit = useRef(false);

  useEffect(() => {
    if (!focused) setDraft(value);
  }, [value, focused]);

  return (
    <input
      type={type}
      value={draft}
      disabled={disabled}
      title={title}
      placeholder={placeholder}
      aria-label={title ?? placeholder}
      onChange={(event) => setDraft(event.target.value)}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        if (skipCommit.current) {
          skipCommit.current = false;
          return;
        }
        if (draft !== value) onCommit(draft);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === 'Escape') {
          skipCommit.current = true;
          setDraft(value);
          event.currentTarget.blur();
        }
      }}
      className={`min-w-0 rounded border border-line bg-white px-1.5 py-1 text-xs text-ink outline-none transition-colors placeholder:text-placeholder focus:border-brand disabled:bg-fill-disabled disabled:text-ink-4 ${className}`}
    />
  );
}

export interface CommitTextareaProps {
  value: string;
  onCommit: (value: string) => void;
  className?: string;
  rows?: number;
  placeholder?: string;
  monospace?: boolean;
  title?: string;
}

export function CommitTextarea({
  value,
  onCommit,
  className = '',
  rows = 3,
  placeholder,
  monospace = false,
  title,
}: CommitTextareaProps) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  const skipCommit = useRef(false);

  useEffect(() => {
    if (!focused) setDraft(value);
  }, [value, focused]);

  return (
    <textarea
      value={draft}
      rows={rows}
      title={title}
      placeholder={placeholder}
      aria-label={title ?? placeholder}
      spellCheck={false}
      onChange={(event) => setDraft(event.target.value)}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        if (skipCommit.current) {
          skipCommit.current = false;
          return;
        }
        if (draft !== value) onCommit(draft);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          skipCommit.current = true;
          setDraft(value);
          event.currentTarget.blur();
        }
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
      className={`w-full resize-y rounded border border-line bg-white px-1.5 py-1 text-xs leading-5 text-ink outline-none transition-colors placeholder:text-placeholder focus:border-brand ${
        monospace ? 'font-mono' : ''
      } ${className}`}
    />
  );
}

export interface ListRowProps {
  children: ReactNode;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onRemove?: () => void;
  className?: string;
}

/** 属性面板里的轻量列表项：内容 + 上移/下移/删除。 */
export function ListRow({ children, onMoveUp, onMoveDown, onRemove, className = '' }: ListRowProps) {
  return (
    <div className={`rounded-md border border-line bg-white p-1.5 ${className}`}>
      {children}
      {(onMoveUp || onMoveDown || onRemove) && (
        <div className="mt-1 flex items-center justify-between">
          <div className="flex items-center gap-0.5">
            {onMoveUp && <RowButton title="上移" onClick={onMoveUp}><ArrowUp size={11} /></RowButton>}
            {onMoveDown && <RowButton title="下移" onClick={onMoveDown}><ArrowDown size={11} /></RowButton>}
          </div>
          {onRemove && <RowButton title="删除" danger onClick={onRemove}><Trash2 size={11} /></RowButton>}
        </div>
      )}
    </div>
  );
}

function RowButton({
  title,
  danger = false,
  onClick,
  children,
}: {
  title: string;
  danger?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={`flex h-5 w-5 items-center justify-center rounded text-ink-3 transition-colors hover:bg-fill ${
        danger ? 'hover:text-danger' : 'hover:text-ink'
      }`}
    >
      {children}
    </button>
  );
}
