import { computed, onScopeDispose, reactive, readonly, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions, type Result } from '@wod-sdk-beta/fe/foundation/results';
import { useAppInfiniteQuery, useAppQuery, useQueryCache } from '@wod-sdk-beta/fe/query';

import { notifyError, notifyHeldNavigation, requestConfirmation } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { readWorkspaceLocation } from '@/domain/common/models/Workspace';
import {
  readSourcingAddress,
  sourcingLimits,
  sourcingPath,
  type MediaFilter,
  type MediaUpdateInput,
  type PersonInput,
  type RouteInput,
  type SourcingLocation,
  type SourcingMedia,
  type SupplierFilter,
  type SupplierInput,
  type SupplierSummary,
} from '@/domain/sourcing/models/Sourcing';
import type { ListRows } from '@/integration/common/ListRows';
import { createSourcingApi, type UploadOptions } from '@/integration/sourcing/SourcingApi';
import type { UploadProgress } from '@/integration/sourcing/UploadProgressFetch';

import { failureMessage, type AccessControls } from '../../common/hooks/UseAccess';
import type { WorkspaceControls } from '../../common/hooks/UseWorkspace';

/** The result of a form save as the form needs it: conflicts keep the form's input. */
export type SaveOutcome = 'saved' | 'conflict' | 'failed';
/** Maps a write result for a form: conflicts stay inline, other failures become a safe toast. */
export function saveOutcome(result: Result<unknown, ApiFailure>): SaveOutcome {
  if (result.ok) return 'saved';
  if (result.failure.status === 409) return 'conflict';
  if (result.failure.code !== 'cancelled') notifyError(failureMessage(result.failure));
  return 'failed';
}

