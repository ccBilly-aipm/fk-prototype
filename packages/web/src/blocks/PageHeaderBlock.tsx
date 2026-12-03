import { ChevronRight } from 'lucide-react';
import { usePreviewPage } from '../features/preview/previewContext';
import type { BlockComponentProps } from './types';
import { usePreviewButton } from '../preview/PreviewRuntime';
import { ActionButton, InlineText } from './ui';

export function PageHeaderBlock({ block, onUpdateProps, previewMode }: BlockComponentProps<'PageHeader'>) {
  const { breadcrumb, title, description, actions } = block.props;
  const preview = usePreviewPage();
  const editable = !previewMode || !!preview?.editCopy;

  const dispatch = usePreviewButton(previewMode, block.id);

  return (
    <div className="@container">
      <section className="rounded-md border border-line bg-white px-5 py-4">
        {breadcrumb.length > 0 && (
          <nav aria-label="面包屑" className="mb-2 flex flex-wrap items-center gap-1 text-xs text-ink-4">
            {breadcrumb.map((crumb, index) => (
              <span key={`${crumb}-${index}`} className="flex items-center gap-1">
                {index > 0 && <ChevronRight size={12} className="text-line-strong" />}
                <span className={index === breadcrumb.length - 1 ? 'text-ink-2' : undefined}>{crumb}</span>
              </span>
            ))}
          </nav>
        )}
        <div className="flex flex-col gap-3 @min-[720px]:flex-row @min-[720px]:items-start @min-[720px]:justify-between">
          <div className="min-w-0 flex-1">
            <InlineText
              value={title}
              editable={editable}
              onCommit={(value) => onUpdateProps({ title: value })}
              className="text-[20px] font-semibold leading-7 text-ink"
            />
            {description !== undefined && description !== '' && (
              <InlineText
                value={description}
                editable={editable}
                multiline
                onCommit={(value) => onUpdateProps({ description: value })}
                className="mt-1 block max-w-4xl text-[13px] leading-6 text-ink-4"
              />
            )}
          </div>
          {actions.length > 0 && (
            <div className="flex shrink-0 flex-wrap items-center gap-2 @min-[720px]:justify-end">
              {actions.map((action) => (
                <ActionButton key={action.id} action={action} onClick={dispatch && (() => dispatch(action))} />
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export default PageHeaderBlock;
