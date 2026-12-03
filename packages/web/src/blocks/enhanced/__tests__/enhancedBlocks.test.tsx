import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  BlockLayout,
  BlockNode,
  DropdownOption,
  DropdownSelectProps,
  ExcelActionProps,
  ModalDrawerProps,
  TooltipFieldProps,
} from '@fk/shared';
import {
  ADAPTIVE_MAX_COL_SPAN,
  AdaptiveBlockShell,
  DropdownSelectBlock,
  DropdownSelectEditor,
  ENHANCED_BLOCK_DEFINITIONS,
  ENHANCED_BLOCK_TYPES,
  ENHANCED_PROPERTY_EDITORS,
  EnhancedLayoutEditor,
  EnhancedPropertyEditor,
  ExcelActionBlock,
  ExcelActionEditor,
  ModalDrawerBlock,
  ModalDrawerEditor,
  TooltipFieldBlock,
  TooltipFieldEditor,
  addChildAt,
  buildExcelCsv,
  clampColSpan,
  createAdaptiveGridStyle,
  createFillContainerStyle,
  findDropdownOptionPath,
  flattenDropdownOptions,
  isEnhancedBlockType,
  normalizeDropdownValues,
  normalizeMinHeight,
  optionPathLabel,
  patchOptionAt,
  removeOptionAt,
  resolveAdaptiveLayout,
  resolveExcelDownloadName,
} from '../index';
import {
  act,
  commitInput,
  findButton,
  findButtonByTitle,
  mount,
  setInputValue,
  unmountAll,
} from './testUtils';

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
  unmountAll();
  delete (URL as unknown as Record<string, unknown>).createObjectURL;
  delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
});

const DROPDOWN_OPTIONS: DropdownOption[] = [
  {
    label: '河岸片区',
    value: 'river',
    children: [
      { label: '河岸白桥站', value: 'river-bridge' },
      { label: '河岸渡口站', value: 'river-ferry' },
    ],
  },
  {
    label: '西湾片区',
    value: 'bay',
    children: [{ label: '西湾潮汐站', value: 'bay-tide' }],
  },
  { label: '总馆', value: 'group' },
];

function makeModalBlock(
  overrides: Partial<ModalDrawerProps> = {},
): Extract<BlockNode, { type: 'modal-drawer' }> {
  return {
    id: 'blk-modal',
    type: 'modal-drawer',
    props: {
      mode: 'modal',
      triggerLabel: '打开弹窗',
      title: '编辑账号',
      width: 520,
      description: '按服务类型配置排班方式。',
      content: '',
      fields: [
        {
          id: 'fld-name',
          label: '班次',
          controlType: 'input',
          required: true,
          placeholder: '请输入账号',
          value: '馆配车辆',
        },
        {
          id: 'fld-method',
          label: '排班方式',
          controlType: 'radioCards',
          value: 'by-dept',
          options: [
            { label: '按部门', value: 'by-dept' },
            { label: '按项目', value: 'by-project' },
          ],
        },
      ],
      ...overrides,
    },
  };
}

function makeDropdownBlock(
  overrides: Partial<DropdownSelectProps> = {},
): Extract<BlockNode, { type: 'dropdown-select' }> {
  return {
    id: 'blk-dropdown',
    type: 'dropdown-select',
    props: {
      label: '服务片区',
      placeholder: '请选择服务片区',
      multiple: false,
      searchable: false,
      value: '',
      options: DROPDOWN_OPTIONS,
      ...overrides,
    },
  };
}

function makeTooltipBlock(
  overrides: Partial<TooltipFieldProps> = {},
): Extract<BlockNode, { type: 'tooltip-field' }> {
  return {
    id: 'blk-tooltip',
    type: 'tooltip-field',
    props: {
      label: '预约装载（册）',
      value: '1,284',
      trigger: 'click',
      popoverTitle: '库存口径说明',
      popoverContent: '含账号订阅费、超量使用费与代垫服务费。',
      required: true,
      ...overrides,
    },
  };
}

function makeExcelBlock(
  overrides: Partial<ExcelActionProps> = {},
): Extract<BlockNode, { type: 'excel-action' }> {
  return {
    id: 'blk-excel',
    type: 'excel-action',
    props: {
      buttonText: '导出明细',
      fileName: '书车调度明细.xlsx',
      columns: [
        { key: 'name', title: '班次名称' },
        { key: 'amount', title: '金额（元）' },
      ],
      sampleRows: [{ name: '馆配车辆', amount: 420 }],
      templateAssetPath: '',
      ...overrides,
    },
  };
}

