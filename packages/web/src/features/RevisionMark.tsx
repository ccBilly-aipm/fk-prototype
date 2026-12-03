import type { ReactNode } from 'react';

export interface RevisionMarkProps {
  marked?: boolean;
  show?: boolean;
  label?: string;
  className?: string;
  children: ReactNode;
}

export function RevisionMark({ marked, show = true, label = '改版', className = '', children }: RevisionMarkProps) {
  if (!marked || !show) return <>{children}</>;

  return (
    <div className={`relative ${className}`} style={{ outline: '2px dashed var(--color-mark)', outlineOffset: 2 }}>
      <span className="pointer-events-none absolute -top-2 right-2 z-10 rounded-sm bg-mark px-1.5 text-[10px] font-medium leading-4 text-white">
        {label}
      </span>
      {children}
    </div>
  );
}

export default RevisionMark;
