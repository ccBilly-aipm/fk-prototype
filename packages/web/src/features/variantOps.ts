import { cloneBlocksWithIds, createId } from '@fk/shared';
import type { PageDocument, PageVariant } from '@fk/shared';
import { api } from '../api/client';
import { useEditorStore } from '../store/editorStore';

async function flushPendingEdits(): Promise<boolean> {
  return useEditorStore.getState().saveNow();
}

async function persist(next: PageDocument): Promise<boolean> {
  useEditorStore.setState({ currentPage: next, past: [], future: [], saveStatus: 'saving' });
  try {
    const saved = await api.savePage(next.id, next);
    useEditorStore.setState({ currentPage: saved, saveStatus: 'saved' });
    return true;
  } catch {
    useEditorStore.setState({ saveStatus: 'error' });
    return false;
  }
}

function copyNameOf(name: string, existingNames: string[]): string {
  const base = `${name.replace(/（副本(\s*\d+)?）$/, '')}（副本）`;
  if (!existingNames.includes(base)) return base;
  let index = 2;
  while (existingNames.includes(`${base.slice(0, -1)}${index}）`)) index += 1;
  return `${base.slice(0, -1)}${index}）`;
}

export async function duplicateVariant(variantId: string, options: { activate?: boolean } = {}): Promise<string | null> {
  if (!(await flushPendingEdits())) return null;
  const { currentPage, activeVariantId } = useEditorStore.getState();
  if (!currentPage) return null;
  const source = currentPage.variants.find((variant) => variant.id === variantId);
  if (!source) return null;

  const copy: PageVariant = {
    id: createId('v'),
    name: copyNameOf(
      source.name,
      currentPage.variants.map((variant) => variant.name),
    ),
    blocks: cloneBlocksWithIds(source.blocks, createId),
  };
  const variants = [...currentPage.variants];
  variants.splice(variants.findIndex((variant) => variant.id === variantId) + 1, 0, copy);
  const activate = options.activate ?? false;
  const next: PageDocument = {
    ...currentPage,
    variants,
    updatedAt: new Date().toISOString(),
  };

  useEditorStore.setState({
    activeVariantId: activate ? copy.id : activeVariantId,
    selectedBlockId: activate ? null : useEditorStore.getState().selectedBlockId,
  });
  const ok = await persist(next);
  return ok ? copy.id : null;
}

export async function renameVariant(variantId: string, name: string): Promise<boolean> {
  const trimmed = name.trim();
  if (!trimmed) return false;
  if (!(await flushPendingEdits())) return false;
  const { currentPage } = useEditorStore.getState();
  if (!currentPage) return false;
  const target = currentPage.variants.find((variant) => variant.id === variantId);
  if (!target || target.name === trimmed) return false;

  const next: PageDocument = {
    ...currentPage,
    variants: currentPage.variants.map((variant) =>
      variant.id === variantId ? { ...variant, name: trimmed } : variant,
    ),
    updatedAt: new Date().toISOString(),
  };
  return persist(next);
}

export async function deleteVariant(variantId: string): Promise<boolean> {
  if (!(await flushPendingEdits())) return false;
  const { currentPage, activeVariantId } = useEditorStore.getState();
  if (!currentPage || currentPage.variants.length <= 1) return false;
  if (!currentPage.variants.some((variant) => variant.id === variantId)) return false;

  const variants = currentPage.variants.filter((variant) => variant.id !== variantId);
  const fallback = variants[0]!;
  const nextActiveId =
    currentPage.activeVariantId === variantId ? fallback.id : currentPage.activeVariantId;
  const next: PageDocument = {
    ...currentPage,
    variants,
    activeVariantId: nextActiveId,
    updatedAt: new Date().toISOString(),
  };
  const nextEditingId = activeVariantId === variantId ? fallback.id : activeVariantId;

  useEditorStore.setState({
    activeVariantId: nextEditingId,
    selectedBlockId: null,
  });
  return persist(next);
}