function stubDownloadUrl() {
  const create = vi.fn((_blob: Blob) => 'blob:mock');
  const revoke = vi.fn();
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: create });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: revoke });
  return { create, revoke };
}

async function readBlob(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') return blob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

function setSelectValue(select: HTMLSelectElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

describe('adaptive layout helpers', () => {
  it('clamps column spans to the 12-column grid', () => {
    expect(clampColSpan(undefined)).toBeNull();
    expect(clampColSpan(Number.NaN)).toBeNull();
    expect(clampColSpan(0)).toBeNull();
    expect(clampColSpan(3.9)).toBe(3);
    expect(clampColSpan(ADAPTIVE_MAX_COL_SPAN + 8)).toBe(ADAPTIVE_MAX_COL_SPAN);
  });

  it('normalizes minimum heights', () => {
    expect(normalizeMinHeight(undefined)).toBeNull();
    expect(normalizeMinHeight(Number.POSITIVE_INFINITY)).toBeNull();
    expect(normalizeMinHeight(-12)).toBeNull();
    expect(normalizeMinHeight(320.4)).toBe(320);
  });

  it('resolves combined layout flags into styles and a readable key', () => {
    const resolved = resolveAdaptiveLayout({
      responsive: true,
      fillRemaining: true,
      minHeight: 360,
      colSpan: 6,
    });
    expect(resolved.className).toContain('fk-enhanced-block');
    expect(resolved.className).toContain('fk-enhanced-responsive');
    expect(resolved.className).toContain('fk-enhanced-fill');
    expect(resolved.layoutKey).toBe('responsive|fill|minH:360|span:6');
    expect(resolved.style.display).toBe('flex');
    expect(resolved.style.flexDirection).toBe('column');
    expect(resolved.style.flex).toBe('1 1 0%');
    expect(resolved.style.minHeight).toBe('360px');
    expect(resolved.style.gridColumn).toBe('span 6 / span 6');
    expect(resolved.style.width).toBe('100%');
  });

  it('keeps a default key when no layout is configured', () => {
    const resolved = resolveAdaptiveLayout(undefined);
    expect(resolved.layoutKey).toBe('default');
    expect(resolved.className).toBe('fk-enhanced-block min-w-0');
    expect(resolved.style).toEqual({});
  });

  it('builds fill containers and adaptive grids', () => {
    expect(createFillContainerStyle()).toMatchObject({
      display: 'flex',
      flexDirection: 'column',
      minHeight: 0,
      height: '100%',
    });
    expect(createAdaptiveGridStyle().gridTemplateColumns).toBe('repeat(12, minmax(0, 1fr))');
    expect(createAdaptiveGridStyle(99).gridTemplateColumns).toBe('repeat(12, minmax(0, 1fr))');
    expect(createAdaptiveGridStyle(4, 8)).toMatchObject({
      display: 'grid',
      gap: 8,
      alignItems: 'start',
    });
  });
});

describe('AdaptiveBlockShell', () => {
  it('renders layout metadata and children', () => {
    const container = mount(
      <AdaptiveBlockShell layout={{ colSpan: 4, minHeight: 200 }} testId="shell">
        <span>内容</span>
      </AdaptiveBlockShell>,
    );
    const shell = container.querySelector<HTMLElement>('[data-testid="shell"]');
    expect(shell).not.toBeNull();
    expect(shell?.getAttribute('data-layout-key')).toBe('minH:200|span:4');
    expect(shell?.className).toContain('fk-enhanced-block');
    expect(shell?.style.gridColumn).toBe('span 4 / span 4');
    expect(shell?.textContent).toContain('内容');
  });
});

describe('ModalDrawerBlock', () => {
  it('toggles the inline content preview in edit mode', () => {
    const container = mount(
      <ModalDrawerBlock
        block={makeModalBlock()}
        isSelected
        previewMode={false}
        onUpdateProps={() => {}}
      />,
    );
    expect(container.textContent).toContain('弹窗');
    expect(container.querySelector('[data-testid="enhanced-inline-preview"]')).toBeNull();

    act(() => findButton(container, '展开内容预览').click());
    const inline = container.querySelector('[data-testid="enhanced-inline-preview"]');
    expect(inline?.textContent).toContain('编辑账号');
    expect(inline?.textContent).toContain('按服务类型配置排班方式。');
    expect(inline?.textContent).toContain('排班方式');

    act(() => findButton(container, '收起内容预览').click());
    expect(container.querySelector('[data-testid="enhanced-inline-preview"]')).toBeNull();
  });

  it('opens a modal overlay in preview mode and closes with Escape', () => {
    const container = mount(
      <ModalDrawerBlock
        block={makeModalBlock()}
        isSelected={false}
        previewMode
        onUpdateProps={() => {}}
      />,
    );
    act(() => findButton(container, '打开弹窗').click());
    const overlay = document.querySelector<HTMLElement>('[data-testid="enhanced-modal-overlay"]');
    expect(overlay).not.toBeNull();
    expect(overlay?.dataset.enhancedOverlay).toBe('modal');
    const dialog = overlay?.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute('aria-label')).toBe('编辑账号');
    expect(overlay?.textContent).toContain('按服务类型配置排班方式。');
    expect(overlay?.textContent).toContain('账号');

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(document.querySelector('[data-testid="enhanced-modal-overlay"]')).toBeNull();
  });

  it('BUG-017 覆盖层打开时 Esc 被覆盖层拦截，不再冒泡给外层 window 监听器', () => {
    const outer = vi.fn();
    window.addEventListener('keydown', outer);
    try {
      const container = mount(
        <ModalDrawerBlock
          block={makeModalBlock()}
          isSelected={false}
          previewMode
          onUpdateProps={() => {}}
        />,
      );
      act(() => findButton(container, '打开弹窗').click());
      let event: KeyboardEvent | undefined;
      act(() => {
        event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
        window.dispatchEvent(event);
      });
      expect(document.querySelector('[data-testid="enhanced-modal-overlay"]')).toBeNull();
      expect(event?.defaultPrevented).toBe(true);
      expect(outer).not.toHaveBeenCalled();

      // 覆盖层关闭后，Esc 恢复冒泡，外层可正常退出预览
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      });
      expect(outer).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('keydown', outer);
    }
  });

  it('closes the modal overlay from the backdrop', () => {
    const container = mount(
      <ModalDrawerBlock
        block={makeModalBlock()}
        isSelected={false}
        previewMode
        onUpdateProps={() => {}}
      />,
    );
    act(() => findButton(container, '打开弹窗').click());
    const overlay = document.querySelector<HTMLElement>('[data-testid="enhanced-modal-overlay"]');
    expect(overlay).not.toBeNull();
    act(() => {
      overlay?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    expect(document.querySelector('[data-testid="enhanced-modal-overlay"]')).toBeNull();
  });

  it('renders drawer mode and closes from the cancel button', () => {
    const container = mount(
      <ModalDrawerBlock
        block={makeModalBlock({ mode: 'drawer', triggerLabel: '打开抽屉', title: '账号详情' })}
        isSelected={false}
        previewMode
        onUpdateProps={() => {}}
      />,
    );
    act(() => findButton(container, '打开抽屉').click());
    const overlay = document.querySelector<HTMLElement>('[data-testid="enhanced-modal-overlay"]');
    expect(overlay?.dataset.enhancedOverlay).toBe('drawer');
    expect(overlay?.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('账号详情');

    act(() => findButton(overlay as HTMLElement, '取消').click());
    expect(document.querySelector('[data-testid="enhanced-modal-overlay"]')).toBeNull();
  });
});

describe('dropdown option utilities', () => {
  it('flattens cascaded options into leaves with full paths', () => {
    const leaves = flattenDropdownOptions(DROPDOWN_OPTIONS);
    expect(leaves.map((leaf) => leaf.option.value)).toEqual([
      'river-bridge',
      'river-ferry',
      'bay-tide',
      'group',
    ]);
    expect(leaves[0]?.path.map((option) => option.label)).toEqual([
      '河岸片区',
      '河岸白桥站',
    ]);
  });

  it('finds paths and formats cascaded labels', () => {
    const path = findDropdownOptionPath(DROPDOWN_OPTIONS, 'river-ferry');
    expect(path?.map((option) => option.value)).toEqual(['river', 'river-ferry']);
    expect(path ? optionPathLabel(path) : null).toBe('河岸片区 / 河岸渡口站');
    expect(findDropdownOptionPath(DROPDOWN_OPTIONS, 'missing')).toBeNull();
  });

  it('normalizes single and multiple values', () => {
    expect(normalizeDropdownValues(undefined, true)).toEqual([]);
    expect(normalizeDropdownValues('', false)).toEqual([]);
    expect(normalizeDropdownValues('group', false)).toEqual(['group']);
    expect(normalizeDropdownValues(['group', ''], true)).toEqual(['group']);
    expect(normalizeDropdownValues(['group', 'bay'], false)).toEqual(['group']);
  });

  it('patches, removes and appends options immutably', () => {
    const patched = patchOptionAt(DROPDOWN_OPTIONS, [0, 1], { label: '渡口分站' });
    expect(patched[0]?.children?.[1]?.label).toBe('渡口分站');
    expect(DROPDOWN_OPTIONS[0]?.children?.[1]?.label).toBe('河岸渡口站');

    const removed = removeOptionAt(DROPDOWN_OPTIONS, [0, 0]);
    expect(removed[0]?.children?.map((option) => option.value)).toEqual(['river-ferry']);
    expect(DROPDOWN_OPTIONS[0]?.children).toHaveLength(2);

    const added = addChildAt(DROPDOWN_OPTIONS, [2], { label: '新子项', value: 'new-child' });
    expect(added[2]?.children?.map((option) => option.value)).toEqual(['new-child']);
    expect(DROPDOWN_OPTIONS[2]?.children).toBeUndefined();
  });
});

describe('DropdownSelectBlock', () => {
  it('selects a cascaded leaf in preview mode', () => {
    const calls: Array<Partial<DropdownSelectProps>> = [];
    const container = mount(
      <DropdownSelectBlock
        block={makeDropdownBlock()}
        isSelected={false}
        previewMode
        onUpdateProps={(patch) => calls.push(patch)}
      />,
    );
    const trigger = container.querySelector<HTMLElement>('[data-testid="dropdown-trigger"]');
    expect(trigger).not.toBeNull();
    act(() => trigger?.click());
    let panel = container.querySelector<HTMLElement>('[data-testid="dropdown-panel"]');
    expect(panel?.textContent).toContain('河岸片区');

    act(() => {
      panel?.querySelector<HTMLButtonElement>('button[data-option-value="river"]')?.click();
    });
    panel = container.querySelector<HTMLElement>('[data-testid="dropdown-panel"]');
    expect(panel?.textContent).toContain('河岸渡口站');

    act(() => {
      panel?.querySelector<HTMLButtonElement>('button[data-option-value="river-ferry"]')?.click();
    });
    expect(calls[calls.length - 1]).toEqual({ value: 'river-ferry' });
    expect(container.querySelector('[data-testid="dropdown-panel"]')).toBeNull();
    expect(trigger?.textContent).toContain('河岸片区 / 河岸渡口站');
  });

  it('supports multiple selection chips and chip removal', () => {
    const calls: Array<Partial<DropdownSelectProps>> = [];
    const container = mount(
      <DropdownSelectBlock
        block={makeDropdownBlock({ multiple: true, value: ['river-bridge'] })}
        isSelected={false}
        previewMode
        onUpdateProps={(patch) => calls.push(patch)}
      />,
    );
    const trigger = container.querySelector<HTMLElement>('[data-testid="dropdown-trigger"]');
    expect(trigger?.textContent).toContain('河岸片区 / 河岸白桥站');

    act(() => trigger?.click());
    const panel = container.querySelector<HTMLElement>('[data-testid="dropdown-panel"]');
    act(() => {
      panel?.querySelector<HTMLButtonElement>('button[data-option-value="group"]')?.click();
    });
    expect(calls[calls.length - 1]).toEqual({ value: ['river-bridge', 'group'] });
    expect(trigger?.textContent).toContain('总馆');

    const removeChip = trigger?.querySelector<HTMLButtonElement>(
      'button[title="移除 河岸片区 / 河岸白桥站"]',
    );
    act(() => removeChip?.click());
    expect(calls[calls.length - 1]).toEqual({ value: ['group'] });
    expect(trigger?.textContent).not.toContain('河岸白桥站');
  });

  it('filters cascaded leaves by keyword', () => {
    const calls: Array<Partial<DropdownSelectProps>> = [];
    const container = mount(
      <DropdownSelectBlock
        block={makeDropdownBlock({ searchable: true })}
        isSelected={false}
        previewMode
        onUpdateProps={(patch) => calls.push(patch)}
      />,
    );
    act(() => container.querySelector<HTMLElement>('[data-testid="dropdown-trigger"]')?.click());
    const search = container.querySelector<HTMLInputElement>('input[aria-label="搜索选项"]');
    expect(search).not.toBeNull();
    if (search) setInputValue(search, '渡口');

    const results = container.querySelector<HTMLElement>('[data-testid="dropdown-search-results"]');
    expect(results?.textContent).toContain('河岸片区 / 河岸渡口站');
    expect(results?.textContent).not.toContain('西湾潮汐站');

    act(() => {
      results?.querySelector<HTMLButtonElement>('button[data-option-value="river-ferry"]')?.click();
    });
    expect(calls[calls.length - 1]).toEqual({ value: 'river-ferry' });
  });

  it('quick-edits options in edit mode', () => {
    const calls: Array<Partial<DropdownSelectProps>> = [];
    const container = mount(
      <DropdownSelectBlock
        block={makeDropdownBlock()}
        isSelected
        previewMode={false}
        onUpdateProps={(patch) => calls.push(patch)}
      />,
    );

    act(() => findButton(container, '新增选项').click());
    const addCall = calls[calls.length - 1] as Partial<DropdownSelectProps>;
    expect(addCall.options).toHaveLength(DROPDOWN_OPTIONS.length + 1);

    act(() => findButtonByTitle(container, '删除选项 总馆').click());
    const removeCall = calls[calls.length - 1] as Partial<DropdownSelectProps>;
    expect(removeCall.options?.map((option) => option.value)).toEqual(['river', 'bay']);

    act(() => findButtonByTitle(container, '为 河岸片区 添加子项').click());
    const childCall = calls[calls.length - 1] as Partial<DropdownSelectProps>;
    expect(childCall.options?.[0]?.children).toHaveLength(3);

    const labelInput = container.querySelector<HTMLInputElement>('input[placeholder="选项文案"]');
    expect(labelInput).not.toBeNull();
    if (labelInput) commitInput(labelInput, '显示事业部');
    const renameCall = calls[calls.length - 1] as Partial<DropdownSelectProps>;
    expect(renameCall.options?.[0]?.label).toBe('显示事业部');
  });
});

describe('TooltipFieldBlock', () => {
  it('shows the popover on click and closes with Escape', () => {
    const container = mount(
      <TooltipFieldBlock
        block={makeTooltipBlock()}
        isSelected={false}
        previewMode
        onUpdateProps={() => {}}
      />,
    );
    expect(container.querySelector('[data-testid="tooltip-popover"]')).toBeNull();
    act(() => findButtonByTitle(container, '查看字段说明').click());
    const popover = container.querySelector<HTMLElement>('[data-testid="tooltip-popover"]');
    expect(popover?.textContent).toContain('库存口径说明');
    expect(popover?.textContent).toContain('含账号订阅费');

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(container.querySelector('[data-testid="tooltip-popover"]')).toBeNull();
  });

  it('shows the popover on hover and hides it on mouse leave', () => {
    const container = mount(
      <TooltipFieldBlock
        block={makeTooltipBlock({ trigger: 'hover' })}
        isSelected
        previewMode={false}
        onUpdateProps={() => {}}
      />,
    );
    expect(container.textContent).toContain('触发方式：鼠标悬浮信息图标');
    const section = container.querySelector('section');
    expect(section).not.toBeNull();

    act(() => {
      section?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });
    expect(container.querySelector('[data-testid="tooltip-popover"]')).not.toBeNull();

    act(() => {
      section?.dispatchEvent(
        new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }),
      );
    });
    expect(container.querySelector('[data-testid="tooltip-popover"]')).toBeNull();
  });
});

