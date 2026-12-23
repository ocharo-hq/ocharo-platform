import { computed, onBeforeUnmount, onMounted, onScopeDispose, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import { AppErrorType } from '@wod-sdk-beta/fe/foundation/results';

import { refreshCatalogue, type DesignSource } from '../../domain/design/CatalogueDesign';
import { DesignRefusal, type DesignDocument, type DesignSnapshot } from '../../domain/design/EditorModels';
import { uiMessages } from '../../domain/shared/UiMessages';
import { describeRefusal } from '../../integration/catalogue/CatalogueApi';
import { designApi } from '../../integration/design/DesignApi';
import { notifyCatalogueSaved, notifyError, requestConfirmation } from '../common/UseFeedback';
import { usePageOwner } from '../common/UseIdentitySession';
import { useUnsavedGuard } from '../common/UseUnsavedGuard';
import { useUiLocale } from '../shared/UseUiLocale';
import { draftOf, useCatalogueDraft, type DesignDraft, type DraftEditOptions } from './UseCatalogueDraft';
import { useCatalogueExport } from './UseCatalogueExport';
import { useCatalogueRelease } from './UseCatalogueRelease';
import { useDeferredFields } from './UseDeferredFields';
import { useDesignJob } from './UseDesignJob';
import { RecoveryCondition, useDraftRecovery } from './UseDraftRecovery';

/** Represents a save refused because the catalogue was saved elsewhere first. */
export interface DesignConflict {
  /** The revision the refused edits started from. */
  readonly revision: number;
}

/** Whether `cause` is a request failure the design API returned, rather than a local render or export error. */
function isApiFailure(cause: unknown): cause is ApiFailure {
  return typeof cause === 'object' && cause !== null && 'code' in cause && 'status' in cause && 'problem' in cause;
}

/** Resolves a failure's copy: the API's reason for a refusal, a refused design's, or a local error by its key. */
export function describeDesignFailure(
  cause: ApiFailure | unknown,
  translate: (source: string, variables?: Record<string, string | number>) => string,
  fallback = 'Unable to save this catalogue.',
): string {
  if (isApiFailure(cause)) return describeRefusal(cause, translate);
  if (cause instanceof DesignRefusal) return translate(cause.message, cause.variables);
  return translate(cause instanceof Error && Object.hasOwn(uiMessages, cause.message) ? cause.message : fallback);
}

/** Manages the open catalogue: its draft, saves and conflicts, recovery copies, exports and releases. */
export function useCatalogueDocument() {
  const route = useRoute();
  const router = useRouter();
  const { t } = useUiLocale();
  const isOwner = usePageOwner();
  const document = shallowRef<DesignDocument | null>(null);
  const source = shallowRef<DesignSource | null>(null);
  const conflict = shallowRef<DesignConflict | null>(null);
  const loading = shallowRef(true);
  const job = useDesignJob((cause) => describeDesignFailure(cause, t));
  const draft = useCatalogueDraft();
  const recovery = useDraftRecovery(draft, () => document.value?.revision);
  const exporter = useCatalogueExport({ draft, source, job, refreshProducts });
  const release = useCatalogueRelease({ document, draft, source, job, exporter });
  const fields = useDeferredFields();
  /** Whether there is work to lose: an edit of the draft, or text a field still holds back. */
  const dirty = computed(() => draft.dirty.value || fields.isPending.value);
  let openedId = '';
  let reading: AbortController | undefined;
  let isDisposed = false;

  const routeId = () => String(route.params.id ?? '');

  // ── Open ──

  /** Lets go of the open catalogue, so a failed read never shows one catalogue under another's address. */
  function close(): void {
    recovery.close();
    draft.reset(null);
    document.value = null;
    source.value = null;
    conflict.value = null;
    exporter.reset();
    release.reset();
    job.announce('');
    openedId = '';
  }

  /** Reads the route's catalogue and replaces the draft with it. */
  async function load(): Promise<void> {
    reading?.abort();
    const current = new AbortController();
    reading = current;
    if (openedId !== routeId()) close();
    loading.value = true;
    try {
      const id = routeId();
      release.open(id, current.signal);
      const [detail, library] = await Promise.all([
        designApi.get(id, current.signal),
        designApi.source(current.signal),
      ]);
      if (current.signal.aborted) return;
      if (!detail.ok) return job.fail(detail.failure);
      if (!library.ok) return job.fail(library.failure);
      openedId = id;
      document.value = detail.value;
      source.value = library.value;
      conflict.value = null;
      draft.reset(draftOf(detail.value));
      recovery.open(detail.value);
    } catch (cause) {
      if (!current.signal.aborted) job.fail(cause);
    } finally {
      if (reading === current) loading.value = false;
    }
  }

  /** Reads the catalogue again, asking first when that discards unsaved changes. */
  async function reload(refreshDocument: () => Promise<unknown> = load): Promise<void> {
    if (job.busy.value) return;
    settleFields();
    if (
      draft.dirty.value &&
      !(await requestConfirmation(t('Discard unsaved changes?'), { confirmLabel: t('Discard changes') }))
    )
      return;
    await job.run(async () => void (await refreshDocument()));
  }

  // ── Edit ──

  /** Takes the text a field still holds into the draft, and the draft into this tab's recovery copy. */
  function settleFields(): void {
    fields.commit();
    if (draft.dirty.value) recovery.store();
  }

  /** Applies one edit while no action runs; a refused one is reported and leaves the draft as it was. */
  function attempt(edit: () => boolean): boolean {
    if (job.busy.value) return false;
    try {
      return edit();
    } catch (cause) {
      if (!(cause instanceof DesignRefusal)) throw cause;
      job.fail(cause);
      return false;
    }
  }

  function change(edit: (next: DesignSnapshot) => void, options?: DraftEditOptions): boolean {
    return attempt(() => draft.change(edit, options));
  }

  function replace(next: DesignSnapshot, options?: DraftEditOptions): boolean {
    return attempt(() => draft.record({ title: draft.title.value, snapshot: next }, options));
  }

  function setTitle(title: string): boolean {
    const snapshot = draft.snapshot.value;
    return !!snapshot && attempt(() => draft.record({ title, snapshot }, { coalesceKey: 'title' }));
  }

  /** Reads the products again and brings their fields into the draft as one undo step. */
  async function refreshProducts(signal?: AbortSignal): Promise<boolean> {
    const library = await designApi.source(signal);
    if (!library.ok) {
      job.fail(library.failure);
      return false;
    }
    source.value = library.value;
    if (draft.current.value) draft.record(withProductFields(draft.current.value));
    return true;
  }

  /** Takes current product fields into a draft's design. */
  function withProductFields({ title, snapshot }: DesignDraft): DesignDraft {
    return { title, snapshot: source.value ? refreshCatalogue(snapshot, source.value.products) : snapshot };
  }

  async function refresh(): Promise<void> {
    await job.run(async () => {
      if (await refreshProducts()) job.announce(t('Product fields refreshed. Save to keep this version.'));
    });
  }

  // ── Save ──

  /** Saves the draft over a revision; edits and undo steps outlive the save unless the server answers other content. */
  async function write(base: DesignDocument): Promise<void> {
    if (!draft.current.value || !isOwner()) return;
    const { title, snapshot } = withProductFields(draft.current.value);
    const sent = { title: title.trim(), snapshot };
    const saved = await designApi.save(base.id, sent.title, sent.snapshot, base.revision);
    if (!saved.ok) {
      if (saved.failure.type !== AppErrorType.Conflict || !(await isOutdated(base))) return job.fail(saved.failure);
      conflict.value = { revision: base.revision };
      return notifyError(t('This catalogue was saved elsewhere. Keep your version or reload theirs.'));
    }
    if (!isDisposed) notifyCatalogueSaved(saved.value, route.path.endsWith('/pdf') ? 'pdf' : 'web');
    // A successful write is durable even when its separate detail refresh fails.
    conflict.value = null;
    document.value = { ...base, ...sent, revision: saved.value.revision };
    draft.settle(sent);
    recovery.store();
    const detail = await designApi.get(saved.value.id);
    if (!detail.ok) return job.fail(detail.failure);
    adopt(detail.value);
    job.announce(t('Catalogue saved.'));
  }

  /** Whether the server holds a later revision than `base`; a taken address or an archive refuses a save as well. */
  async function isOutdated(base: DesignDocument): Promise<boolean> {
    const latest = await designApi.get(base.id);
    return latest.ok && latest.value.revision > base.revision;
  }

  /** Takes the server's document, keeping the undo steps when it holds what the draft holds. */
  function adopt(value: DesignDocument): void {
    document.value = value;
    draft.rebase(draftOf(value));
    if (draft.dirty.value) draft.reset(draftOf(value));
    recovery.store();
  }

  async function save(): Promise<void> {
    await job.run(async () => {
      if (document.value) await write(document.value);
    });
  }

  /** Reads what the server holds now, as the base the next save starts from. */
  async function readLatest(): Promise<DesignDocument | null> {
    if (!document.value) return null;
    const latest = await designApi.get(document.value.id);
    if (!latest.ok) {
      job.fail(latest.failure);
      return null;
    }
    document.value = latest.value;
    draft.rebase(draftOf(latest.value));
    conflict.value = null;
    return latest.value;
  }

  /** Settles a conflict with the other person's version; Undo brings the refused edits back. */
  async function reloadTheirs(): Promise<void> {
    await job.run(async () => {
      const latest = await readLatest();
      if (!latest) return;
      draft.record(draftOf(latest));
      recovery.store();
      job.announce(t('Revision {revision} is open. Undo brings your changes back.', { revision: latest.revision }));
    });
  }

  /** Settles a conflict by saving the refused edits over the latest revision. */
  async function keepMine(): Promise<void> {
    await job.run(async () => {
      const latest = await readLatest();
      if (!latest) return;
      // A save that timed out may have reached the server, which then already holds these edits.
      if (draft.dirty.value) await write(latest);
      else job.announce(t('Catalogue saved.'));
    });
  }

  // ── Restore ──

  /** Opens a saved revision as an unsaved draft, one Undo away from the current one. */
  async function restore(revision: number): Promise<void> {
    if (!document.value) return;
    const { id } = document.value;
    const isAccepted = await requestConfirmation(
      t('Restore this revision as an unsaved draft? Current changes can be recovered with Undo.'),
      { confirmLabel: t('Restore revision') },
    );
    if (!isAccepted) return;
    await job.run(async () => {
      const old = await designApi.revision(id, revision);
      if (!old.ok) return job.fail(old.failure);
      draft.record(draftOf(old.value));
      job.announce(t('Historical revision loaded. Save to create a new revision.'));
    });
  }

  /** Opens the offered copy as an unsaved draft, asking first when the catalogue was saved since it began. */
  async function restoreRecovery(): Promise<void> {
    const offer = recovery.offer.value;
    if (!offer?.snapshot || job.busy.value) return;
    if (
      recovery.outdated.value &&
      !(await requestConfirmation(
        t(
          'This copy started from revision {base}, and the catalogue is now at revision {revision}. Saving the copy replaces the newer work.',
          { base: offer.baseRevision ?? 0, revision: document.value?.revision ?? 0 },
        ),
        { confirmLabel: t('Restore recovery copy') },
      ))
    )
      return;
    draft.record({ title: offer.title, snapshot: offer.snapshot });
    recovery.dismiss();
    if (offer.condition === RecoveryCondition.Repairable)
      job.announce(t('Some sizes or names could not be used and were corrected. Check the pages before saving.'));
  }

  // ── Leave ──

  /** Keeps what was typed before the page goes, and has the browser ask when that is work to lose. */
  function holdPage(event: BeforeUnloadEvent): void {
    settleFields();
    if (draft.dirty.value) event.preventDefault();
  }

  // Registered ahead of the unsaved guard: typed text counts, and a running action explains itself, before it asks.
  onScopeDispose(
    router.beforeEach((to, from) => {
      if (to.path !== from.path) settleFields();
      // A repeated read has nothing to lose, so it never holds the person here.
      if (!job.busy.value || loading.value || to.path === from.path) return true;
      notifyError(
        t(
          job.cancellable.value
            ? 'An export is still running. Cancel it or wait for it to finish, then leave.'
            : 'The last action is still finishing. Wait a moment, then leave.',
        ),
      );
      return false;
    }),
  );
  useUnsavedGuard(() => dirty.value, {
    message: 'Leave without saving catalogue changes? A recovery copy remains in this browser tab.',
    confirmLabel: 'Leave designer',
  });

  watch(routeId, () => void load());
  onMounted(() => {
    // A phone ends a page without asking first, so its end keeps the text as well.
    window.addEventListener('beforeunload', holdPage);
    window.addEventListener('pagehide', settleFields);
    void load();
  });
  // Another person signing in ends the page without a question; the text waits for the first one's return.
  onBeforeUnmount(settleFields);
  onScopeDispose(() => {
    window.removeEventListener('beforeunload', holdPage);
    window.removeEventListener('pagehide', settleFields);
    isDisposed = true;
    reading?.abort();
  });

  return {
    // ── State ──
    document: computed(() => document.value),
    snapshot: draft.snapshot,
    title: draft.title,
    source: computed(() => source.value),
    dirty,
    canUndo: draft.canUndo,
    canRedo: draft.canRedo,
    loading: computed(() => loading.value),
    busy: job.busy,
    cancellable: job.cancellable,
    notice: job.notice,
    conflict: computed(() => conflict.value),
    recovery: recovery.offer,
    recoveryOutdated: recovery.outdated,
    exportable: exporter.exportable,
    preflight: computed(() => exporter.preflight.value),
    prepared: release.prepared,
    excluded: release.excluded,
    revisions: computed(() => release.revisions.value),
    releases: release.releases,
    releasesLoaded: release.releasesLoaded,
    releasesFailure: release.releasesFailure,
    languages: release.languages,
    // ── Open and edit ──
    load,
    reload,
    attachFields: fields.attach,
    change,
    replace,
    setTitle,
    undo: () => attempt(draft.undo),
    redo: () => attempt(draft.redo),
    refresh,
    // ── Save and restore ──
    save,
    reloadTheirs,
    keepMine,
    restore,
    restoreRecovery,
    dismissRecovery: recovery.dismiss,
    downloadRecovery: recovery.download,
    // ── Export and release ──
    download: exporter.download,
    prepare: release.prepare,
    publish: release.publish,
    withdraw: release.withdraw,
    history: release.history,
    readReleases: release.readReleases,
    cancel: job.cancel,
    announce: job.announce,
  };
}

export type CatalogueDocumentControls = ReturnType<typeof useCatalogueDocument>;
