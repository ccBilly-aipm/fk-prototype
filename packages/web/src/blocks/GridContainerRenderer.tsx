import type { BlockComponentProps } from './types';
import { BlockRenderer } from './BlockRenderer';
import { GridContainerBlock } from './GridContainerBlock';

export function GridContainerRenderer(props: BlockComponentProps<'GridContainer'>) {
  return (
    <GridContainerBlock
      {...props}
      renderBlock={(child) => (
        <BlockRenderer
          block={child}
          isSelected={false}
          onUpdateProps={() => undefined}
          previewMode
          refreshKey={props.refreshKey}
        />
      )}
    />
  );
}

export default GridContainerRenderer;
