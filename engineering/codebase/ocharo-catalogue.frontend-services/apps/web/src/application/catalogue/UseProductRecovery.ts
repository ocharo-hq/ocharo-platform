import { computed } from 'vue';

import { MergeExtensions } from '../../domain/catalogue/MergeExtensions';
import { useRecoveryCopy } from '../common/UseRecoveryCopy';
import { ProductInputExtensions } from './ProductInputExtensions';
import type { ProductEditorControls, ProductEdits } from './UseProductEditor';

/** A stored value as kept edits, or null when it is not their shape. */
function readEdits(stored: unknown): ProductEdits | null {
  const copy = stored as Partial<ProductEdits> | null;
  const isInput = (value: ProductEdits['input'] | undefined) =>
    typeof value?.locales === 'object' && Array.isArray(value.sizes) && Array.isArray(value.issues);
  return copy && isInput(copy.base) && isInput(copy.input) ? (copy as ProductEdits) : null;
}

/** Manages this tab's copy of the open product's unsaved edits. */
export function useProductRecovery(editor: ProductEditorControls) {
  const copy = useRecoveryCopy<ProductEdits>({
    edits: () =>
      editor.draft.value && editor.dirty.value
        ? { base: editor.base(), input: MergeExtensions.copy(editor.draft.value) }
        : null,
    read(stored) {
      const kept = readEdits(stored);
      const loaded = editor.base();
      return kept && ProductInputExtensions.differences(loaded, kept.input, loaded).length ? kept : null;
    },
    restore: editor.restoreEdits,
  });
  return {
    ...copy,
    /** Whether the product was saved after the offered edits began. */
    outdated: computed(() => {
      const revision = editor.detail.value?.revision;
      return revision !== undefined && copy.offered.value?.base.expectedRevision !== revision;
    }),
    /** Offers the copy of the opened product (`null` for a new one), and keeps its edits from now on. */
    open(id: string | null): void {
      if (editor.draft.value) copy.open(`product:${id ?? 'new'}`);
    },
  };
}
