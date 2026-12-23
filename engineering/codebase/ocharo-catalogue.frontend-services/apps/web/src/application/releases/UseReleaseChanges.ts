import { computed, toRaw } from 'vue';
import { useAppQuery, useQueryCache } from '@wod-sdk-beta/fe/query';
import type { ReleaseChanges } from '../../domain/releases/ProductReleases';
import { productReleaseApi } from '../../integration/releases/ProductReleaseApi';
import { CatalogueQueryKeys } from '../catalogue/CatalogueQueryKeys';
import { useReadAgain } from '../common/UseReadAgain';

/** Provides access to the re-read of what is not public yet, which every accepted save asks for. */
export function useChangesRefresh(): () => Promise<void> {
  const cache = useQueryCache();
  return () => cache.invalidate(CatalogueQueryKeys.releaseChanges);
}

/** Provides access to what a publish would change now: one cached read, shared by every page with the sign. */
export function useReleaseChanges() {
  const query = useAppQuery({
    key: CatalogueQueryKeys.releaseChanges,
    queryFn: ({ signal }) => productReleaseApi.changes(signal),
  });
  useReadAgain(useChangesRefresh());
  return {
    /** The changes, or null while none were read; a failed read keeps the last ones. */
    changes: computed<ReleaseChanges | null>(() => (query.data.value ? toRaw(query.data.value) : null)),
  };
}
