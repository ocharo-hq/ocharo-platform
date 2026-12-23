import { computed } from 'vue';

import { useAppQuery } from '@wod-sdk-beta/fe/query';

import { failureMessage, type AccessControls } from '@/application/common/hooks/UseAccess';
import { commerceKey, useCommerce } from '@/application/common/hooks/UseCommerce';
import { useErrorToast } from '@/application/common/hooks/UseFeedback';
import { commerceImage } from '@/domain/common/StoredImages';

import { useCommerceDrafts } from './UseCommerceDrafts';

/** Reads what catalogue pages are built from: a brand's saved products and its published releases. */
export function useCatalogueSource(access: AccessControls, organizationId: string, brandId: () => string) {
  const api = useCommerce(access);
  const products = useCommerceDrafts(
    access,
    () => organizationId,
    () => [brandId()],
  );
  const releases = useAppQuery({
    key: () => [...commerceKey(access, organizationId, brandId()), 'releases'],
    enabled: () => !!brandId(),
    queryFn: ({ signal }) => api.releases(organizationId, brandId(), signal),
  });
  useErrorToast(releases.error, failureMessage);
  return {
    draft: computed(() => products.draftOf(brandId()) ?? null),
    /** The releases a page may still be built from. */
    releases: computed(() => (releases.data.value ?? []).filter((release) => !release.withdrawnAt)),
    isLoaded: products.isLoaded,
    loading: computed(() => products.loading.value || releases.loading.value),
    failure: products.failure,
    refresh: async (): Promise<void> => void (await Promise.all([products.refresh(), releases.refetch()])),
    /** Where a product photograph is read. */
    imageOf: (sha256: string) => commerceImage(organizationId, brandId(), sha256),
  };
}
