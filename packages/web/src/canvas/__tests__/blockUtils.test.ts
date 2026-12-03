import type { BlockNode } from '@fk/shared';
import { describe, expect, it } from 'vitest';
import { gridSlotId, parseGridSlotId, withoutHiddenBlocks } from '../blockUtils';

function table(id: string, hidden = false): BlockNode {
  return {
    id,
    type: 'DataTable',
    props: { columns: [], rows: [] },
    ...(hidden ? { hidden: true } : {}),
  };
}

function grid(children: BlockNode[], hidden = false): BlockNode {
  return {
    id: 'grid-1',
    type: 'GridContainer',
    props: { layout: 'two-col', gap: 12 },
    children,
    ...(hidden ? { hidden: true } : {}),
  };
}

describe('gridSlotId / parseGridSlotId', () => {
  it('容器槽位 id 可往返解析', () => {
    expect(parseGridSlotId(gridSlotId('grid-1', 2))).toEqual({ parentId: 'grid-1', index: 2 });
    expect(parseGridSlotId(gridSlotId('grid-1', 0))).toEqual({ parentId: 'grid-1', index: 0 });
  });

  it('非槽位 id 与非法序号返回 null', () => {
    expect(parseGridSlotId('block-1')).toBeNull();
    expect(parseGridSlotId(42)).toBeNull();
    expect(parseGridSlotId('grid-slot:grid-1:x')).toBeNull();
    expect(parseGridSlotId('grid-slot:grid-1:-1')).toBeNull();
  });
});

describe('withoutHiddenBlocks', () => {
  it('递归剔除页面级与容器内隐藏积木', () => {
    const blocks = [grid([table('c1'), table('c2', true)]), table('t1', true)];
    const visible = withoutHiddenBlocks(blocks);
    expect(visible).toHaveLength(1);
    expect(visible[0]?.type).toBe('GridContainer');
    expect(visible[0]?.children?.map((child) => child.id)).toEqual(['c1']);
  });

  it('无隐藏积木时返回原数组引用', () => {
    const blocks = [table('t1'), grid([table('c1')])];
    expect(withoutHiddenBlocks(blocks)).toBe(blocks);
  });

  it('仅在子级变化时返回新容器对象', () => {
    const source = [grid([table('c1', true)])];
    const visible = withoutHiddenBlocks(source);
    expect(visible).not.toBe(source);
    expect(visible[0]).not.toBe(source[0]);
    expect(visible[0]?.children).toEqual([]);
  });
});
