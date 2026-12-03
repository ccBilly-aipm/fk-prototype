import { createContext, useContext } from 'react';
import type { BlockNode } from '@fk/shared';
import type { PreviewPageDraft } from '../../store/previewStore';

interface PreviewPageContext {
  sessionId: symbol;
  pageId: string;
  draft: PreviewPageDraft;
  blocks: BlockNode[];
  editCopy: boolean;
}

export const PreviewContext = createContext<PreviewPageContext | null>(null);

export function usePreviewPage() {
  return useContext(PreviewContext);
}
