import { computed, readonly, shallowRef, watch, type MaybeRefOrGetter } from 'vue';

import { useDebouncedValue } from '@wod-sdk-beta/fe/foundation/async';
import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions, type Result } from '@wod-sdk-beta/fe/foundation/results';
import {
  LoadMoreState,
  LoadMoreStateExtensions,
  offsetPaging,
  useLoadMore,
  type LoadMorePage,
  type LoadMoreRequest,
} from '@wod-sdk-beta/fe/foundation/virtualization';
import { useRefresh } from '@wod-sdk-beta/fe/query';

import { failureMessage, type AccessControls } from '@/application/common/hooks/UseAccess';
import { notifyError } from '@/application/common/hooks/UseFeedback';
import type { DesignKind, DesignSummary } from '@/domain/common/models/EditorModels';
import { DesignPageSize } from '@/integration/common/WorkspaceApi';

/** @internal How long typing settles before the designs are searched (ms). */
const SearchDelayMs = 250;

/** @internal How many designs show before `Show more`. */
const FirstPageSize = 24;

/** Defines where a page shows the designs: the element whose direct children they are, and how it lays them out. */
export interface DesignListView {
  readonly list: MaybeRefOrGetter<HTMLElement | null>;
  readonly layout: 'list' | 'grid';
}

/** Manages the saved designs of one kind page by page, the last changed first, with their search. */
export function useDesignList(
  access: AccessControls,
  organizationId: string,
  kind: DesignKind,
  { list, layout }: DesignListView,
) {
  const search = shallowRef('');
  const searchText = useDebouncedValue(() => search.value.trim().toLocaleLowerCase(), SearchDelayMs);
  const paged = offsetPaging<DesignSummary>(async ({ offset, limit, signal }) => {
    const page = await access.api.getDesigns(organizationId, kind, { limit, offset }, signal);
    if (!page.ok) return page;
    const { items, total } = page.value;
    return ResultExtensions.ok({ items, ...(total === null ? {} : { total }) });
  });
  /** Walks the whole list for what the search finds, since the API searches no designs itself. */
  async function readMatches(
    request: LoadMoreRequest<number>,
    text: string,
  ): Promise<Result<LoadMorePage<DesignSummary, number>, ApiFailure>> {
    const items: DesignSummary[] = [];
    let next = request.cursor;
    do {
      const page = await paged.read({ ...request, cursor: next, limit: DesignPageSize });
      if (!page.ok) return page;
      items.push(...page.value.items.filter((design) => designText(design).includes(text)));
      next = page.value.next;
    } while (next !== null && items.length < request.limit);
    return ResultExtensions.ok({ items, next });
  }
  const loader = useLoadMore<DesignSummary, number>({
    source: {
      ...paged,
      async read(request) {
        const page = await (searchText.value ? readMatches(request, searchText.value) : paged.read(request));
        // Said here and not in `onFailure`, which keeps silent when the same read fails again.
        if (!page.ok && !request.signal.aborted) notifyError(failureMessage(page.failure));
        return page;
      },
    },
    key: (design) => design.id,
    list,
    layout,
    query: searchText,
    firstPageSize: FirstPageSize,
    isWindowed: false,
  });
  /** How many designs there are in all, `null` until it is known; a search names no total and keeps the last. */
  const total = shallowRef<number | null>(null);
  watch(loader.total, (count) => (total.value = count ?? total.value), { flush: 'sync' });
  const { refresh, refreshing } = useRefresh(loader.refresh);
  return {
    loader,
    designs: loader.items,
    search,
    /** The search the list shows; typing settles before it follows. */
    searchText,
    total: readonly(total),
    /** The list answered at least once for the current search. */
    isLoaded: computed(() => LoadMoreStateExtensions.isSettled(loader.state.value)),
    /** The list is being read as a whole; what it showed stays up when it is read again. */
    loading: computed(() => loader.state.value === LoadMoreState.FirstLoad || refreshing.value),
    refresh,
  };
}

/** @internal What a search looks through: the name and the public address. */
const designText = (design: DesignSummary): string =>
  `${design.title} ${design.catalogue?.slug ?? ''}`.toLocaleLowerCase();