describe('excel CSV helpers', () => {
  it('builds a BOM-prefixed CSV with escaping and boolean labels', () => {
    const csv = buildExcelCsv(
      [
        { key: 'name', title: '班次名称' },
        { key: 'amount', title: '金额（元）' },
        { key: 'confirmed', title: '已确认' },
      ],
      [
        { name: '书车,馆配', amount: 420, confirmed: true },
        { name: '含"引号"', amount: null, confirmed: false },
      ],
    );
    expect(csv.startsWith('\ufeff')).toBe(true);
    expect(csv).toContain('班次名称,金额（元）,已确认\r\n');
    expect(csv).toContain('"书车,馆配",420,是');
    expect(csv).toContain('"含""引号""",,否');
    expect(csv.split('\r\n')).toHaveLength(3);
  });

  it('exports headers only when there are no sample rows', () => {
    expect(buildExcelCsv([{ key: 'a', title: 'A' }], [])).toBe('\ufeffA');
  });

  it('normalizes download names to csv', () => {
    expect(resolveExcelDownloadName('书车调度明细.xlsx')).toBe('书车调度明细.csv');
    expect(resolveExcelDownloadName('report.XLS')).toBe('report.csv');
    expect(resolveExcelDownloadName('already.csv')).toBe('already.csv');
    expect(resolveExcelDownloadName('   ')).toBe('导出数据.csv');
  });
});

