import { readonly, ref, shallowRef } from 'vue';
import type { DeletedCollection } from '../../domain/catalogue/CatalogueModels';
import { catalogueApi, describeFailure } from '../../integration/catalogue';
import { useUiLocale } from '../shared/UseUiLocale';
import { useCatalogueStore } from './CatalogueStore';

/** Provides access to the collections that were deleted, read once somebody asks for them. */
export function useDeletedCollections() {
  const store = useCatalogueStore();
  const { t } = useUiLocale();
  const deletions = shallowRef<readonly DeletedCollection[]>([]);
  const loading = ref(false);
  const loaded = ref(false);

  async function load(): Promise<void> {
    loading.value = true;
    const result = await catalogueApi.deletedCollections();
    loading.value = false;
    if (!result.ok) return store.fail(describeFailure(result.failure, t));
    deletions.value = result.value;
    loaded.value = true;
  }

  return {
    deletions,
    loading: readonly(loading),
    loaded: readonly(loaded),
    load,
    /** Reads the list again, once it was asked for. */
    refresh: async () => {
      if (loaded.value) await load();
    },
  };
}
