import { computed, ref, toRaw } from 'vue';
import { AuthStatus, BffSessionExtensions } from '@wod-sdk-beta/fe/auth';
import { ApiFailureFactory, type ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions, type Result } from '@wod-sdk-beta/fe/foundation/results';
import { useAppQuery, useQueryCache } from '@wod-sdk-beta/fe/query';
import type {
  AppearanceInput,
  BrandAppearance,
  BrandIdentity,
  ConsumerView,
  DraftView,
  PublicBrand,
  ReleaseSummary,
  RevisionSummary,
} from '../../domain/brand/BrandModels';
import { isOverImageLimits } from '../../domain/brand/ImageLimits';
import {
  brandApi,
  brandUrls,
  describeFailure,
  describeRefusal,
  oversizedImageRefusal,
  readImageSize,
} from '../../integration/brand';
import { identityBridge } from '../../integration/common/IdentitySession';
import { notifyError } from '../common/UseFeedback';
import { noteRefusal } from '../common/UseIdentitySession';
import { BrandQueryKeys } from './BrandQueryKeys';

/** Everything the frame and its pages read from Brand's API, as one acknowledged moment. */
export interface BrandSnapshot {
  readonly draft: DraftView;
  readonly releases: ReleaseSummary[];
  readonly history: RevisionSummary[];
  readonly appearances: BrandAppearance[];
  readonly consumers: ConsumerView[];
  /** The published kit; absent before the first release, and kept from the last read when only it fails. */
  readonly kit: PublicBrand | null;
}

/** What a command says once acknowledged, and how it takes a refusal. */
interface CommandOptions {
  /** The notice an acknowledged command leaves. */
  readonly message?: string;
  /** The statuses whose refusal is told in the server's own sentence. */
  readonly serverWorded?: readonly number[];
  /** The statuses after which the newer state is read, before anyone is offered a choice over it. */
  readonly rereadOn?: readonly number[];
  /** Runs once that newer state is read. */
  readonly onReread?: () => void;
}

/** A save or cancel of an event that another change got ahead of, or that no longer exists. */
const EventRefusal = { serverWorded: [404, 409], rereadOn: [404, 409] } as const;

/** The shortest time an asked-for read shows as running, so the user can tell it ran. */
export const RefreshMinimumMs = 400;

/** The copy for a failure that left no API answer. */
const UnexpectedFailure = 'The request did not complete. Your changes are still kept; try again.';

// Local interface state shared by the frame and its pages; server values live in the query cache.
const error = ref<string | null>(null);
const notice = ref<string | null>(null);
const mutating = ref(false);
const refreshing = ref(false);
let pendingRefresh: Promise<void> | null = null;

// A new person or organization starts with no banner of the old one; the query client clears their reads.
let sessionIdentity: string | null = null;
identityBridge.subscribeSession(({ status, user }) => {
  const next = status === AuthStatus.Authenticated && user ? BffSessionExtensions.identity(user) : null;
  if (next === sessionIdentity) return;
  sessionIdentity = next;
  error.value = null;
  notice.value = null;
});

/** Toasts a failure in safe copy; a cancellation or a 401 stays quiet, and a 403 re-reads the session. */
function report(failure: ApiFailure, isServerWorded = false): void {
  void noteRefusal(failure);
  if (failure.status === 401) return;
  const message = isServerWorded ? describeRefusal(failure) : describeFailure(failure);
  if (!message) return;
  error.value = message;
  notifyError(message);
}

/** Reads one older page of a list; a failure is reported and answers nothing. */
async function readOlder<T>(read: () => Promise<Result<T[], ApiFailure>>): Promise<T[] | null> {
  const result = await read();
  if (result.ok) return result.value;
  report(result.failure);
  return null;
}

/** Reads the five administrative projections and the published kit together; any administrative failure fails all. */
async function readSnapshot(
  signal: AbortSignal,
  lastKit: PublicBrand | null,
): Promise<Result<BrandSnapshot, ApiFailure>> {
  const [draft, releases, history, appearances, consumers, kit] = await Promise.all([
    brandApi.draft(signal),
    brandApi.releases(signal),
    brandApi.history(signal),
    brandApi.appearances(signal),
    brandApi.consumers(signal),
    brandApi.publicKit(signal),
  ]);
  if (!draft.ok) return draft;
  if (!releases.ok) return releases;
  if (!history.ok) return history;
  if (!appearances.ok) return appearances;
  if (!consumers.ok) return consumers;
  return ResultExtensions.ok({
    draft: draft.value,
    releases: releases.value,
    history: history.value,
    appearances: appearances.value,
    consumers: consumers.value,
    // The public kit may be absent before the first release; it is not an administrative read failure.
    kit: kit.ok ? kit.value : lastKit,
  });
}

/** Runs one asked-for read at a time, held for {@link RefreshMinimumMs}; a second ask joins the running one. */
function startRefresh(read: () => Promise<void>): Promise<void> {
  if (pendingRefresh) return pendingRefresh;
  refreshing.value = true;
  error.value = null;
  const minimum = new Promise<void>((resolve) => setTimeout(resolve, RefreshMinimumMs));
  pendingRefresh = (async () => {
    try {
      await read();
    } finally {
      await minimum;
      refreshing.value = false;
      pendingRefresh = null;
    }
  })();
  return pendingRefresh;
}