describe('ExcelActionBlock', () => {
  it('downloads a generated CSV from preview mode', async () => {
    const { create } = stubDownloadUrl();
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const container = mount(
      <ExcelActionBlock
        block={makeExcelBlock()}
        isSelected={false}
        previewMode
        onUpdateProps={() => {}}
      />,
    );
    await act(async () => {
      findButton(container, '导出明细').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(create).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    const blob = create.mock.calls[0]?.[0];
    expect(blob?.type).toBe('text/csv;charset=utf-8');
    const bytes = blob ? new Uint8Array(await blob.arrayBuffer()) : new Uint8Array();
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = blob ? await readBlob(blob) : '';
    expect(text).toContain('班次名称,金额（元）');
    expect(text).toContain('馆配车辆,420');
    expect(container.textContent).toContain('已生成并下载 书车调度明细.csv');
  });

  it('BUG-020 上传成功提示渲染在块底部通栏状态条并靠右显示', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ name: '模板.csv', path: 'assets/excel/模板.csv' }),
    }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const container = mount(
      <ExcelActionBlock
        block={makeExcelBlock()}
        isSelected
        previewMode={false}
        onUpdateProps={() => {}}
      />,
    );
    const input = container.querySelector<HTMLInputElement>('[data-testid="excel-template-upload"]');
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['a'], '模板.csv')] });
    await act(async () => {
      input?.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 30));
    });

    const section = container.querySelector('section') as HTMLElement;
    const status = section.querySelector<HTMLElement>('[data-testid="excel-action-status"]');
    expect(status).not.toBeNull();
    expect(status?.textContent).toContain('模板已上传：模板.csv');
    expect(status?.className).toContain('text-right');
    // 状态条是 section 的直接子节点，而不是留在左侧「模板文件」行内
    expect(status?.parentElement).toBe(section);
    expect(section.lastElementChild).toBe(status);
  });

  it('falls back to the generated CSV when a bound template fails', async () => {
    const { create } = stubDownloadUrl();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const fetchMock = vi.fn(async () => ({ ok: false, status: 404 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const container = mount(
      <ExcelActionBlock
        block={makeExcelBlock({ templateAssetPath: 'assets/excel/模板.csv' })}
        isSelected={false}
        previewMode
        onUpdateProps={() => {}}
      />,
    );
    await act(async () => {
      findButton(container, '导出明细').click();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });

    expect(fetchMock).toHaveBeenCalledWith('/api/workspace/assets/excel/%E6%A8%A1%E6%9D%BF.csv');
    expect(container.textContent).toContain('模板下载失败，已改为按当前配置生成：HTTP 404');
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('uploads a template file and writes back its asset path', async () => {
    const calls: Array<Partial<ExcelActionProps>> = [];
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ name: '模板.csv', path: 'assets/excel/模板.csv' }),
    }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const container = mount(
      <ExcelActionBlock
        block={makeExcelBlock()}
        isSelected
        previewMode={false}
        onUpdateProps={(patch) => calls.push(patch)}
      />,
    );
    const input = container.querySelector<HTMLInputElement>('[data-testid="excel-template-upload"]');
    expect(input).not.toBeNull();
    const file = new File(['a,b\r\n1,2'], '模板.csv', { type: 'text/csv' });
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });

    await act(async () => {
      input?.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 30));
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/workspace/assets/excel',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(calls.some((patch) => patch.templateAssetPath === 'assets/excel/模板.csv')).toBe(true);
    expect(container.textContent).toContain('模板已上传：模板.csv');
  });

  it('edits columns, rows and cells in edit mode', () => {
    const calls: Array<Partial<ExcelActionProps>> = [];
    const container = mount(
      <ExcelActionBlock
        block={makeExcelBlock()}
        isSelected
        previewMode={false}
        onUpdateProps={(patch) => calls.push(patch)}
      />,
    );

    act(() => findButton(container, '加一列').click());
    let last = calls[calls.length - 1] as Partial<ExcelActionProps>;
    expect(last.columns).toHaveLength(3);
    expect(last.columns?.[2]?.key).toBe('field3');

    act(() => findButton(container, '加一行').click());
    last = calls[calls.length - 1] as Partial<ExcelActionProps>;
    expect(last.sampleRows).toHaveLength(2);

    const cell = container.querySelector<HTMLInputElement>('input[placeholder="班次名称"]');
    expect(cell).not.toBeNull();
    if (cell) commitInput(cell, '预约配送');
    last = calls[calls.length - 1] as Partial<ExcelActionProps>;
    expect(last.sampleRows?.[0]?.name).toBe('预约配送');

    act(() => findButtonByTitle(container, '删除此行').click());
    last = calls[calls.length - 1] as Partial<ExcelActionProps>;
    expect(last.sampleRows).toHaveLength(0);
  });

  it('removes a column together with its sample cells', () => {
    const calls: Array<Partial<ExcelActionProps>> = [];
    const container = mount(
      <ExcelActionBlock
        block={makeExcelBlock()}
        isSelected
        previewMode={false}
        onUpdateProps={(patch) => calls.push(patch)}
      />,
    );
    act(() => findButtonByTitle(container, '删除列 金额（元）').click());
    const last = calls[calls.length - 1] as Partial<ExcelActionProps>;
    expect(last.columns?.map((column) => column.key)).toEqual(['name']);
    expect(last.sampleRows?.[0]).not.toHaveProperty('amount');
  });

  it('unbinds an uploaded template', () => {
    const calls: Array<Partial<ExcelActionProps>> = [];
    const container = mount(
      <ExcelActionBlock
        block={makeExcelBlock({ templateAssetPath: 'assets/excel/模板.csv' })}
        isSelected
        previewMode={false}
        onUpdateProps={(patch) => calls.push(patch)}
      />,
    );
    act(() => findButton(container, '解除绑定').click());
    expect(calls[calls.length - 1]).toEqual({ templateAssetPath: '' });
  });
});

