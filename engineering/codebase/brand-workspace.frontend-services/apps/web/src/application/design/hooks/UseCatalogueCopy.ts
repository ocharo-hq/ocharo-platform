import { computed } from 'vue';

import {
  cloneSnapshot,
  type CatalogueCopy,
  type CatalogueSettings,
  type DesignSnapshot,
} from '@/domain/common/models/EditorModels';
import { catalogueCopy, catalogueSettings } from '@/domain/design/catalogue/CatalogueEditing';

/** Edits a catalogue's shared texts, price choices and photo group; `apply` takes each edit as one step. */
export function useCatalogueCopy(snapshot: () => DesignSnapshot | null, apply: (next: DesignSnapshot) => void) {
  const settings = computed(() => (snapshot() ? catalogueSettings(snapshot()!) : null));
  const copy = computed(() => (snapshot() ? catalogueCopy(snapshot()!) : null));
  /** The design with its settings changed; the open one stays as it is. */
  function withSettings(change: (settings: CatalogueSettings, next: DesignSnapshot) => void): DesignSnapshot | null {
    const current = snapshot();
    if (!current) return null;
    const next = cloneSnapshot(current);
    next.catalogueSettings = catalogueSettings(next);
    change(next.catalogueSettings, next);
    return next;
  }
  function update(change: (settings: CatalogueSettings, next: DesignSnapshot) => void): void {
    const next = withSettings(change);
    if (next) apply(next);
  }
  return {
    settings,
    copy,
    withSettings,
    updateCopy: (field: keyof CatalogueCopy, text: string) =>
      update((value, next) => {
        value.copyByLocale[next.locale] = { ...catalogueCopy(next), [field]: text };
      }),
    updatePrice: (choice: keyof CatalogueSettings['priceDisplay'], shown: boolean) =>
      update((value) => {
        value.priceDisplay[choice] = shown;
      }),
  };
}
