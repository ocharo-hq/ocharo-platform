import { computed, onScopeDispose, readonly, ref, shallowRef } from 'vue';

import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import { useAppQueries, useQueryCache } from '@wod-sdk-beta/fe/query';

import { failureMessage, type AccessControls } from '@/application/common/hooks/UseAccess';
import { commerceKey, useCommerce } from '@/application/common/hooks/UseCommerce';
import { useErrorToast } from '@/application/common/hooks/UseFeedback';
import type { CommerceDraft } from '@/domain/common/models/Commerce';

/** Reads the saved products of some brands; every panel of an open design shares one read per brand. */
export function useCommerceDrafts(
  access: AccessControls,
  organizationId: () => string | undefined,
  brandIds: () => readonly (string | null | undefined)[],
) {
  const api = useCommerce(access);
  const cache = useQueryCache();
  const controller = new AbortController();
  onScopeDispose(() => controller.abort());
  const key = (brandId: string) => [...commerceKey(access, organizationId() ?? '', brandId), 'draft'];
  const brands = computed(() =>
    organizationId() ? [...new Set(brandIds().filter((brandId): brandId is string => !!brandId))] : [],
  );
  const reads = useAppQueries<CommerceDraft | null>({
    queries: () =>
      brands.value.map((brandId) => ({
        key: key(brandId),
        queryFn: ({ signal }) => api.get(organizationId()!, brandId, signal),
      })),
  });
  const refreshing = ref(false);
  const refreshFailure = shallowRef<ApiFailure | null>(null);
  const failure = computed(() => refreshFailure.value ?? reads.errors.value[0] ?? null);
  useErrorToast(failure, failureMessage);

  /** Asks the server again for every brand; the last good answers stay, and `false` says one failed. */
  async function refresh(): Promise<boolean> {
    if (refreshing.value) return false;
    refreshing.value = true;
    refreshFailure.value = null;
    try {
      const answers = await Promise.all(
        brands.value.map(async (brandId) => {
          const answer = await api.get(organizationId()!, brandId, controller.signal);
          if (answer.ok) cache.set(key(brandId), answer.value);
          return answer;
        }),
      );
      if (controller.signal.aborted) return false;
      refreshFailure.value = answers.flatMap((answer) => (answer.ok ? [] : [answer.failure]))[0] ?? null;
      return !refreshFailure.value;
    } finally {
      refreshing.value = false;
    }
  }
  /** The last answer about a brand: `null` before its first save, `undefined` while it is unknown. */
  const draftOf = (brandId: string | null | undefined): CommerceDraft | null | undefined => {
    const index = brandId ? brands.value.indexOf(brandId) : -1;
    return index < 0 ? undefined : reads.data.value[index];
  };
  return {
    drafts: computed(() => reads.data.value.filter((draft): draft is CommerceDraft => !!draft)),
    draftOf,
    /** Every brand has answered at least once. */
    isLoaded: computed(() => brands.value.length > 0 && reads.data.value.every((draft) => draft !== undefined)),
    loading: computed(() => reads.loading.value || refreshing.value),
    refreshing: readonly(refreshing),
    failure,
    refresh,
  };
}