describe('enhanced property editors', () => {
  it('registers an editor for every enhanced block type', () => {
    expect(Object.keys(ENHANCED_PROPERTY_EDITORS).sort()).toEqual([...ENHANCED_BLOCK_TYPES].sort());
  });

  it('renders the matching editor by block type', () => {
    const modal = mount(<EnhancedPropertyEditor block={makeModalBlock()} />);
    const dropdown = mount(<EnhancedPropertyEditor block={makeDropdownBlock()} />);
    const tooltip = mount(<EnhancedPropertyEditor block={makeTooltipBlock()} />);
    const excel = mount(<EnhancedPropertyEditor block={makeExcelBlock()} />);
    expect(modal.textContent).toContain('弹窗 / 抽屉');
    expect(dropdown.textContent).toContain('下拉选择');
    expect(tooltip.textContent).toContain('悬浮字段');
    expect(excel.textContent).toContain('Excel 配置');
  });

  it('edits modal metadata and fields', () => {
    const calls: Array<Record<string, unknown>> = [];
    const container = mount(
      <ModalDrawerEditor block={makeModalBlock()} onUpdateProps={(patch) => calls.push(patch)} />,
    );
    expect(container.textContent).toContain('弹窗字段（2）');

    const titleInput = [...container.querySelectorAll('input')].find(
      (input) => input.value === '编辑账号',
    );
    expect(titleInput).toBeDefined();
    if (titleInput) commitInput(titleInput, '新增调度规则');
    expect(calls[calls.length - 1]).toEqual({ title: '新增调度规则' });

    const widthInput = [...container.querySelectorAll('input')].find(
      (input) => input.value === '520',
    );
    expect(widthInput).toBeDefined();
    if (widthInput) commitInput(widthInput, '2000');
    expect(calls[calls.length - 1]).toEqual({ width: 1080 });

    act(() => findButton(container, '加字段').click());
    const fieldCall = calls[calls.length - 1] as { fields?: unknown[] };
    expect(fieldCall.fields).toHaveLength(3);

    const required = container.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(required?.checked).toBe(true);
    act(() => required?.click());
    const requiredCall = calls[calls.length - 1] as {
      fields?: Array<{ required?: boolean }>;
    };
    expect(requiredCall.fields?.[0]?.required).toBe(false);
  });

  it('edits dropdown switches and cascaded options', () => {
    const calls: Array<Partial<DropdownSelectProps>> = [];
    const container = mount(
      <DropdownSelectEditor block={makeDropdownBlock()} onUpdateProps={(patch) => calls.push(patch)} />,
    );

    const multipleSwitch = container.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="允许多选"]',
    );
    expect(multipleSwitch).not.toBeNull();
    act(() => multipleSwitch?.click());
    expect(calls[calls.length - 1]).toEqual({ multiple: true, value: [] });

    act(() => findButton(container, '加选项').click());
    const addCall = calls[calls.length - 1] as Partial<DropdownSelectProps>;
    expect(addCall.options).toHaveLength(DROPDOWN_OPTIONS.length + 1);

    act(() => findButtonByTitle(container, '为 河岸片区 添加子项').click());
    const childCall = calls[calls.length - 1] as Partial<DropdownSelectProps>;
    expect(childCall.options?.[0]?.children).toHaveLength(3);
  });

  it('edits tooltip trigger, required flag and content', () => {
    const calls: Array<Partial<TooltipFieldProps>> = [];
    const container = mount(
      <TooltipFieldEditor
        block={makeTooltipBlock({ trigger: 'hover' })}
        onUpdateProps={(patch) => calls.push(patch)}
      />,
    );

    act(() => findButton(container, '点击').click());
    expect(calls[calls.length - 1]).toEqual({ trigger: 'click' });

    const requiredSwitch = container.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="必填标记"]',
    );
    act(() => requiredSwitch?.click());
    expect(calls[calls.length - 1]).toEqual({ required: false });

    const content = container.querySelector<HTMLTextAreaElement>('textarea');
    expect(content).not.toBeNull();
    if (content) commitInput(content, '新的口径说明');
    expect(calls[calls.length - 1]).toEqual({ popoverContent: '新的口径说明' });
  });

  it('edits excel metadata, columns and rows', () => {
    const calls: Array<Partial<ExcelActionProps>> = [];
    const container = mount(
      <ExcelActionEditor block={makeExcelBlock()} onUpdateProps={(patch) => calls.push(patch)} />,
    );

    const buttonTextInput = [...container.querySelectorAll('input')].find(
      (input) => input.value === '导出明细',
    );
    expect(buttonTextInput).toBeDefined();
    if (buttonTextInput) commitInput(buttonTextInput, '下载明细');
    expect(calls[calls.length - 1]).toEqual({ buttonText: '下载明细' });

    act(() => findButton(container, '加一列').click());
    expect((calls[calls.length - 1] as Partial<ExcelActionProps>).columns).toHaveLength(3);

    act(() => findButton(container, '加一行').click());
    expect((calls[calls.length - 1] as Partial<ExcelActionProps>).sampleRows).toHaveLength(2);
  });

  it('edits adaptive layout toggles, spans and min height', () => {
    const layouts: BlockLayout[] = [];
    const container = mount(
      <EnhancedLayoutEditor
        layout={{ fillRemaining: true }}
        onChange={(layout) => layouts.push(layout)}
      />,
    );
    expect(container.textContent).toContain('自适应布局');

    const responsive = container.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="宽度自适应"]',
    );
    act(() => responsive?.click());
    expect(layouts[layouts.length - 1]).toEqual({ fillRemaining: true, responsive: true });

    const spanSelect = container.querySelector<HTMLSelectElement>('select');
    expect(spanSelect).not.toBeNull();
    if (spanSelect) setSelectValue(spanSelect, '6');
    expect(layouts[layouts.length - 1]).toEqual({ fillRemaining: true, colSpan: 6 });

    const minHeightInput = container.querySelector<HTMLInputElement>('input[type="number"]');
    expect(minHeightInput).not.toBeNull();
    if (minHeightInput) commitInput(minHeightInput, '360');
    expect(layouts[layouts.length - 1]).toEqual({ fillRemaining: true, minHeight: 360 });

    const fillSwitch = container.querySelector<HTMLButtonElement>(
      'button[role="switch"][aria-label="撑满剩余空间"]',
    );
    act(() => fillSwitch?.click());
    expect(layouts[layouts.length - 1]).toEqual({ fillRemaining: false });
  });
});

