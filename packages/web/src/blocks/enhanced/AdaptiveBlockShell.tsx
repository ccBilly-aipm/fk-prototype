import type { CSSProperties, ReactNode } from 'react';
import type { BlockLayout } from '@fk/shared';
import { resolveAdaptiveLayout } from './adaptiveLayout';

export interface AdaptiveBlockShellProps {
  layout?: BlockLayout;
  className?: string;
  style?: CSSProperties;
  testId?: string;
  children: ReactNode;
}

/** 4 类增强模组共用的自适应外壳，统一落地 block.layout 的容器样式。 */
export function AdaptiveBlockShell({
  layout,
  className = '',
  style,
  testId,
  children,
}: AdaptiveBlockShellProps) {
  const resolved = resolveAdaptiveLayout(layout);
  return (
    <div
      className={`${resolved.className} ${className}`.trim()}
      style={{ ...resolved.style, ...style }}
      data-layout-key={resolved.layoutKey}
      data-testid={testId}
    >
      {children}
    </div>
  );
}

export default AdaptiveBlockShell;
