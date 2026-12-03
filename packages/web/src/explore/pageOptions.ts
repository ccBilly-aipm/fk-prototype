import type { ProjectPageMeta } from '@fk/shared';

export interface TargetPageOption {
  label: string;
  value: string;
}

export function buildTargetPageOptions(
  pages: ProjectPageMeta[] | undefined,
  extraPageId?: string,
): TargetPageOption[] {
  const options = (pages ?? []).map((page) => ({ label: page.title, value: page.id }));
  const extra = extraPageId?.trim();
  if (extra && !options.some((option) => option.value === extra)) {
    options.push({ label: extra, value: extra });
  }
  return options;
}
