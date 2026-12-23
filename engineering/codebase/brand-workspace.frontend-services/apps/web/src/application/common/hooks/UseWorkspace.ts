import { computed, readonly, ref, toValue, type MaybeRefOrGetter } from 'vue';
import { notifyError } from '@/application/common/hooks/UseFeedback';

import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { useAppQuery, useQueryCache } from '@wod-sdk-beta/fe/query';

import type { DesignKind } from '@/domain/common/models/EditorModels';
import type { Draft, DraftInput, WorkspaceLocation } from '@/domain/common/models/Workspace';

import type { AccessControls } from './UseAccess';
import { useReadOnOpen } from './UseReadOnOpen';

/** An organization read a page can wait for, beside the organizations themselves. */
export type WorkspaceRead = 'brands' | 'media' | 'drafts' | 'draft';

/** The saved draft revision a command acts on. */
type SavedDraft = Pick<Draft, 'id' | 'revision'>;

/** Owns one document's organization reads and preparation commands; the open draft follows the location. */
export function useWorkspace(access: AccessControls, location: MaybeRefOrGetter<WorkspaceLocation>) {
  const cache = useQueryCache();
  const refreshing = ref(false);
  const orgId = toValue(location).organizationId ?? '';
  const draftId = () => toValue(location).draftId;
  /** The draft the address names, once it is saved. */
  const openDraftId = () => (draftId() === 'new' ? null : draftId());
  const scope = [access.session.value?.sessionId, orgId];
  const organizationsQuery = useAppQuery({
    key: [scope[0], 'organizations'],
    queryFn: ({ signal }) => access.api.getOrganizations(signal),
  });
  const organization = computed(() => organizationsQuery.data.value?.find((org) => org.id === orgId));
  const enabled = () => Boolean(organization.value);
  const brandsQuery = useAppQuery({
    key: [...scope, 'brands'],
    enabled,
    queryFn: ({ signal }) => access.api.getBrands(orgId, signal),
  });
  const mediaQuery = useAppQuery({
    key: [...scope, 'media'],
    enabled,
    queryFn: ({ signal }) => access.api.getMedia(orgId, signal),
  });
  const draftsQuery = useAppQuery({
    key: [...scope, 'drafts'],
    enabled,
    queryFn: ({ signal }) => access.api.getDrafts(orgId, signal),
  });
  const draftKey = () => [...scope, 'draft', draftId()];
  const draftQuery = useAppQuery({
    key: draftKey,
    enabled: () => enabled() && Boolean(openDraftId()),
    queryFn: ({ signal }) => access.api.getDraft(orgId, draftId()!, signal),
  });
  /** The session's `desk:*` permissions apply only to its own organization. */
  const permissions = computed(() =>
    access.session.value?.organizationId?.toLowerCase() === orgId.toLowerCase() ? access.session.value.permissions : [],
  );
  const canEdit = computed(() => permissions.value.includes('desk:edit'));
  const canApprove = computed(() => permissions.value.includes('desk:approve'));
  const reads = {
    organizations: { query: organizationsQuery, key: () => [scope[0], 'organizations'] },
    brands: { query: brandsQuery, key: () => [...scope, 'brands'] },
    media: { query: mediaQuery, key: () => [...scope, 'media'] },
    drafts: { query: draftsQuery, key: () => [...scope, 'drafts'] },
    draft: { query: draftQuery, key: draftKey },
  };
  const queries = Object.values(reads).map((read) => read.query);
  /** The failure that keeps a read's content from showing; a failed refresh of shown data does not. */
  function blocking(query: (typeof queries)[number]) {
    const failure = query.error.value;
    return failure && (query.data.value === undefined || [401, 403, 404].includes(failure.status)) ? failure : null;
  }
  const needed = (names: readonly WorkspaceRead[]) => [organizationsQuery, ...names.map((name) => reads[name].query)];
  /** Why a page using `names` cannot show, if it cannot. */
  function pageError(names: readonly WorkspaceRead[]) {
    return (
      needed(names)
        .map(blocking)
        .find((failure) => failure !== null) ?? null
    );
  }
  /** Whether a page using `names` still waits for a first answer. */
  function isWaiting(names: readonly WorkspaceRead[]) {
    return needed(names).some((query) => query.loading.value && query.data.value === undefined);
  }
  const refreshError = computed(
    () => queries.find((query) => query.error.value && query.data.value !== undefined)?.error.value,
  );
  const loading = computed(() => queries.some((query) => query.loading.value));

  async function refreshAfterWrite(keys: readonly unknown[][]) {
    refreshing.value = true;
    try {
      await Promise.all(keys.map((key) => cache.invalidate(key)));
    } catch {
      notifyError(
        'Saved successfully. The current view could not refresh. Your local edits are preserved.',
        'workspace-refresh',
      );
    } finally {
      refreshing.value = false;
    }
  }

  async function reread(keys: readonly unknown[][]) {
    refreshing.value = true;
    try {
      await Promise.all(keys.map((key) => cache.invalidate(key)));
    } finally {
      refreshing.value = false;
    }
  }
  async function refresh() {
    if (refreshing.value || loading.value || access.busy.value || access.dirty.value) return;
    const keys: unknown[][] = [reads.organizations.key()];
    if (organization.value)
      keys.push(reads.brands.key(), reads.media.key(), reads.drafts.key(), [...scope, 'sourcing']);
    if (organization.value && openDraftId()) keys.push(draftKey());
    await reread(keys);
  }
  /** Reads again whatever failed; what already answered stays as it is. */
  async function retry() {
    await reread(
      Object.values(reads)
        .filter((read) => read.query.error.value)
        .map((read) => read.key()),
    );
  }
  async function createBrand(input: { name: string; timeZone: string }, signal: AbortSignal) {
    const result = await access.write((s) => access.api.createBrand(orgId, input, s), signal);
    if (result.ok) await refreshAfterWrite([[...scope, 'brands']]);
    return result;
  }
  async function uploadMedia(file: File, provenance: string, signal: AbortSignal) {
    const result = await access.write((s) => access.api.uploadMedia(orgId, file, provenance, s), signal);
    if (result.ok) await refreshAfterWrite([[...scope, 'media']]);
    return result;
  }
  /** Creates the draft when `base` is `null`, else saves the next revision over it. */
  async function saveDraft(input: DraftInput, base: SavedDraft | null, signal: AbortSignal) {
    const result = await access.write(
      (s) => access.api.saveDraft(orgId, base?.id ?? null, input, base?.revision ?? null, s),
      signal,
    );
    if (result.ok) await refreshAfterWrite([[...scope, 'drafts'], ...(base ? [[...scope, 'draft', base.id]] : [])]);
    return result;
  }
  /** Reads the saved draft again and keeps the answer for every reader of it. */
  async function reloadDraft(id: string, signal: AbortSignal) {
    const result = await access.api.getDraft(orgId, id, signal);
    if (result.ok) {
      cache.set([...scope, 'draft', id], result.value);
      void cache.invalidate([...scope, 'drafts']);
    }
    return result;
  }
  async function transition(
    action: 'request-review' | 'approve' | 'revoke-approval',
    base: SavedDraft,
    reason: string,
    signal: AbortSignal,
  ) {
    const result = await access.write(
      (s) => access.api.transition(orgId, base.id, action, base.revision, reason, s),
      signal,
    );
    if (result.ok)
      await refreshAfterWrite([
        [...scope, 'draft', base.id],
        [...scope, 'drafts'],
      ]);
    return result;
  }
  function createExport(base: SavedDraft, key: string, signal: AbortSignal) {
    return access.write((s) => access.api.createExport(orgId, base.id, base.revision, key, s), signal);
  }
  return {
    organizations: organizationsQuery.data,
    organization,
    brands: brandsQuery.data,
    media: mediaQuery.data,
    drafts: draftsQuery.data,
    draft: draftQuery.data,
    canEdit,
    canApprove,
    pageError,
    isWaiting,
    refreshError,
    loading,
    refreshing: readonly(refreshing),
    refresh,
    retry,
    createBrand,
    uploadMedia,
    saveDraft,
    reloadDraft,
    transition,
    createExport,
  };
}
export type WorkspaceControls = ReturnType<typeof useWorkspace>;