describe('enhanced block registry', () => {
  it('exposes all four enhanced block definitions', () => {
    expect([...ENHANCED_BLOCK_TYPES]).toEqual([
      'modal-drawer',
      'dropdown-select',
      'tooltip-field',
      'excel-action',
    ]);

    for (const type of ENHANCED_BLOCK_TYPES) {
      const definition = ENHANCED_BLOCK_DEFINITIONS[type];
      expect(definition.type).toBe(type);
      expect(definition.label).toBeTruthy();
      expect(definition.description).toBeTruthy();
      expect(typeof definition.renderer).toBe('function');
      expect(definition.defaultProps).toBeTruthy();
      expect(isEnhancedBlockType(type)).toBe(true);
    }

    expect(isEnhancedBlockType('DataTable')).toBe(false);
    expect(isEnhancedBlockType(undefined)).toBe(false);
  });

  it('ships usable demo props for each enhanced block', () => {
    const dropdownProps = ENHANCED_BLOCK_DEFINITIONS['dropdown-select'].defaultProps;
    expect(dropdownProps.options.length).toBeGreaterThan(0);
    const modalProps = ENHANCED_BLOCK_DEFINITIONS['modal-drawer'].defaultProps;
    expect(modalProps.fields?.length).toBeGreaterThan(0);
    const excelProps = ENHANCED_BLOCK_DEFINITIONS['excel-action'].defaultProps;
    expect(excelProps.columns.length).toBeGreaterThan(0);
    expect(excelProps.sampleRows.length).toBeGreaterThan(0);
    const tooltipProps = ENHANCED_BLOCK_DEFINITIONS['tooltip-field'].defaultProps;
    expect(tooltipProps.popoverContent).toBeTruthy();
  });
});
