import { computed } from 'vue';

import { useAppQuery } from '@wod-sdk-beta/fe/query';

import { failureMessage, type AccessControls } from '@/application/common/hooks/UseAccess';
import { commerceKey, useCommerce } from '@/application/common/hooks/UseCommerce';
import { useErrorToast } from '@/application/common/hooks/UseFeedback';
import { useReleases } from '@/application/common/hooks/UseReleases';
import type { CommerceDraft } from '@/domain/common/models/Commerce';
import { commerceImage } from '@/domain/common/StoredImages';

import { useCommerceDrafts } from './UseCommerceDrafts';

/** Reads what catalogue pages are built from: a brand's saved products, or the release `releaseId` names. */
export function useCatalogueSource(
  access: AccessControls,
  organizationId: string,
  brandId: () => string,
  releaseId: () => string | null,
) {
  const api = useCommerce(access);
  const products = useCommerceDrafts(
    access,
    () => organizationId,
    () => [brandId()],
  );
  const { releases, loader, loading, hasMore, refresh } = useReleases(access, organizationId, brandId);
  const picked = useAppQuery({
    key: () => [...commerceKey(access, organizationId, brandId()), 'releases', releaseId()],
    enabled: () => !!brandId() && releaseId() !== null,
    queryFn: ({ signal }) => api.release(organizationId, brandId(), releaseId()!, signal),
  });
  useErrorToast(picked.error, failureMessage);
  const draft = computed(() => products.draftOf(brandId()) ?? null);
  /** The picked release was withdrawn, as either read tells; no page is built from it any more. */
  const isWithdrawn = computed(() => {
    const id = releaseId();
    return id !== null && [picked.data.value, ...releases.value].some((item) => item?.id === id && !!item.withdrawnAt);
  });
  return {
    draft,
    isWithdrawn,
    /** The products to build from, as saved or as the picked release published them; `null` once it is withdrawn. */
    source: computed<CommerceDraft | null>(() => {
      if (releaseId() === null) return draft.value;
      if (isWithdrawn.value) return null;
      const release = picked.data.value;
      return release?.id === releaseId()
        ? {
            brandId: release.brandId,
            revision: release.sourceRevision,
            snapshot: release.snapshot,
            updatedAt: release.publishedAt,
          }
        : null;
    }),
    /** The releases read so far that a page may still be built from, and the picked one however old it is. */
    releases: computed(() => {
      const isOffered = ({ id, withdrawnAt }: { id: string; withdrawnAt: string | null }) =>
        !withdrawnAt && !(isWithdrawn.value && id === releaseId());
      const listed = releases.value.filter(isOffered);
      const open = picked.data.value;
      return !open || !isOffered(open) || listed.some(({ id }) => id === open.id) ? listed : [...listed, open];
    }),
    hasOlderReleases: hasMore,
    showOlderReleases: loader.showMore,
    isLoaded: computed(() => products.isLoaded.value && (releaseId() === null || picked.data.value !== undefined)),
    loading: computed(() => products.loading.value || loading.value || picked.loading.value),
    failure: computed(() => products.failure.value ?? (releaseId() === null ? null : picked.error.value)),
    refresh: async (): Promise<void> =>
      void (await Promise.all([products.refresh(), refresh(), ...(releaseId() === null ? [] : [picked.refetch()])])),
    /** Where a product photograph is read. */
    imageOf: (sha256: string) => commerceImage(organizationId, brandId(), sha256),
  };
}