/** @internal A kind's total, and when it was read. */
interface DesignTotal {
  /** `null` when the answer named no total. */
  readonly count: number | null;
  readonly readAt: number;
}

/** @internal How long a total that was just read is not read again, however often its page opens. */
const RecentTotalMs = 10_000;

/** Counts the organization's unarchived saved designs per kind; the last totals stay up while they are read again. */
export function useDesignTotals(access: AccessControls, organizationId: () => string | undefined) {
  const enabled = () => Boolean(organizationId()) && !access.invalidated.value;
  const total = (kind: DesignKind) =>
    useAppQuery<DesignTotal>({
      key: () => [access.session.value?.sessionId, organizationId(), 'design-totals', kind],
      enabled,
      queryFn: async ({ signal }) => {
        const page = await access.api.getDesigns(organizationId()!, kind, { limit: 1, offset: 0 }, signal);
        return page.ok ? ResultExtensions.ok({ count: page.value.total, readAt: Date.now() }) : page;
      },
    });
  const queries = [total('catalogue'), total('business-card')] as const;
  const countOf = (query: (typeof queries)[number]) =>
    computed(() => (enabled() ? (query.data.value?.count ?? null) : null));
  const isRecent = (query: (typeof queries)[number]) =>
    Date.now() - (query.data.value?.readAt ?? -Infinity) < RecentTotalMs;
  useReadOnOpen(() => enabled() && organizationId(), queries, isRecent);
  /** A refresh the operator asked for is running. */
  const refreshing = ref(false);
  return {
    catalogues: countOf(queries[0]),
    cards: countOf(queries[1]),
    /** No total is known yet and the first read runs. */
    loading: computed(() => queries.some((query) => query.loading.value)),
    refreshing: readonly(refreshing),
    /** Why the last read of a total failed; each failed read is a new one. */
    failure: computed(() => queries.find((query) => query.error.value)?.error.value ?? null),
    async reload(): Promise<void> {
      refreshing.value = true;
      try {
        await Promise.all(queries.map((query) => query.refetch()));
      } finally {
        refreshing.value = false;
      }
    },
  };
}
