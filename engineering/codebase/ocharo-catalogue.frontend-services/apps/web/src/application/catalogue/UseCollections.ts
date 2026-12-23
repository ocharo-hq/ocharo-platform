import { readonly, ref, shallowRef } from 'vue';
import type { CollectionDetail } from '../../domain/catalogue/CatalogueModels';
import { catalogueApi, describeFailure } from '../../integration/catalogue';
import { useUiLocale } from '../shared/UseUiLocale';
import { useCatalogueStore } from './CatalogueStore';

/** Manages the list of collections in its own order. */
export function useCollections() {
  const store = useCatalogueStore();
  const { t } = useUiLocale();
  const collections = shallowRef<readonly CollectionDetail[]>([]);
  const loading = ref(false);
  const loadFailed = ref(false);
  const loaded = ref(false);

  async function load(): Promise<void> {
    loading.value = true;
    loadFailed.value = false;
    const result = await catalogueApi.listCollections();
    loading.value = false;
    if (result.ok) {
      collections.value = result.value;
      loaded.value = true;
    } else {
      loadFailed.value = true;
      store.fail(describeFailure(result.failure, t));
    }
  }

  /** Puts a collection as stored now in its place; only a list never read is read now. */
  async function adopt(stored: CollectionDetail): Promise<void> {
    if (!loaded.value) return load();
    collections.value = [...collections.value.filter((item) => item.document.id !== stored.document.id), stored].sort(
      (a, b) => a.document.sortOrder - b.document.sortOrder || (a.document.id < b.document.id ? -1 : 1),
    );
  }

  return {
    collections,
    loading: readonly(loading),
    loadFailed: readonly(loadFailed),
    loaded: readonly(loaded),
    load,
    adopt,
  };
}

export type CollectionsControls = ReturnType<typeof useCollections>;