/** Owns Sourcing transport, cache keys and server-confirmed commands for one organization document. */
export function useSourcing(access: AccessControls, workspace: WorkspaceControls) {
  const api = createSourcingApi(() => access.session.value?.csrfToken ?? '', access.transport);
  const cache = useQueryCache();
  const organizationId = () => workspace.organization.value?.id ?? '';
  // Shares the workspace scope prefix, so the shell's Refresh also reloads Sourcing.
  const scope = () => [access.session.value?.sessionId, organizationId(), 'sourcing'];
  const keys = {
    suppliers: () => [...scope(), 'suppliers'],
    supplierList: (filter: SupplierFilter) => [...scope(), 'suppliers', filter.query.trim(), filter.stage],
    supplier: (id: string) => [...scope(), 'supplier', id],
    media: () => [...scope(), 'media'],
    mediaList: (filter: MediaFilter) => [
      ...scope(),
      'media',
      filter.kind,
      filter.kind === 'supplier' ? filter.supplierId : null,
    ],
    summary: () => [...scope(), 'summary'],
  };
  const enabled = () => Boolean(workspace.organization.value);
  const canEdit = computed(() => workspace.canEdit.value);
  const refreshing = ref(false);

  // Several Sourcing forms can be open at once; the document is dirty while any of them is.
  const dirtyForms = reactive(new Set<string>());
  function setFormDirty(key: string, dirty: boolean): void {
    if (dirty) dirtyForms.add(key);
    else dirtyForms.delete(key);
  }
  watch(
    () => dirtyForms.size > 0,
    (dirty) => access.setDirty(dirty),
    { flush: 'sync' },
  );
  onScopeDispose(() => {
    if (dirtyForms.size) access.setDirty(false);
  });

  async function refreshAfterWrite(targets: unknown[][]): Promise<void> {
    refreshing.value = true;
    try {
      await Promise.all(targets.map((key) => cache.invalidate(key)));
    } catch {
      notifyError(
        'Saved successfully. The current view could not refresh. Your local edits are preserved.',
        'sourcing-refresh',
      );
    } finally {
      refreshing.value = false;
    }
  }
  async function run<T>(
    operation: (signal: AbortSignal) => Promise<Result<T, ApiFailure>>,
    signal: AbortSignal | undefined,
    after: () => unknown[][],
  ) {
    const result = await access.write(operation, signal);
    if (result.ok) await refreshAfterWrite(after());
    return result;
  }
  const o = organizationId;
  const supplierViews = (id: string) => () => [keys.suppliers(), keys.supplier(id)];
  const mediaViews = () => [keys.media(), keys.summary(), keys.suppliers()];

  return {
    api,
    keys,
    enabled,
    canEdit,
    refreshing: readonly(refreshing),
    organizationId,
    setFormDirty,
    refreshAfterWrite,
    contentUrl: (mediaId: string) => api.contentUrl(o(), mediaId),
    thumbnailUrl: (mediaId: string) => api.thumbnailUrl(o(), mediaId),
    refreshMediaViews: () => refreshAfterWrite(mediaViews()),
    refreshSupplier: (id: string) => cache.invalidate(keys.supplier(id)),
    createSupplier: (input: SupplierInput, signal?: AbortSignal) =>
      run(
        (s) => api.createSupplier(o(), input, s),
        signal,
        () => [keys.suppliers()],
      ),
    updateSupplier: (id: string, expectedRevision: number, input: SupplierInput, signal?: AbortSignal) =>
      run((s) => api.updateSupplier(o(), id, expectedRevision, input, s), signal, supplierViews(id)),
    createPerson: (supplierId: string, input: PersonInput, signal?: AbortSignal) =>
      run((s) => api.createPerson(o(), supplierId, input, s), signal, supplierViews(supplierId)),
    updatePerson: (
      supplierId: string,
      personId: string,
      expectedRevision: number,
      input: PersonInput,
      signal?: AbortSignal,
    ) => run((s) => api.updatePerson(o(), personId, expectedRevision, input, s), signal, supplierViews(supplierId)),
    deletePerson: (supplierId: string, personId: string, expectedRevision: number, signal?: AbortSignal) =>
      run((s) => api.deletePerson(o(), personId, expectedRevision, s), signal, supplierViews(supplierId)),
    createRoute: (supplierId: string, input: RouteInput, signal?: AbortSignal) =>
      run((s) => api.createRoute(o(), supplierId, input, s), signal, supplierViews(supplierId)),
    updateRoute: (
      supplierId: string,
      routeId: string,
      expectedRevision: number,
      input: RouteInput,
      signal?: AbortSignal,
    ) => run((s) => api.updateRoute(o(), routeId, expectedRevision, input, s), signal, supplierViews(supplierId)),
    deleteRoute: (supplierId: string, routeId: string, expectedRevision: number, signal?: AbortSignal) =>
      run((s) => api.deleteRoute(o(), routeId, expectedRevision, s), signal, supplierViews(supplierId)),
    checkMedia: (mediaId: string, signal: AbortSignal) => api.checkMedia(o(), mediaId, signal),
    /** Uploads one file; callers refresh views once per batch. */
    uploadMedia: (file: File, options: UploadOptions, signal?: AbortSignal, onProgress?: UploadProgress) =>
      access.write((s) => api.uploadMedia(o(), file, options, s, onProgress), signal),
    updateMedia: (media: SourcingMedia, input: MediaUpdateInput, signal?: AbortSignal) =>
      run((s) => api.updateMedia(o(), media.id, media.revision, input, s), signal, mediaViews),
    deleteMedia: (media: SourcingMedia, signal?: AbortSignal) =>
      run((s) => api.deleteMedia(o(), media.id, media.revision, s), signal, mediaViews),
    /** Assigns in contract-sized batches; `null` returns the media to the inbox. */
    async assignMedia(
      mediaIds: readonly string[],
      supplierId: string | null,
      signal?: AbortSignal,
    ): Promise<Result<{ updated: number }, ApiFailure>> {
      let updated = 0;
      try {
        for (let index = 0; index < mediaIds.length; index += sourcingLimits.assignBatch) {
          const batch = mediaIds.slice(index, index + sourcingLimits.assignBatch);
          const result = await access.write((s) => api.assignMedia(o(), batch, supplierId, s), signal);
          if (!result.ok) return result;
          updated += result.value.updated;
        }
        return ResultExtensions.ok({ updated });
      } finally {
        await refreshAfterWrite(mediaViews());
      }
    },
  };
}
export type SourcingControls = ReturnType<typeof useSourcing>;

/** @internal Pages a list by raw offsets; the pages stay whole, so the size of the whole list stays readable. */
function useSourcingRows<T extends { id: string }>(
  sourcing: SourcingControls,
  key: () => unknown[],
  pageSize: number,
  read: (page: { limit: number; offset: number }, signal: AbortSignal) => Promise<Result<ListRows<T>, ApiFailure>>,
) {
  const query = useAppInfiniteQuery<ListRows<T>, ListRows<T>>({
    key,
    enabled: sourcing.enabled,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => read({ limit: pageSize, offset: Number(pageParam) || 0 }, signal),
    getNextPageParam: (last, all) => {
      const offset = all.length * pageSize;
      return last.items.length < pageSize || offset >= (last.total ?? Infinity) ? undefined : offset;
    },
    mapPage: (page) => [page],
  });
  const items = computed(() => uniqueItems(query.items.value.flatMap((page) => page.items)));
  return {
    ...query,
    items,
    /** The size of the whole list while more of it is unread; `null` once everything shows. */
    total: computed(() => {
      const total = query.items.value.at(-1)?.total ?? null;
      return query.hasNextPage.value && total !== null && total > items.value.length ? total : null;
    }),
  };
}

