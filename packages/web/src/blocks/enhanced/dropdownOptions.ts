import type { DropdownOption } from '@fk/shared';

export interface DropdownLeaf {
  option: DropdownOption;
  path: DropdownOption[];
}

export function flattenDropdownOptions(options: DropdownOption[]): DropdownLeaf[] {
  const leaves: DropdownLeaf[] = [];
  const walk = (list: DropdownOption[], trail: DropdownOption[]) => {
    for (const option of list) {
      const path = [...trail, option];
      if (option.children && option.children.length > 0) walk(option.children, path);
      else leaves.push({ option, path });
    }
  };
  walk(options, []);
  return leaves;
}

export function findDropdownOptionPath(options: DropdownOption[], value: string): DropdownOption[] | null {
  for (const option of options) {
    if (option.value === value) return [option];
    if (option.children && option.children.length > 0) {
      const childPath = findDropdownOptionPath(option.children, value);
      if (childPath) return [option, ...childPath];
    }
  }
  return null;
}

export function optionPathLabel(path: DropdownOption[]): string {
  return path.map((option) => option.label).join(' / ');
}

export function normalizeDropdownValues(
  value: string | string[] | undefined,
  multiple: boolean,
): string[] {
  if (multiple) {
    if (Array.isArray(value)) return value.filter((item) => typeof item === 'string' && item !== '');
    return typeof value === 'string' && value !== '' ? [value] : [];
  }
  if (Array.isArray(value)) return value.slice(0, 1);
  return typeof value === 'string' && value !== '' ? [value] : [];
}

export function patchOptionAt(
  options: DropdownOption[],
  path: number[],
  patch: Partial<DropdownOption>,
): DropdownOption[] {
  const [head, ...rest] = path;
  if (head === undefined) return options;
  return options.map((option, index) => {
    if (index !== head) return option;
    if (rest.length === 0) return { ...option, ...patch };
    if (!option.children) return option;
    return { ...option, children: patchOptionAt(option.children, rest, patch) };
  });
}

export function removeOptionAt(options: DropdownOption[], path: number[]): DropdownOption[] {
  const [head, ...rest] = path;
  if (head === undefined) return options;
  if (rest.length === 0) return options.filter((_, index) => index !== head);
  return options.map((option, index) => {
    if (index !== head || !option.children) return option;
    return { ...option, children: removeOptionAt(option.children, rest) };
  });
}

export function addChildAt(
  options: DropdownOption[],
  path: number[],
  child: DropdownOption,
): DropdownOption[] {
  const [head, ...rest] = path;
  if (head === undefined) return options;
  return options.map((option, index) => {
    if (index !== head) return option;
    if (rest.length === 0) return { ...option, children: [...(option.children ?? []), child] };
    if (!option.children) return option;
    return { ...option, children: addChildAt(option.children, rest, child) };
  });
}
