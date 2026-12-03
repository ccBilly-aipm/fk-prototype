/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BLOCK_PROPS,
  activeVariantOf,
  createBlock,
  createDefaultAppShell,
  createDefaultDropdownSelectProps,
  createDefaultExcelActionProps,
  createDefaultModalDrawerProps,
  createDefaultSiteTree,
  createDefaultTooltipFieldProps,
  createId,
  createPageDocument,
  createVariant,
} from './defaults';
import { API_ROUTES, BLOCK_TYPES } from './index';
import type { BlockType } from './schema';
import { cloneBlocksWithIds, findBlock, insertBlock, removeBlock, updateBlock } from './tree';

describe('block contract', () => {
  it('declares all block types with matching props and defaults', () => {
    const keys = Object.keys(DEFAULT_BLOCK_PROPS).sort() as BlockType[];
    expect([...BLOCK_TYPES].sort()).toEqual(keys);
    expect(BLOCK_TYPES).toHaveLength(12);
    expect(BLOCK_TYPES).toEqual(
      expect.arrayContaining(['modal-drawer', 'dropdown-select', 'tooltip-field', 'excel-action']),
    );
  });

  it('createBlock merges defaults with overrides and keeps the block typed', () => {
    const block = createBlock('DataTable', { pageSize: 20 });
    expect(block.type).toBe('DataTable');
    expect(block.props.pageSize).toBe(20);
    expect(block.props.showPagination).toBe(true);
    expect(block.id).toMatch(/^DataTable-/);
  });

  it('generates unique ids', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => createId('x')));
    expect(ids.size).toBe(1000);
  });

  it('createBlock never shares nested values with the defaults or with other blocks', () => {
    const first = createBlock('DataTable', { pageSize: 20 });
    const second = createBlock('DataTable');
    expect(first.props.columns).toEqual([]);
    expect(first.props.columns).not.toBe(DEFAULT_BLOCK_PROPS.DataTable.columns);
    expect(first.props.columns).not.toBe(second.props.columns);
  });

  it('creates the 4 enhanced blocks with independent default props', () => {
    const drawer = createBlock('modal-drawer');
    expect(drawer.props.mode).toBe('modal');
    expect(drawer.props.triggerLabel).toBe('打开弹窗');

    const dropdown = createBlock('dropdown-select');
    expect(dropdown.props.multiple).toBe(false);
    expect(dropdown.props.options).toHaveLength(2);

    const tooltip = createBlock('tooltip-field');
    expect(tooltip.props.trigger).toBe('hover');
    expect(tooltip.props.popoverContent).toContain('口径');

    const excel = createBlock('excel-action');
    expect(excel.props.columns.map((column) => column.key)).toEqual(['name', 'amount']);
    expect(excel.props.sampleRows).not.toBe(createDefaultExcelActionProps().sampleRows);
  });

  it('enhanced prop factories return deep copies of the defaults', () => {
    const drawer = createDefaultModalDrawerProps();
    const dropdown = createDefaultDropdownSelectProps();
    const tooltip = createDefaultTooltipFieldProps();
    const excel = createDefaultExcelActionProps();

    expect(drawer).toEqual(DEFAULT_BLOCK_PROPS['modal-drawer']);
    expect(drawer).not.toBe(DEFAULT_BLOCK_PROPS['modal-drawer']);
    expect(dropdown.options).not.toBe(DEFAULT_BLOCK_PROPS['dropdown-select'].options);
    expect(tooltip).toEqual(DEFAULT_BLOCK_PROPS['tooltip-field']);
    expect(excel.columns).not.toBe(DEFAULT_BLOCK_PROPS['excel-action'].columns);

    drawer.fields?.push({ id: 'f1', label: '字段', controlType: 'input' });
    expect(DEFAULT_BLOCK_PROPS['modal-drawer'].fields).toEqual([]);
  });

  it('supports optional layout flags on block nodes', () => {
    const block = createBlock('DataTable');
    const stretched = { ...block, layout: { fillRemaining: true, minHeight: 320, colSpan: 2, responsive: true } };
    expect(stretched.layout?.fillRemaining).toBe(true);
    expect(block.layout).toBeUndefined();
  });
});

