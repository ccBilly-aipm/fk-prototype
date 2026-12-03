import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { BlockNode } from '@fk/shared';

export interface BlockSlotApi {
  renderBlock: (block: BlockNode) => ReactNode;
}

export const BlockSlotContext = createContext<BlockSlotApi | null>(null);

export function useBlockSlotApi(): BlockSlotApi | null {
  return useContext(BlockSlotContext);
}