/** Brand's shared server state and serialized commands; a failed read keeps the last complete snapshot. */
export function useBrand() {
  const cache = useQueryCache();
  const query = useAppQuery({
    key: BrandQueryKeys.snapshot,
    queryFn: async ({ signal }) => {
      const outcome = await readSnapshot(signal, cache.get<BrandSnapshot>(BrandQueryKeys.snapshot)?.kit ?? null);
      if (!outcome.ok) report(outcome.failure);
      return outcome;
    },
  });
  // The cache holds acknowledged snapshots that are never edited in place; callers get them as plain objects.
  const snapshot = computed(() => (query.data.value ? toRaw(query.data.value) : null));
  const draft = computed(() => snapshot.value?.draft ?? null);
  const reading = computed(() => refreshing.value || query.isFirstLoad.value);
  const read = () => cache.invalidate(BrandQueryKeys.snapshot);

  /** A command acknowledgement requires a read started after that acknowledgement. */
  async function refreshAfterMutation(): Promise<void> {
    if (pendingRefresh) await pendingRefresh;
    await startRefresh(read);
  }

  async function run<T>(
    action: () => Promise<Result<T, ApiFailure>>,
    { message, serverWorded = [], rereadOn = [], onReread }: CommandOptions = {},
  ): Promise<T | null> {
    if (mutating.value) return null;
    mutating.value = true;
    try {
      // UI commands are disabled during reads; direct callers wait for an older read to settle.
      if (pendingRefresh) await pendingRefresh;
      error.value = null;
      const result = await action();
      if (!result.ok) {
        const { status } = result.failure;
        report(result.failure, serverWorded.includes(status));
        if (rereadOn.includes(status)) {
          await read();
          onReread?.();
        }
        return null;
      }
      if (message) notice.value = message;
      await refreshAfterMutation();
      return result.value;
    } catch {
      error.value = UnexpectedFailure;
      notifyError(UnexpectedFailure);
      return null;
    } finally {
      mutating.value = false;
    }
  }

  return {
    draft,
    releases: computed(() => snapshot.value?.releases ?? []),
    /** The newest saved revisions of the draft. */
    history: computed(() => snapshot.value?.history ?? []),
    /** The releases below the version `before`; nothing when the read failed. */
    olderReleases: (before: number) => readOlder(() => brandApi.releases(undefined, before)),
    /** The saved revisions below `before`; nothing when the read failed. */
    olderHistory: (before: number) => readOlder(() => brandApi.history(undefined, before)),
    appearances: computed(() => snapshot.value?.appearances ?? []),
    consumers: computed(() => snapshot.value?.consumers ?? []),
    kit: computed(() => snapshot.value?.kit ?? null),
    /** The last failure's operator copy, already reported through the toast host. */
    error,
    notice,
    busy: computed(() => mutating.value || reading.value),
    mutating,
    /** True through the first read and every asked-for or acknowledging read. */
    refreshing: reading,
    /** The first read's outcome: the last complete snapshot stays `success` through later failures. */
    queryState: computed<'loading' | 'success' | 'unavailable'>(() =>
      snapshot.value
        ? 'success'
        : query.error.value && !reading.value && !query.isRefreshing.value
          ? 'unavailable'
          : 'loading',
    ),
    urls: brandUrls,
    /** Re-reads every Brand projection; does nothing while a command runs, which reads once it is acknowledged. */
    refresh: () => (mutating.value ? Promise.resolve() : startRefresh(read)),
    currentVersion: (slot: string) =>
      draft.value?.logos.find((v) => v.id === draft.value?.draft.currentLogos[slot]) ?? null,
    versionsFor: (slot: string) => draft.value?.logos.filter((v) => v.slot === slot) ?? [],
    pending: computed(() => (draft.value?.latestRelease ? draft.value.unpublishedChanges : ['Not published yet'])),
    /** Saves the identity against the revision it was edited from; `onConflict` runs when a newer one refuses it. */
    async saveIdentity(identity: BrandIdentity, expectedRevision: number, onConflict?: () => void) {
      if (!draft.value) return null;
      return run(() => brandApi.saveIdentity(expectedRevision, identity), {
        message: 'Identity saved (draft). The apps see it after publishing.',
        rereadOn: [409],
        onReread: onConflict,
      });
    },
    async upload(slot: string, file: File, note: string | null) {
      const person = sessionIdentity;
      const send = async () => {
        const size = await readImageSize(file);
        // Reading takes a moment, in which another person may take the tab: nothing of the last one goes out as theirs.
        if (person !== sessionIdentity) return ResultExtensions.fail(ApiFailureFactory.create('cancelled'));
        if (size && isOverImageLimits(size)) return ResultExtensions.fail(oversizedImageRefusal());
        return brandApi.upload(slot, file, note);
      };
      // Past the size, Brand's server alone knows what is wrong with a file, so its own words are shown.
      return run(send, { message: `${file.name} uploaded.`, serverWorded: [400, 422] });
    },
    async setCurrent(slot: string, versionId: string) {
      const current = draft.value;
      if (!current) return;
      await run(() => brandApi.setCurrent(slot, current.revision, versionId), {
        message: 'Current file chosen — it changes in every app once published.',
        rereadOn: [409],
      });
    },
    async setStatus(versionId: string, status: string) {
      await run(() => brandApi.setStatus(versionId, status));
    },
    /** Publishes the draft; answers the new release, or nothing when it was not published. */
    async publish(note: string | null) {
      const current = draft.value;
      if (!current) return null;
      const release = await run(() => brandApi.publish(current.revision, note), { rereadOn: [409] });
      if (release) notice.value = `Release ${release.version} published: ${release.changes.join('; ')}.`;
      return release;
    },
    async saveAppearance(body: AppearanceInput) {
      return run(() => brandApi.saveAppearance(body), { message: 'Event appearance saved.', ...EventRefusal });
    },
    async cancelAppearance(id: string, expectedRevision: number) {
      await run(() => brandApi.cancelAppearance(id, expectedRevision), {
        message: 'Event cancelled.',
        ...EventRefusal,
      });
    },
  };
}