/** Offset boundaries can move between reads; display each ID once without changing raw page offsets. */
function uniqueItems<T extends { id: string }>(items: readonly T[]): T[] {
  return [...new Map(items.map((item) => [item.id, item] as const)).values()];
}

/** Pages suppliers for a filter, keeping the last successful rows visible through refresh failures. */
export function useSupplierList(sourcing: SourcingControls, filter: () => SupplierFilter) {
  const { items, ...query } = useSourcingRows<SupplierSummary>(
    sourcing,
    () => sourcing.keys.supplierList(filter()),
    sourcingLimits.supplierPage,
    (page, signal) => sourcing.api.listSuppliers(sourcing.organizationId(), { ...filter(), ...page }, signal),
  );
  const previous = shallowRef<readonly SupplierSummary[]>();
  watch(
    [items, query.loading, query.error],
    ([items, loading, error]) => {
      if (!loading && !error) previous.value = items;
    },
    { immediate: true },
  );
  return {
    suppliers: computed(() => (query.loading.value || query.error.value ? previous.value : items.value)),
    total: query.total,
    loading: query.loading,
    error: query.error,
    refetch: query.refetch,
    hasNextPage: query.hasNextPage,
    fetchNextPage: query.fetchNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
  };
}

export function useSupplier(sourcing: SourcingControls, id: () => string | null) {
  const query = useAppQuery({
    key: () => sourcing.keys.supplier(id() ?? ''),
    enabled: () => sourcing.enabled() && Boolean(id()),
    queryFn: ({ signal }) => sourcing.api.getSupplier(sourcing.organizationId(), id()!, signal),
  });
  return { supplier: query.data, loading: query.loading, error: query.error, refetch: query.refetch };
}

export function useMediaSummary(sourcing: SourcingControls) {
  const query = useAppQuery({
    key: () => sourcing.keys.summary(),
    enabled: sourcing.enabled,
    queryFn: ({ signal }) => sourcing.api.mediaSummary(sourcing.organizationId(), signal),
  });
  return { summary: query.data, error: query.error };
}

/** Pages one gallery 100 items at a time; invalidation refreshes every loaded page. */
export function useSourcingMedia(sourcing: SourcingControls, filter: () => MediaFilter) {
  return useSourcingRows<SourcingMedia>(
    sourcing,
    () => sourcing.keys.mediaList(filter()),
    sourcingLimits.mediaPage,
    (page, signal) => sourcing.api.listMedia(sourcing.organizationId(), filter(), page, signal),
  );
}

/** Moves between the list, inbox and suppliers inside one document, guarding unsaved forms. */
export function useSourcingNavigation(access: AccessControls, organizationId: () => string, initial: SourcingLocation) {
  const { t } = useUiLocale();
  const current = shallowRef<SourcingLocation>(initial);
  const route = useRoute();
  const router = useRouter();
  const confirmDiscard = () =>
    requestConfirmation(t('Discard unsaved changes and leave this page?'), { confirmLabel: t('Discard changes') });
  /** Holds a move while a write is in flight, and says so; a replaced document already shows it. */
  function mustStay(): boolean {
    if (access.pendingWrites.value > 0 && !access.invalidated.value) notifyHeldNavigation();
    return access.busy.value;
  }
  async function open(next: SourcingLocation): Promise<boolean> {
    if (mustStay()) return false;
    if (access.dirty.value && !(await confirmDiscard())) return false;
    if (mustStay()) return false;
    access.setDirty(false);
    const path = sourcingPath(organizationId(), next);
    if (route.path !== path && (await router.push(path))) return false;
    current.value = next;
    return true;
  }
  /* Back and forward arrive through the router, whose guard has already asked about unsaved edits. */
  watch(
    () => route.path,
    (path) => {
      const location = readWorkspaceLocation(path),
        view = readSourcingAddress(path);
      if (!view || location.organizationId?.toLowerCase() !== organizationId().toLowerCase()) return;
      current.value = view;
    },
  );
  return { current, open };
}
