import { activeVariantOf } from '@fk/shared';
import type { BlockNode, PageDocument } from '@fk/shared';
import type { PreviewPageEntry } from '../../store/previewStore';
import { initialInteractions, isAllTab } from './filterRows';

/** Materialize model-backed runtime changes only for dirty detection and explicit save. */
export function previewDraftDocument({ draft, variantId }: PreviewPageEntry): PageDocument {
  const { doc, interactions } = draft;
  if (interactions === initialInteractions) return doc;
  const { drafts, filtersReset, selectedTabs, dropdowns, rowEdits } = interactions;
  const variant = activeVariantOf(doc, variantId);
  if (!variant) return doc;

  const materialize = (block: BlockNode): BlockNode => {
    if (block.hidden) return block;
    switch (block.type) {
      case 'FilterBar': {
        const values = drafts[block.id];
        if (!values && !filtersReset) return block;
        const items = block.props.items.map((item) => {
          const value = values?.[item.id] ?? (filtersReset ? '' : item.value);
          return value === (item.value ?? '') ? item : { ...item, value };
        });
        return { ...block, props: { ...block.props, items } };
      }
      case 'StatusTabs': {
        const activeTabId = selectedTabs[block.id] ??
          (filtersReset ? block.props.tabs.find(isAllTab)?.id : undefined);
        return activeTabId ? { ...block, props: { ...block.props, activeTabId } } : block;
      }
      case 'dropdown-select': {
        const selection = dropdowns[block.id];
        if (!selection) return block;
        const value = block.props.multiple ? selection : selection[0] ?? '';
        return { ...block, props: { ...block.props, value } };
      }
      case 'DataTable': {
        const patches = rowEdits[block.id];
        if (!patches) return block;
        const ids = new Set(block.props.rows.map(({ id }) => id));
        const rows = block.props.rows.map((row) => patches[row.id]
          ? { ...row, cells: { ...row.cells, ...patches[row.id] } }
          : row);
        const additions = Object.entries(patches).flatMap(([id, cells]) => ids.has(id) ? [] : [{ id, cells }]);
        return {
          ...block,
          props: {
            ...block.props,
            rows: [...rows, ...additions],
            ...(block.props.total === undefined ? {} : { total: block.props.total + additions.length }),
          },
        };
      }
      default:
        return block.children ? { ...block, children: block.children.map(materialize) } : block;
    }
  };
  return {
    ...doc,
    variants: doc.variants.map((item) => item === variant ? { ...item, blocks: item.blocks.map(materialize) } : item),
  };
}
