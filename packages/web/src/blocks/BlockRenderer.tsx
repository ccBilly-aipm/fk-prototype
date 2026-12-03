import type { BlockNode } from '@fk/shared';
import { BlockSlotContext } from './blockSlots';
import type { BlockSlotApi } from './blockSlots';
import { PageHeaderBlock } from './PageHeaderBlock';
import { KpiGroupBlock } from './KpiGroupBlock';
import { StatusTabsBlock } from './StatusTabsBlock';
import { FilterBarBlock } from './FilterBarBlock';
import { DataTableBlock } from './DataTableBlock';
import { FormSectionBlock } from './FormSectionBlock';
import { GridContainerBlock } from './GridContainerBlock';
import { FreeHtmlBlock } from './FreeHtmlBlock';
import { DropdownSelectBlock } from './enhanced/DropdownSelectBlock';
import { ExcelActionBlock } from './enhanced/ExcelActionBlock';
import { ModalDrawerBlock } from './enhanced/ModalDrawerBlock';
import { TooltipFieldBlock } from './enhanced/TooltipFieldBlock';
import { ActionBarBlock, ChartBlock, NoticeBlock } from './BasicBlocks';

export interface BlockRendererProps {
  block: BlockNode;
  isSelected: boolean;
  onUpdateProps: (patch: Record<string, unknown>) => void;
  previewMode: boolean;
  refreshKey?: number;
  selectedBlockId?: string | null;
  onSelectBlock?: (blockId: string) => void;
  onUpdateBlockProps?: (blockId: string, patch: Record<string, unknown>) => void;
}

function BlockBody(props: BlockRendererProps) {
  const { block } = props;
  const common = {
    isSelected: props.isSelected,
    previewMode: props.previewMode,
    refreshKey: props.refreshKey,
  };

  switch (block.type) {
    case 'PageHeader':
      return <PageHeaderBlock {...common} block={block} onUpdateProps={props.onUpdateProps} />;
    case 'KpiGroup':
      return <KpiGroupBlock {...common} block={block} onUpdateProps={props.onUpdateProps} />;
    case 'Chart':
      return <ChartBlock {...common} block={block} onUpdateProps={props.onUpdateProps} />;
    case 'ActionBar':
      return <ActionBarBlock {...common} block={block} onUpdateProps={props.onUpdateProps} />;
    case 'Notice':
      return <NoticeBlock {...common} block={block} onUpdateProps={props.onUpdateProps} />;
    case 'StatusTabs':
      return <StatusTabsBlock {...common} block={block} onUpdateProps={props.onUpdateProps} />;
    case 'FilterBar':
      return <FilterBarBlock {...common} block={block} onUpdateProps={props.onUpdateProps} />;
    case 'DataTable':
      return <DataTableBlock {...common} block={block} onUpdateProps={props.onUpdateProps} />;
    case 'FormSection':
      return <FormSectionBlock {...common} block={block} onUpdateProps={props.onUpdateProps} />;
    case 'GridContainer':
      return <GridContainerBlock {...common} block={block} onUpdateProps={props.onUpdateProps} />;
    case 'FreeHtmlBlock':
      return <FreeHtmlBlock {...common} block={block} onUpdateProps={props.onUpdateProps} />;
    case 'modal-drawer':
      return <ModalDrawerBlock {...common} block={block} onUpdateProps={props.onUpdateProps} />;
    case 'dropdown-select':
      return <DropdownSelectBlock {...common} block={block} onUpdateProps={props.onUpdateProps} />;
    case 'tooltip-field':
      return <TooltipFieldBlock {...common} block={block} onUpdateProps={props.onUpdateProps} />;
    case 'excel-action':
      return <ExcelActionBlock {...common} block={block} onUpdateProps={props.onUpdateProps} />;
  }
}

export function BlockRenderer(props: BlockRendererProps) {
  const slotApi: BlockSlotApi = {
    renderBlock: (child) => (
      <BlockRenderer
        block={child}
        isSelected={child.id === props.selectedBlockId}
        onUpdateProps={(patch) => props.onUpdateBlockProps?.(child.id, patch)}
        previewMode={props.previewMode}
        refreshKey={props.refreshKey}
        selectedBlockId={props.selectedBlockId}
        onSelectBlock={props.onSelectBlock}
        onUpdateBlockProps={props.onUpdateBlockProps}
      />
    ),
  };

  return (
    <BlockSlotContext.Provider value={slotApi}>
      <BlockBody {...props} />
    </BlockSlotContext.Provider>
  );
}

export default BlockRenderer;
