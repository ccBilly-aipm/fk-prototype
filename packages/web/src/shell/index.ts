export * from './AppShellFrame';
export * from './ShellConfigPanel';
export * from './shellApi';
export {
  MIN_CONTENT_SLOT_HEIGHT,
  MIN_CONTENT_SLOT_WIDTH,
  SHELL_SAVE_DELAY_MS,
  defaultContentSlotSize,
  findNavItem,
  findNavItemByPageId,
  firstNavPageId,
  flattenNavItems,
  flushShellSave,
  hasPendingShellSave,
  resolveActiveNavId,
  resolveHeaderTitle,
  useShellStore,
} from '../store/shellStore';
export type { NavItemPatch, ShellSaveStatus, ShellState } from '../store/shellStore';
