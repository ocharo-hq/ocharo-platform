import { computed } from 'vue';
import { useAppQuery } from '@wod-sdk-beta/fe/query';

import { storyboardImageUrl, trendsApi } from '../../../integration/trends/TrendsApi';
import { notifyError } from '../../common/UseFeedback';
import { TrendsQueryKeys } from '../TrendsQueryKeys';

/** Manages the published guides, one cached read shared by the list and each guide. */
export function useGuides() {
  const query = useAppQuery({
    key: TrendsQueryKeys.guides,
    queryFn: async ({ signal }) => {
      const result = await trendsApi.listGuides(signal);
      if (!result.ok && result.failure.type !== 'cancelled') notifyError('Could not load the guides.');
      return result;
    },
  });
  return {
    guides: computed(() => query.data.value ?? []),
    loading: query.isFirstLoad,
    /** True when no read has succeeded; a later failure keeps the last guides. */
    unavailable: computed(
      () => query.data.value === undefined && query.error.value !== null && !query.isFirstLoad.value,
    ),
    refreshing: query.isRefreshing,
    refresh: () => void query.refetch(),
    storyboardImageUrl,
  };
}