describe('runtime relative imports', () => {
  it('carry explicit .js extensions so plain Node can load the emitted dist', () => {
    const srcDir = fileURLToPath(new URL('.', import.meta.url));
    const offenders: string[] = [];
    for (const file of readdirSync(srcDir)) {
      if (!file.endsWith('.ts') || file.endsWith('.test.ts')) continue;
      const source = readFileSync(`${srcDir}/${file}`, 'utf8');
      for (const [, statement, specifier] of source.matchAll(/^\s*(?:import|export)\s+([\s\S]*?)from\s+'(\.[^']+)'/gm)) {
        // import type / export type 编译后会被擦除，运行时不存在，无需扩展名
        if (!/^type\s/.test(statement) && !specifier.endsWith('.js')) {
          offenders.push(`${file} → ${specifier}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('app shell & site tree defaults', () => {
  it('createDefaultAppShell returns a fill-mode 1440x900 shell with nav overrides map', () => {
    const shell = createDefaultAppShell();
    expect(shell.viewport).toEqual({ preset: '1440x900', width: 1440, height: 900 });
    expect(shell.header.visible).toBe(true);
    expect(shell.header.allowPageOverride).toBe(true);
    expect(shell.sidebar).toMatchObject({ visible: true, collapsible: true, collapsed: false, items: [] });
    expect(shell.contentSlot).toEqual({ mode: 'fill', padding: 24 });
    expect(shell.pageOverrides).toEqual({});
  });

  it('createDefaultSiteTree seeds a single app node without interactions', () => {
    const tree = createDefaultSiteTree();
    expect(tree.nodes).toHaveLength(1);
    expect(tree.nodes[0]).toMatchObject({ id: 'site-app', kind: 'app' });
    expect(tree.interactions).toEqual([]);
  });

  it('returns a fresh mutable default shell every call', () => {
    const first = createDefaultAppShell();
    const second = createDefaultAppShell();
    first.sidebar.items.push({ id: 'nav-a', label: '菜单', pageId: 'page-a' });
    first.pageOverrides['page-a'] = { headerTitle: '标题' };
    expect(second.sidebar.items).toEqual([]);
    expect(second.pageOverrides).toEqual({});
  });
});

describe('page document helpers', () => {
  it('createPageDocument creates one variant and resolves the active variant', () => {
    const doc = createPageDocument({ id: 'p1', title: '首页' });
    expect(doc.variants).toHaveLength(1);
    expect(doc.activeVariantId).toBe(doc.variants[0]!.id);
    expect(activeVariantOf(doc, null)?.id).toBe(doc.activeVariantId);
    expect(activeVariantOf(doc, 'missing')).toBe(doc.variants[0]);

    const extra = createVariant('方案 B', [], 'v-b');
    expect(extra.id).toBe('v-b');
  });
});

describe('block tree helpers', () => {
  const header = createBlock('PageHeader');
  const grid = createBlock('GridContainer');
  grid.children = [createBlock('KpiGroup', { items: [{ id: 'k', label: '营收', value: '1' }] })];
  const table = createBlock('DataTable');
  const blocks = [header, grid, table];

  it('keeps action targets and form submissions connected after cloning a group', () => {
    const list = createBlock('DataTable');
    const drawer = createBlock('modal-drawer', { submit: { kind: 'write-row', tableId: list.id } });
    const heading = createBlock('PageHeader', { actions: [
      { id: 'edit', label: '编辑', binding: { action: 'open-drawer', payload: { drawerBlockId: drawer.id } } },
      { id: 'help', label: '帮助', binding: { action: 'open-modal', payload: { modalBlockId: 'external' } } },
    ] });
    const container = createBlock('GridContainer');
    container.children = [list, drawer];
    const [headingCopy, containerCopy] = cloneBlocksWithIds([heading, container], (type) => `copy-${type}`);
    expect(headingCopy).toMatchObject({ props: { actions: [
      { binding: { payload: { drawerBlockId: 'copy-modal-drawer' } } },
      { binding: { payload: { modalBlockId: 'external' } } },
    ] } });
    expect(containerCopy?.children?.[1]).toMatchObject({ props: { submit: { tableId: 'copy-DataTable' } } });
    expect(heading.props.actions[0]?.binding?.payload?.drawerBlockId).toBe(drawer.id);
  });

  it('finds nested blocks', () => {
    expect(findBlock(blocks, grid.children![0]!.id)?.type).toBe('KpiGroup');
    expect(findBlock(blocks, 'nope')).toBeUndefined();
  });

  it('updates nested blocks immutably and reports no-op as null', () => {
    const kpiId = grid.children![0]!.id;
    const next = updateBlock(blocks, kpiId, (b) => ({ ...b, marked: true }));
    expect(next).not.toBeNull();
    expect(findBlock(next!, kpiId)?.marked).toBe(true);
    expect(blocks[1]!.children![0]!.marked).toBeUndefined();
    expect(updateBlock(blocks, kpiId, (b) => b)).toBeNull();
  });

  it('removes nested blocks and keeps untouched blocks identical', () => {
    const kpiId = grid.children![0]!.id;
    const next = removeBlock(blocks, kpiId);
    expect(next).not.toBeNull();
    expect(findBlock(next!, kpiId)).toBeUndefined();
    expect(next![0]).toBe(header);
    expect(removeBlock(blocks, 'nope')).toBeNull();
  });

  it('inserts at a clamped index', () => {
    const block = createBlock('FilterBar');
    expect(insertBlock(blocks, block, 0)[0]).toBe(block);
    expect(insertBlock(blocks, block, 99).at(-1)).toBe(block);
    expect(insertBlock(blocks, block).at(-1)).toBe(block);
  });
});

describe('api routes', () => {
  it('builds encoded contract paths', () => {
    expect(API_ROUTES.page('account-claim')).toBe('/api/pages/account-claim');
    expect(API_ROUTES.htmlBlock('custom-banner.html')).toBe('/api/html-blocks/custom-banner.html');
    expect(API_ROUTES.snapshotRestore('p/1', 's 2')).toBe('/api/snapshots/p%2F1/s%202/restore');
  });

  it('exposes workspace shell, site tree and excel asset routes', () => {
    expect(API_ROUTES.appShell).toBe('/api/workspace/app-shell');
    expect(API_ROUTES.siteTree).toBe('/api/workspace/site-tree');
    expect(API_ROUTES.excelAssets).toBe('/api/workspace/assets/excel');
    expect(API_ROUTES.excelAsset('分摊模板.xlsx')).toBe(
      `/api/workspace/assets/excel/${encodeURIComponent('分摊模板.xlsx')}`,
    );
  });
});
