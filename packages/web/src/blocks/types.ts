import type { ComponentType } from 'react';
import type { BlockPropsMap, BlockType, TypedBlockNode } from '@fk/shared';

export interface BlockComponentProps<T extends BlockType = BlockType> {
  block: TypedBlockNode<T>;
  isSelected: boolean;
  onUpdateProps: (patch: Partial<BlockPropsMap[T]>) => void;
  previewMode: boolean;
  refreshKey?: number;
}

export type BlockComponent<T extends BlockType = BlockType> = ComponentType<BlockComponentProps<T>>;
