import { computed, readonly, ref } from 'vue';

import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { useAppInfiniteQuery, useAppQuery } from '@wod-sdk-beta/fe/query';

import { failureMessage, type AccessControls } from '@/application/common/hooks/UseAccess';
import { useErrorToast } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { DesignRevision } from '@/domain/common/models/DesignRevisions';
import type { DesignDocument } from '@/domain/common/models/EditorModels';

/** How many revisions one request reads. */
export const RevisionPageSize = 20;

/** Reads a saved design's earlier revisions, newest first, and the one picked for a look. */
export function useDesignRevisions(access: AccessControls, saved: () => DesignDocument) {
  const { t } = useUiLocale();
  const key = () => {
    const { id, organizationId, revision } = saved();
    return [access.session.value?.sessionId, organizationId, 'designs', 'revisions', id, revision];
  };
  const list = useAppInfiniteQuery<DesignRevision, readonly DesignRevision[]>({
    key,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      access.api.getDesignRevisions(saved().organizationId, saved().id, signal, Number(pageParam), RevisionPageSize),
    getNextPageParam: (last, pages) => (last.length === RevisionPageSize ? pages.length * RevisionPageSize : undefined),
  });
  useErrorToast(list.error, (failure) =>
    failure.code === 'protocol'
      ? 'Unable to load saved revisions. Your current design is unchanged. Retry when ready.'
      : failureMessage(failure),
  );
  /** Another editor's save shifts the pages by one, so a revision answered twice is listed once. */
  const revisions = computed(() =>
    [...new Map(list.items.value.map((item) => [item.revision, item])).values()].sort(
      (one, other) => other.revision - one.revision,
    ),
  );

  const selected = ref<number | null>(null);
  const preview = useAppQuery({
    key: () => [...key(), selected.value],
    enabled: () => selected.value !== null,
    queryFn: async ({ signal }) => {
      const source = saved(),
        revision = selected.value!;
      const answer = await access.api.getDesignRevision(source.organizationId, source.id, revision, signal);
      if (!answer.ok) return answer;
      const { id, organizationId, kind } = answer.value;
      return id === source.id &&
        organizationId === source.organizationId &&
        kind === source.kind &&
        answer.value.revision === revision
        ? answer
        : ResultExtensions.fail(ApiFailureFactory.create('protocol'));
    },
  });
  useErrorToast(preview.error, (failure) =>
    failure.code === 'protocol'
      ? 'The service returned a different revision. Retry before restoring a copy.'
      : failureMessage(failure),
  );

  return {
    revisions,
    isLoaded: computed(() => list.items.value.length > 0 || (!list.loading.value && !list.error.value)),
    loading: list.loading,
    hasFailed: computed(() => !!list.error.value && !list.items.value.length),
    hasMore: list.hasNextPage,
    isLoadingMore: list.isFetchingNextPage,
    loadMore: () => void list.fetchNextPage(),
    refresh: () => void list.refetch(),
    selected: readonly(selected),
    select: (revision: number): void => void (selected.value = revision),
    preview: preview.data,
    previewLoading: computed(() => preview.loading.value || preview.isRefreshing.value),
    previewFailed: computed(() => !!preview.error.value && !preview.data.value),
    retryPreview: () => void preview.refetch(),
    /** Names who saved a revision: the server sends an account, which means nothing to a reader. */
    savedBy: (revision: DesignRevision): string =>
      revision.savedBy === access.session.value?.user?.id ? t('you') : t('another member'),
  };
}
