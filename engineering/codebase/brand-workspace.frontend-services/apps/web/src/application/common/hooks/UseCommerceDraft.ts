import { computed, onScopeDispose, readonly, ref, shallowRef, watch, type Ref } from 'vue';

import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import { useAppQuery, useQueryCache } from '@wod-sdk-beta/fe/query';

import { commerceProblems } from '@/domain/common/CommerceChecks';
import { unreviewedProvenance } from '@/domain/common/CommerceEditing';
import {
  initialCommerce,
  isCommerceSnapshot,
  type CommerceDraft,
  type CommerceReleaseSummary,
  type CommerceSnapshot,
} from '@/domain/common/models/Commerce';
import type { MediaAsset } from '@/domain/common/models/Workspace';
import { commerceImage } from '@/domain/common/StoredImages';

import { failureMessage, type AccessControls } from './UseAccess';
import { commerceKey, publishAskingRemovals, useCommerce } from './UseCommerce';
import { notifyError, requestConfirmation, useErrorToast } from './UseFeedback';
import { useReadOnOpen } from './UseReadOnOpen';
import { useReleases } from './UseReleases';
import { hasTypedCopy, useTypedCopy } from './UseTypedCopy';
import { useUiLocale } from './UseUiLocale';
import type { WorkspaceControls } from './UseWorkspace';

/** @internal Copies a JSON record; a parse also unwraps Vue's proxies. */
const copyOf = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** @internal Names a brand's record where this tab keeps what was typed into it. */
const keptPlace = (brandId: string): string => `commerce:${brandId}`;

/** Follows the brand a page works on: the first one, or the first `isPreferred`, until the operator picks another. */
export function useBrandChoice(
  workspace: WorkspaceControls,
  isPreferred: (brandId: string) => boolean = () => false,
): Ref<string> {
  const brandId = ref('');
  watch(
    () => workspace.brands.value,
    (brands) => {
      if (brandId.value || !brands?.length) return;
      brandId.value = (brands.find((brand) => isPreferred(brand.id)) ?? brands[0]!).id;
    },
    { immediate: true },
  );
  return brandId;
}

/** Reads a brand's saved draft into the session cache; every opened brand is read again, even while it is fresh. */
export function useSavedCommerce(access: AccessControls, organizationId: string, brandId: Readonly<Ref<string>>) {
  const api = useCommerce(access);
  const cache = useQueryCache();
  const brandKey = () => commerceKey(access, organizationId, brandId.value);
  const draftKey = () => [...brandKey(), 'draft'];
  const query = useAppQuery({
    key: draftKey,
    enabled: () => Boolean(brandId.value),
    queryFn: ({ signal }) => api.get(organizationId, brandId.value, signal),
  });
  useReadOnOpen(brandId, [query]);
  useErrorToast(query.error, failureMessage);
  return { api, cache, brandKey, draftKey, query };
}

