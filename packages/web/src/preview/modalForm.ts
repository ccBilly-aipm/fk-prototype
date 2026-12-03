import { createContext } from 'react';
import type { CellValue } from '@fk/shared';
import type { RowPatch } from '../features/preview/filterRows';

export const ModalFormContext = createContext<{
  values: RowPatch;
  setValue: (id: string, value: CellValue) => void;
} | null>(null);
