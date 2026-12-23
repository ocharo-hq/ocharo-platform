import { watch } from 'vue';

import { useRecoveryCopy, type RecoveryCopyControls } from '../common/UseRecoveryCopy';
import type { RevisionedRow, RevisionedRowsControls, RowDifference, RowEdits } from './UseRevisionedRows';

/** Represents a sheet's kept copy, which opens with the sheet's first read. */
export type SheetRecoveryControls<TRow, TDifference> = Omit<
  RecoveryCopyControls<RowEdits<TRow, TDifference>[]>,
  'open'
>;

/** A stored value as kept rows; an entry that is not their shape is left out. */
function readRows<TEdits extends RowEdits<RevisionedRow>>(stored: unknown): TEdits[] {
  if (!Array.isArray(stored)) return [];
  return (stored as Partial<TEdits>[]).filter(
    (entry): entry is TEdits =>
      typeof entry?.base?.id === 'string' && typeof entry.base.revision === 'number' && entry.row?.id === entry.base.id,
  );
}

/** Manages this tab's copy of a sheet's unsaved rows, kept under `key`. */
export function useSheetRecovery<TRow extends RevisionedRow, TDifference extends RowDifference>(
  key: string,
  sheet: RevisionedRowsControls<TRow, TDifference>,
): SheetRecoveryControls<TRow, TDifference> {
  const { offered, open, restore, discard } = useRecoveryCopy<RowEdits<TRow, TDifference>[]>({
    edits() {
      const edits = sheet.edits();
      return edits.length ? edits : null;
    },
    read(stored) {
      const kept = readRows<RowEdits<TRow, TDifference>>(stored).filter(sheet.changes);
      return kept.length ? kept : null;
    },
    restore: (kept) => kept.forEach(sheet.restore),
  });
  watch(sheet.loaded, (loaded) => {
    if (loaded) open(key);
  });
  return { offered, restore, discard };
}
