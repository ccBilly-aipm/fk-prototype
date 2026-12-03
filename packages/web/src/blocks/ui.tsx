import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ActionItem, Tone } from '@fk/shared';

export const TONE_TAG_CLASS: Record<Tone, string> = {
  default: 'border-line-strong bg-fill text-ink-2',
  info: 'border-brand-line bg-brand-soft text-brand',
  success: 'border-success-line bg-success-soft text-success',
  warning: 'border-warning-line bg-warning-soft text-warning',
  danger: 'border-danger-line bg-danger-soft text-danger',
};

export const TONE_TEXT_CLASS: Record<Tone, string> = {
  default: 'text-ink',
  info: 'text-brand',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
};

export const CONTROL_CLASS =
  'h-8 min-w-0 rounded border border-line bg-white px-2.5 text-[13px] text-ink outline-none transition-colors placeholder:text-placeholder focus:border-brand focus:ring-2 focus:ring-brand/10';

const ACTION_VARIANT_CLASS: Record<NonNullable<ActionItem['variant']>, string> = {
  primary: 'border-brand bg-brand text-white hover:border-brand-strong hover:bg-brand-strong',
  default: 'border-line bg-white text-ink-2 hover:border-brand hover:text-brand',
  danger: 'border-danger bg-danger text-white hover:border-danger-hover hover:bg-danger-hover',
};

export function stopCanvasGesture(event: { stopPropagation: () => void }): void {
  event.stopPropagation();
}

export function ActionButton({ action, onClick }: { action: ActionItem; onClick?: () => void }) {
  return (
    <button
      type="button"
      className={`inline-flex h-8 shrink-0 items-center justify-center rounded border px-3 text-[13px] font-medium transition-colors ${ACTION_VARIANT_CLASS[action.variant ?? 'default']}`}
      onMouseDown={onClick ? stopCanvasGesture : undefined}
      onPointerDown={onClick ? stopCanvasGesture : undefined}
      onClick={onClick ? (event) => {
        event.stopPropagation();
        onClick();
      } : undefined}
    >
      {action.label}
    </button>
  );
}

export function MiniIconButton({
  title,
  onClick,
  children,
  danger,
  disabled,
}: {
  title: string;
  onClick: () => void;
  children: ReactNode;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      className={`inline-flex h-5 w-5 items-center justify-center rounded transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${
        danger
          ? 'text-ink-4 hover:bg-danger-soft hover:text-danger'
          : 'text-ink-4 hover:bg-fill hover:text-brand'
      }`}
      onMouseDown={stopCanvasGesture}
      onPointerDown={stopCanvasGesture}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      {children}
    </button>
  );
}

export interface InlineTextProps {
  value: string;
  onCommit: (value: string) => void;
  editable?: boolean;
  className?: string;
  placeholder?: string;
  emptyText?: string;
  multiline?: boolean;
}

export function InlineText({
  value,
  onCommit,
  editable = false,
  className = '',
  placeholder,
  emptyText,
  multiline = false,
}: InlineTextProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const fieldRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  useEffect(() => {
    if (!editing) return;
    const node = fieldRef.current;
    node?.focus();
    node?.select();
  }, [editing]);

  const finish = (commit: boolean) => {
    if (commit) {
      const next = draft.trim();
      if (next && next !== value) onCommit(next);
      if (!next) setDraft(value);
    } else {
      setDraft(value);
    }
    setEditing(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (!multiline || event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      finish(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      finish(false);
    }
  };

  const editorClass = `w-full min-w-0 rounded-[3px] border border-brand bg-white px-1 py-0 text-inherit outline-none ring-2 ring-brand/15 ${className}`;

  if (editing) {
    if (multiline) {
      return (
        <textarea
          ref={(node) => {
            fieldRef.current = node;
          }}
          value={draft}
          rows={2}
          placeholder={placeholder}
          className={`${editorClass} resize-none`}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => finish(true)}
          onKeyDown={handleKeyDown}
          onMouseDown={stopCanvasGesture}
          onPointerDown={stopCanvasGesture}
          onClick={stopCanvasGesture}
        />
      );
    }
    return (
      <input
        ref={(node) => {
          fieldRef.current = node;
        }}
        value={draft}
        placeholder={placeholder}
        className={editorClass}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={handleKeyDown}
        onMouseDown={stopCanvasGesture}
        onPointerDown={stopCanvasGesture}
        onClick={stopCanvasGesture}
      />
    );
  }

  return (
    <span
      className={`max-w-full align-baseline ${editable ? 'cursor-text' : ''} ${className}`}
      title={editable ? '双击编辑' : undefined}
      onDoubleClick={(event) => {
        if (!editable) return;
        event.stopPropagation();
        event.preventDefault();
        setDraft(value);
        setEditing(true);
      }}
    >
      {value || <span className="text-line-strong">{emptyText ?? placeholder ?? ''}</span>}
    </span>
  );
}

export function DraftInput({
  value,
  onCommit,
  placeholder,
  className = '',
  inputType = 'text',
}: {
  value: string;
  onCommit: (value: string) => void;
  placeholder?: string;
  className?: string;
  inputType?: 'text' | 'number' | 'date' | 'month';
}) {
  const [draft, setDraft] = useState(value);
  const focusedRef = useRef(false);
  const cancelRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) setDraft(value);
  }, [value]);

  const commit = () => {
    focusedRef.current = false;
    if (!cancelRef.current && draft !== value) onCommit(draft);
    cancelRef.current = false;
  };

  return (
    <input
      type={inputType}
      value={draft}
      placeholder={placeholder}
      className={className}
      onChange={(event) => {
        focusedRef.current = true;
        setDraft(event.target.value);
      }}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          cancelRef.current = true;
          setDraft(value);
          event.currentTarget.blur();
        }
      }}
      onMouseDown={stopCanvasGesture}
      onPointerDown={stopCanvasGesture}
      onClick={stopCanvasGesture}
    />
  );
}

export function SelectControl({
  value,
  options,
  placeholder,
  onChange,
  className = '',
}: {
  value: string;
  options: { label: string; value: string }[];
  placeholder?: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <span className={`relative inline-flex min-w-0 items-center ${className}`}>
      <select
        value={value}
        className={`${CONTROL_CLASS} w-full cursor-pointer appearance-none pr-8`}
        onMouseDown={stopCanvasGesture}
        onPointerDown={stopCanvasGesture}
        onClick={stopCanvasGesture}
        onChange={(event) => onChange(event.target.value)}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown size={12} className="pointer-events-none absolute right-2.5 text-ink-2" />
    </span>
  );
}

export function TableCheckbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={checked}
      className="h-3.5 w-3.5 cursor-pointer rounded border-line-strong accent-brand"
      onMouseDown={stopCanvasGesture}
      onPointerDown={stopCanvasGesture}
      onClick={stopCanvasGesture}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}
