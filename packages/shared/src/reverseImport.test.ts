import { describe, expect, it } from 'vitest';
import { BLOCK_TYPES, convertReverseBlocks } from './index.js';

describe('reverse import conversion', () => {
  it('maps all native types and isolates original free HTML', () => {
    const source = BLOCK_TYPES.map((type) =>
      type === 'FreeHtmlBlock' ? { type: 'free-html', html: '<span>原始内容</span>' } : { type },
    );
    const converted = convertReverseBlocks(source);
    expect(converted.blocks.map((block) => block.type)).toEqual([...BLOCK_TYPES]);
    expect(converted.preview.filter((block) => block.fallback)).toHaveLength(1);
    expect(converted.blocks.find((block) => block.type === 'FreeHtmlBlock')?.props)
      .toMatchObject({ html: '<span>原始内容</span>', sandboxed: true });
  });

  it('maps aliases and preserves child props with unique IDs', () => {
    const result = convertReverseBlocks([{ type: 'grid', id: 'same', children: [
      { id: 'SAME', type: 'drawer', props: { title: '详情', content: '原版' } },
      { id: 'same', type: 'data-table', props: { columns: [], rows: [], showPagination: false } },
    ] }]);
    expect(result.blocks[0]?.children).toMatchObject([
      { id: 'SAME-2', type: 'modal-drawer', props: { mode: 'drawer', title: '详情' } },
      { id: 'same-3', type: 'DataTable', props: { showPagination: false } },
    ]);
    expect(result.refs.get('same')).toBe('same');
    expect(result.preview.map((block) => block.depth)).toEqual([0, 1, 1]);
  });

  it('retains exact unknown HTML and displays invalid structure without supplied HTML', () => {
    const html = '<diagram data-id="47"> 可视化 </diagram>';
    const { blocks, preview } = convertReverseBlocks([
      { type: 'diagram', html }, { type: 'DataTable', props: { columns: [{ title: '<broken>' }] } },
    ]);
    expect(blocks[0]).toMatchObject({ type: 'FreeHtmlBlock', props: { html } });
    expect(blocks[1]).toMatchObject({ type: 'FreeHtmlBlock', props: { html: expect.stringContaining('&lt;broken&gt;') } });
    expect(preview.every((entry) => entry.fallback)).toBe(true);
  });
});
