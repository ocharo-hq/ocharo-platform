import { computed, type MaybeRefOrGetter } from 'vue';

import { LoadMoreState, useLoadMore } from '@wod-sdk-beta/fe/foundation/virtualization';
import { useRefresh } from '@wod-sdk-beta/fe/query';

import type { CommerceReleaseSummary } from '@/domain/common/models/Commerce';

import { serverPaging } from '../ServerPaging';
import type { AccessControls } from './UseAccess';
import { useCommerce } from './UseCommerce';

/** Reads a brand's releases page by page, the last one first; `list` holds their rows. */
export function useReleases(
  access: AccessControls,
  organizationId: string,
  brandId: () => string,
  list: MaybeRefOrGetter<HTMLElement | null> = null,
) {
  const api = useCommerce(access);
  const loader = useLoadMore<CommerceReleaseSummary, number>({
    source: serverPaging((page, signal) => api.releases(organizationId, brandId(), page, signal)),
    key: (release) => release.id,
    list,
    query: brandId,
    isEnabled: () => brandId() !== '',
    isWindowed: false,
  });
  const { refresh, refreshing } = useRefresh(loader.refresh);
  /** Shows a confirmed change in its row; one release at most is live. */
  function show(changed: CommerceReleaseSummary): void {
    for (const release of loader.items.value)
      if (release.id === changed.id) loader.upsert(changed);
      else if (changed.isLive && release.isLive) loader.upsert({ ...release, isLive: false });
  }
  return {
    loader,
    releases: loader.items,
    loading: computed(() => brandId() !== '' && (loader.state.value === LoadMoreState.FirstLoad || refreshing.value)),
    /** Older releases wait for `loader.showMore`. */
    hasMore: computed(
      () => loader.state.value === LoadMoreState.Gated || loader.state.value === LoadMoreState.Automatic,
    ),
    refresh,
    show,
  };
}
