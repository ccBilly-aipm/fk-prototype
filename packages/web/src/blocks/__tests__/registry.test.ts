import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BLOCK_TYPES, createBlock } from '@fk/shared';
import type { BlockNode, Tone } from '@fk/shared';
import {
  BLOCK_CATEGORIES,
  BLOCK_ICONS,
  BLOCK_LIST,
  BLOCK_REGISTRY,
  getDefaultBlockProps,
} from '../registry';
import type { AnyBlockMeta, BlockIconName } from '../registry';
import type { BlockComponentProps } from '../types';
import { GridContainerBlock } from '../GridContainerBlock';

const FORBIDDEN = /示例|测试数据|占位|TODO|Lorem|xxx/i;
const TONES: Tone[] = ['default', 'success', 'warning', 'danger', 'info'];
const COLUMN_TYPES = ['text', 'number', 'status', 'action'];
const CONTROL_TYPES = ['input', 'select', 'date', 'radioCards'];
const FIELD_TYPES = ['input', 'textarea', 'number', 'select', 'date', 'radioCards', 'switch'];

function renderBlock(meta: AnyBlockMeta) {
  const block = {
    id: `${meta.type}-block`,
    type: meta.type,
    props: meta.defaultProps,
  } as BlockNode;
  const Renderer = meta.renderer as unknown as ComponentType<BlockComponentProps>;
  return renderToStaticMarkup(
    createElement(Renderer, {
      block,
      isSelected: false,
      onUpdateProps: () => undefined,
      previewMode: false,
    }),
  );
}

describe('BLOCK_REGISTRY', () => {
  it('registers exactly the 12 block types (8 MVP + 4 enhanced)', () => {
    expect(Object.keys(BLOCK_REGISTRY).sort()).toEqual([...BLOCK_TYPES].sort());
    expect(BLOCK_LIST).toHaveLength(12);
    expect(Object.keys(BLOCK_REGISTRY)).toHaveLength(12);
    for (const type of ['modal-drawer', 'dropdown-select', 'tooltip-field', 'excel-action']) {
      expect(BLOCK_REGISTRY[type as keyof typeof BLOCK_REGISTRY]).toBeDefined();
    }
  });

  it('exposes complete, palette-ready metadata for every block', () => {
    for (const meta of BLOCK_LIST) {
      expect(BLOCK_REGISTRY[meta.type].type).toBe(meta.type);
      expect(meta.label.trim().length).toBeGreaterThan(0);
      expect(BLOCK_CATEGORIES).toContain(meta.category);
      expect(BLOCK_ICONS[meta.iconName as BlockIconName]).toBeDefined();
      expect(meta.description.trim().length).toBeGreaterThan(0);
      expect(meta.defaultProps).toBeTypeOf('object');
      expect(meta.defaultProps).not.toBeNull();
      expect(typeof meta.renderer === 'function' || '$$typeof' in (meta.renderer as object)).toBe(true);
    }
  });

  it('uses real business copy without forbidden placeholder wording', () => {
    for (const meta of BLOCK_LIST) {
      const serialized = JSON.stringify(meta.defaultProps);
      expect(serialized).not.toMatch(FORBIDDEN);
    }
  });

  it('returns deep-cloned default props so palette blocks never share nested state', () => {
    const cloned = getDefaultBlockProps('KpiGroup');
    const first = cloned.items[0];
    expect(first).toBeDefined();
    if (first) first.label = '被修改的指标名';
    expect(BLOCK_REGISTRY.KpiGroup.defaultProps.items[0]?.label).not.toBe('被修改的指标名');
  });

  it('keeps defaultProps internally consistent per block type', () => {
    const header = BLOCK_REGISTRY.PageHeader.defaultProps;
    expect(header.breadcrumb.length).toBeGreaterThan(0);
    expect(header.title.trim().length).toBeGreaterThan(0);
    expect(header.actions.length).toBeGreaterThan(0);
    expect(new Set(header.actions.map((action) => action.id)).size).toBe(header.actions.length);

    const kpi = BLOCK_REGISTRY.KpiGroup.defaultProps;
    expect([2, 3, 4, 5, 6]).toContain(kpi.columns);
    expect(kpi.items.length).toBeGreaterThanOrEqual(2);
    expect(kpi.items.length).toBeLessThanOrEqual(6);
    kpi.items.forEach((item) => {
      expect(item.label.trim().length).toBeGreaterThan(0);
      expect(item.value.trim().length).toBeGreaterThan(0);
      if (item.tone) expect(TONES).toContain(item.tone);
      if (item.deltaTone) expect(TONES).toContain(item.deltaTone);
    });

    const tabs = BLOCK_REGISTRY.StatusTabs.defaultProps;
    expect(tabs.tabs.length).toBeGreaterThan(0);
    expect(tabs.tabs.some((tab) => tab.id === tabs.activeTabId)).toBe(true);
    tabs.tabs.forEach((tab) => expect(tab.count === undefined || tab.count >= 0).toBe(true));

    const filter = BLOCK_REGISTRY.FilterBar.defaultProps;
    expect(filter.items.length).toBeGreaterThan(0);
    filter.items.forEach((item) => {
      expect(CONTROL_TYPES).toContain(item.controlType);
      if (item.controlType === 'select') expect(item.options?.length ?? 0).toBeGreaterThan(0);
    });
    expect(filter.showQuery).toBe(true);
    expect(filter.showReset).toBe(true);
  });
});

