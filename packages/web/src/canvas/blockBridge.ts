import { BLOCK_TYPES } from '@fk/shared';
import type { BlockNode, BlockType } from '@fk/shared';
import type { ComponentType } from 'react';
import { BLOCK_REGISTRY } from '../blocks/registry';

export interface BlockRendererProps {
  block: BlockNode;
  isSelected: boolean;
  onUpdateProps: (patch: Record<string, unknown>) => void;
  previewMode: boolean;
  refreshKey?: number;
}

export interface BlockSpec {
  type: BlockType;
  label: string;
  category: string;
  description: string;
  iconName: string;
  defaultProps: Record<string, unknown>;
  renderer: ComponentType<BlockRendererProps>;
}

export type BlockRegistry = Record<BlockType, BlockSpec>;

const CATEGORY_ORDER = [
  '页面结构',
  '数据展示',
  '数据筛选',
  '数据录入',
  '表单',
  '布局容器',
  '布局',
  '自定义内容',
  '自由内容',
];

export const BLOCK_SPECS: BlockRegistry = Object.fromEntries(
  BLOCK_TYPES.map((type) => {
    const meta = BLOCK_REGISTRY[type];
    const spec: BlockSpec = {
      type,
      label: meta.label,
      category: meta.category,
      description: meta.description,
      iconName: meta.iconName,
      defaultProps: meta.defaultProps as unknown as Record<string, unknown>,
      renderer: meta.renderer as unknown as ComponentType<BlockRendererProps>,
    };
    return [type, spec];
  }),
) as BlockRegistry;

export interface BlockLibraryGroup {
  category: string;
  blocks: BlockSpec[];
}

export function buildBlockLibrary(): BlockLibraryGroup[] {
  const groups = new Map<string, BlockSpec[]>();
  for (const type of BLOCK_TYPES) {
    const spec = BLOCK_SPECS[type];
    const list = groups.get(spec.category) ?? [];
    list.push(spec);
    groups.set(spec.category, list);
  }
  const rank = (category: string) => {
    const index = CATEGORY_ORDER.indexOf(category);
    return index === -1 ? CATEGORY_ORDER.length : index;
  };
  return [...groups.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]))
    .map(([category, blocks]) => ({ category, blocks }));
}
