import { watch } from 'vue';

import type { CollectionDraft } from '../../domain/catalogue/CollectionExtensions';
import { useRecoveryCopy, type RecoveryCopyControls } from '../common/UseRecoveryCopy';
import type { CollectionEdits, CollectionFormControls } from './UseCollectionForm';
import type { CollectionsControls } from './UseCollections';

/** A stored value as kept edits, or null when it is not their shape. */
function readEdits(stored: unknown): CollectionEdits | null {
  const copy = stored as Partial<CollectionEdits> | null;
  const isDraft = (value: CollectionDraft | undefined) =>
    typeof value?.names?.uz === 'string' && Array.isArray(value.productIds);
  return copy && isDraft(copy.base) && isDraft(copy.draft) ? (copy as CollectionEdits) : null;
}

/** Manages this tab's copy of the open collection's unsaved edits, which opens with the list's first read. */
export function useCollectionRecovery(
  form: CollectionFormControls,
  list: Pick<CollectionsControls, 'loaded'>,
): Omit<RecoveryCopyControls<CollectionEdits>, 'open'> {
  const { offered, open, restore, discard } = useRecoveryCopy<CollectionEdits>({
    edits: form.edits,
    read(stored) {
      const kept = readEdits(stored);
      return kept && form.changes(kept) ? kept : null;
    },
    restore: form.restoreEdits,
  });
  watch(list.loaded, (loaded) => {
    if (loaded) open('collection');
  });
  return { offered, restore, discard };
}