/** Owns one brand's commerce draft: its working copy, its checks and every write; each write costs one request. */
export function useCommerceDraft(access: AccessControls, workspace: WorkspaceControls) {
  const { t } = useUiLocale();
  const controller = new AbortController();
  const organizationId = workspace.organization.value!.id;
  // Work kept in this tab is offered on its own brand, so the page opens there.
  const brandId = useBrandChoice(workspace, (id) => hasTypedCopy(access, organizationId, keptPlace(id)));
  const { api, cache, draftKey, query: draftQuery } = useSavedCommerce(access, organizationId, brandId);
  /** The element that holds the release rows, while they show. */
  const releaseRows = shallowRef<HTMLElement | null>(null);
  const releases = useReleases(access, organizationId, () => brandId.value, releaseRows);

  /** The last draft the API confirmed; `null` before the brand's first save. */
  const saved = shallowRef<CommerceDraft | null>(null);
  /** The working copy; only `edit` changes it. */
  const snapshot = ref<CommerceSnapshot | null>(null);
  const dirty = ref(false);
  const message = ref('');
  /** Problems show from the first refused save on, not while a new field is still empty. */
  const checked = ref(false);
  const problems = computed(() => (checked.value && snapshot.value ? commerceProblems(snapshot.value) : []));

  function adopt(draft: CommerceDraft | null): void {
    saved.value = draft;
    snapshot.value = draft ? copyOf(draft.snapshot) : null;
    checked.value = false;
    dirty.value = false;
  }
  /** Takes the draft a write answered with, for this page and every other reader of the cache. */
  function accept(draft: CommerceDraft): void {
    adopt(draft);
    cache.set(draftKey(), draft);
  }
  watch(
    draftQuery.data,
    (latest) => {
      if (dirty.value) return;
      const known = saved.value;
      if (latest && known?.brandId === latest.brandId && known.revision >= latest.revision) return;
      adopt(latest ?? null);
      message.value = '';
    },
    { immediate: true, flush: 'sync' },
  );
  watch(dirty, (value) => access.setDirty(value), { flush: 'sync' });
  onScopeDispose(() => {
    controller.abort();
    access.setDirty(false);
  });

  const reading = computed(() => draftQuery.loading.value || draftQuery.isRefreshing.value);
  const blocked = computed(() => reading.value || access.busy.value);
  /** Changes wait while a read or a write runs, and stay closed to a member who may only read. */
  const locked = computed(() => blocked.value || !workspace.canEdit.value);

  function edit(change: (draft: CommerceSnapshot) => void): void {
    if (!snapshot.value) return;
    change(snapshot.value);
    dirty.value = true;
  }
  /** The problem shown at a field; empty when it has none. */
  const problemAt = (field: string): string => problems.value.find((problem) => problem.field === field)?.message ?? '';

  function refuse(failure: ApiFailure): false {
    notifyError(failureMessage(failure));
    return false;
  }
  async function refresh(): Promise<void> {
    message.value = '';
    await Promise.all([draftQuery.refetch(), releases.refresh()]);
  }
  /** Drops the unsaved edits and loads the latest draft, once the operator agrees. */
  async function discard(): Promise<void> {
    if (
      !(await requestConfirmation(t('Discard unsaved changes and load the latest version?'), {
        confirmLabel: t('Discard changes'),
      }))
    )
      return;
    message.value = '';
    adopt(saved.value);
    await draftQuery.refetch();
  }
  const kept = useTypedCopy<CommerceSnapshot>(access, organizationId, {
    place: () => (brandId.value ? keptPlace(brandId.value) : null),
    typed: () =>
      dirty.value && snapshot.value ? { value: snapshot.value, revision: saved.value?.revision ?? null } : null,
    isValue: isCommerceSnapshot,
  });
  /** Puts the edits this tab kept back over the saved draft, unsaved as they were. */
  function restoreKept(): void {
    const copy = kept.take();
    if (!copy) return;
    snapshot.value = copyOf(copy.value);
    checked.value = false;
    dirty.value = true;
  }
  function start(slug: string): void {
    const brand = workspace.brands.value?.find((item) => item.id === brandId.value);
    if (!brand) return;
    snapshot.value = initialCommerce(brand.name, slug);
    dirty.value = true;
  }
  async function adoptPreserved(slug: string): Promise<boolean> {
    const result = await access.write(
      (signal) => api.adopt(organizationId, brandId.value, slug, signal),
      controller.signal,
    );
    if (!result.ok) return refuse(result.failure);
    accept(result.value);
    message.value = 'Preserved records copied into a private draft. Review image provenance before publication.';
    return true;
  }
  /** Saves the working copy as the next revision; a value the API would refuse is named instead of sent. */
  async function save(): Promise<boolean> {
    const next = snapshot.value;
    if (!next) return false;
    message.value = '';
    checked.value = true;
    if (problems.value.length) return false;
    const result = await access.write(
      (signal) => api.save(organizationId, brandId.value, saved.value?.revision ?? 0, next, signal),
      controller.signal,
    );
    if (!result.ok) return refuse(result.failure);
    accept(result.value);
    message.value = t('Draft revision {revision} saved.', { revision: result.value.revision });
    return true;
  }
  /** Takes a library image into the brand, places it with `place` and saves both with the edits already here. */
  async function attach(media: MediaAsset, place: (draft: CommerceSnapshot) => void): Promise<boolean> {
    if (!snapshot.value || (!saved.value && !(await save()))) return false;
    const base = saved.value!;
    // The API stores the provenance it is sent, so an image already reviewed goes with its own.
    const provenance = base.snapshot.mediaApprovals[media.sha256] ?? unreviewedProvenance();
    const result = await access.write(
      (signal) => api.attach(organizationId, brandId.value, base.revision, media.id, provenance, signal),
      controller.signal,
    );
    if (!result.ok) return refuse(result.failure);
    // The stored draft moved on by the image alone, so the edits here stay on top of it.
    saved.value = result.value;
    cache.set(draftKey(), result.value);
    edit((draft) => {
      draft.mediaApprovals = { ...result.value.snapshot.mediaApprovals, ...draft.mediaApprovals };
      place(draft);
    });
    return save();
  }
  async function publish(note: string): Promise<boolean> {
    const draft = saved.value;
    if (!draft || dirty.value) return false;
    message.value = '';
    const result = await publishAskingRemovals(draft, note, (input) =>
      access.write((signal) => api.publish(organizationId, brandId.value, input, signal), controller.signal),
    );
    if (!result) return false;
    if (!result.ok) return refuse(result.failure);
    void releases.refresh();
    // Approving editions in the publish saved the draft as its next revision.
    if (result.value.sourceRevision !== draft.revision) await draftQuery.refetch();
    message.value = t('Release {revision} published. Your approved catalogue is available to connected public apps.', {
      revision: result.value.revision,
    });
    return true;
  }
  async function withdraw(release: CommerceReleaseSummary, reason: string): Promise<boolean> {
    if (dirty.value || !reason.trim()) return false;
    const result = await access.write(
      (signal) => api.withdraw(organizationId, brandId.value, release.id, reason, signal),
      controller.signal,
    );
    if (!result.ok) return refuse(result.failure);
    releases.show({ ...release, isLive: false, withdrawnAt: new Date().toISOString() });
    message.value = 'Release withdrawn. Pinned public links now return unavailable.';
    await releases.loader.refreshHead();
    return true;
  }
  /** Makes an earlier release the one the public site serves, once the operator agrees. */
  async function activate(release: CommerceReleaseSummary): Promise<void> {
    const { revision } = release;
    if (
      !(await requestConfirmation(
        t('Make release {revision} live again? The public site and connected apps show it at once.', { revision }),
        { confirmLabel: t('Make live again') },
      ))
    )
      return;
    message.value = '';
    const result = await access.write(
      (signal) => api.activate(organizationId, brandId.value, release.id, signal),
      controller.signal,
    );
    if (!result.ok) {
      refuse(result.failure);
      return;
    }
    releases.show(result.value);
    message.value = t('Release {revision} is live again.', { revision });
  }

  return {
    brandId,
    saved: computed(() => saved.value),
    snapshot: computed(() => snapshot.value),
    releases: releases.releases,
    /** Brings older releases, and those published elsewhere meanwhile. */
    releaseLoader: releases.loader,
    releaseRows,
    /** The brand's records could not be read, and nothing older is known. */
    unavailable: computed(() => draftQuery.error.value !== null && draftQuery.data.value === undefined),
    /** The brand has no record yet. */
    isEmpty: computed(() => draftQuery.data.value === null && !snapshot.value),
    loading: computed(() => reading.value || releases.loading.value),
    blocked,
    locked,
    dirty: readonly(dirty),
    message: readonly(message),
    problems,
    problemAt,
    /** Where a photo of the brand is read. */
    imageOf: (sha256: string) => commerceImage(organizationId, brandId.value, sha256),
    edit,
    refresh,
    discard,
    /** Edits this tab kept when its page was replaced; offered until they are restored or discarded. */
    kept: kept.offered,
    restoreKept,
    discardKept: kept.discard,
    start,
    adoptPreserved,
    save,
    attach,
    publish,
    withdraw,
    activate,
  };
}
export type CommerceDraftControls = ReturnType<typeof useCommerceDraft>;