describe('DataTable defaults', () => {
  it('declares unique text/number/status/action columns mapped to real rows', () => {
    const table = BLOCK_REGISTRY.DataTable.defaultProps;
    expect(table.columns.length).toBeGreaterThanOrEqual(4);
    expect(table.rows.length).toBeGreaterThan(0);
    expect(table.pageSize ?? 0).toBeGreaterThan(0);
    expect(table.total ?? 0).toBeGreaterThanOrEqual(table.rows.length);

    expect(new Set(table.columns.map((column) => column.id)).size).toBe(table.columns.length);
    expect(new Set(table.columns.map((column) => column.key)).size).toBe(table.columns.length);

    table.columns.forEach((column) => {
      expect(COLUMN_TYPES).toContain(column.type);
      expect(column.title.trim().length).toBeGreaterThan(0);
      if (column.type === 'status') {
        expect(column.statusMap?.length ?? 0).toBeGreaterThan(0);
        column.statusMap?.forEach((status) => {
          expect(status.label.trim().length).toBeGreaterThan(0);
          expect(TONES).toContain(status.tone);
        });
      }
      if (column.type === 'action') expect(column.actions?.length ?? 0).toBeGreaterThan(0);
    });

    table.rows.forEach((row) => {
      table.columns.forEach((column) => {
        expect(Object.prototype.hasOwnProperty.call(row.cells, column.key)).toBe(true);
      });
    });
    expect(new Set(table.rows.map((row) => row.id)).size).toBe(table.rows.length);
  });
});

describe('FormSection defaults', () => {
  it('declares valid grid columns, unique fields and configured controls', () => {
    const form = BLOCK_REGISTRY.FormSection.defaultProps;
    expect([1, 2, 3]).toContain(form.columns);
    expect(form.fields.length).toBeGreaterThan(0);
    expect(new Set(form.fields.map((field) => field.id)).size).toBe(form.fields.length);
    form.fields.forEach((field) => {
      expect(FIELD_TYPES).toContain(field.controlType);
      expect(field.label.trim().length).toBeGreaterThan(0);
      if (field.controlType === 'select') expect(field.options?.length ?? 0).toBeGreaterThan(0);
      if (field.span !== undefined) {
        expect(field.span).toBeGreaterThanOrEqual(1);
        expect(field.span).toBeLessThanOrEqual(3);
      }
    });
  });
});

describe('GridContainer and FreeHtmlBlock defaults', () => {
  it('uses a supported layout with a sane gap', () => {
    const grid = BLOCK_REGISTRY.GridContainer.defaultProps;
    expect(['two-col', 'three-col', 'left-wide', 'right-wide']).toContain(grid.layout);
    expect(grid.gap ?? 0).toBeGreaterThanOrEqual(0);
  });

  it('provides inline HTML that can render without external files', () => {
    const free = BLOCK_REGISTRY.FreeHtmlBlock.defaultProps;
    expect(free.mode).toBe('inline');
    expect((free.html ?? '').trim().length).toBeGreaterThan(0);
    expect(free.html).toContain('周末班次调整');
  });

  it('renders children through the renderChildren slot contract used by the canvas', () => {
    const grid = createBlock('GridContainer');
    grid.children = [createBlock('KpiGroup')];
    const html = renderToStaticMarkup(
      createElement(GridContainerBlock, {
        block: grid,
        isSelected: true,
        onUpdateProps: () => undefined,
        previewMode: false,
        renderChildren: () => createElement('span', null, '子积木内容'),
      }),
    );
    expect(html).toContain('子积木内容');
  });
});

describe('renderer smoke test', () => {
  it('renders every registered block with its default props', () => {
    for (const meta of BLOCK_LIST) {
      const html = renderBlock(meta);
      expect(html.length).toBeGreaterThan(10);
    }
  });

  it('shows representative business content for key blocks', () => {
    expect(renderBlock(BLOCK_REGISTRY.PageHeader)).toContain('车辆与线路');
    expect(renderBlock(BLOCK_REGISTRY.KpiGroup)).toContain('当日服务车次');
    expect(renderBlock(BLOCK_REGISTRY.StatusTabs)).toContain('待确认班次');
    expect(renderBlock(BLOCK_REGISTRY.FilterBar)).toContain('排班月份');
    expect(renderBlock(BLOCK_REGISTRY.DataTable)).toContain('班次名称');
    expect(renderBlock(BLOCK_REGISTRY.DataTable)).toContain('已确认');
    expect(renderBlock(BLOCK_REGISTRY.FormSection)).toContain('调度变更申请');
    expect(renderBlock(BLOCK_REGISTRY.GridContainer)).toContain('拖入积木');
    expect(renderBlock(BLOCK_REGISTRY.FreeHtmlBlock)).toBeTypeOf('string');
  });
});
