import { computed, onMounted, onScopeDispose, readonly, shallowRef, type MaybeRefOrGetter } from 'vue';
import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions, type Result } from '@wod-sdk-beta/fe/foundation/results';
import {
  LoadMorePageExtensions,
  LoadMorePhase,
  LoadMoreState,
  offsetPaging,
  useLoadMore,
} from '@wod-sdk-beta/fe/foundation/virtualization';
import { useQueryCache } from '@wod-sdk-beta/fe/query';
import {
  ProductReleaseExtensions,
  ReleaseChangesExtensions,
  type ProductRelease,
  type ReleaseChanges,
} from '../../domain/releases/ProductReleases';
import { describeFailure, describeRefusal, ProblemReason, ProblemReasonExtensions } from '../../integration/catalogue';
import { LostAnswerExtensions } from '../../integration/common/LostAnswer';
import { productReleaseApi, type ReleasePublication } from '../../integration/releases/ProductReleaseApi';
import { CatalogueQueryKeys } from '../catalogue/CatalogueQueryKeys';
import { useCatalogueStore } from '../catalogue/CatalogueStore';
import { requestConfirmation } from '../common/UseFeedback';
import { usePageOwner } from '../common/UseIdentitySession';
import { useReadAgain } from '../common/UseReadAgain';
import { useUiLocale } from '../shared/UseUiLocale';
import { useChangesRefresh } from './UseReleaseChanges';

/** Defines the writes of the releases page, each shown as running on its own control. */
export const ReleaseAction = {
  /** Refers to publishing the saved products. */
  Publish: 'publish',
  /** Refers to taking the live release off the public sites. */
  Withdraw: 'withdraw',
  /** Refers to putting an older release back. */
  Activate: 'activate',
} as const;

export type ReleaseAction = (typeof ReleaseAction)[keyof typeof ReleaseAction];

/** Represents an older release somebody is about to put back. */
export interface ReleaseReturn {
  readonly release: ProductRelease;
  /** What it would change on the public sites, or null while that is read. */
  readonly changes: ReleaseChanges | null;
}

type Outcome = Result<ProductRelease, ApiFailure>;

/** Manages the product releases: what is live, what a publish would change, and the history; `rows` holds its rows. */
export function useProductReleases(rows: MaybeRefOrGetter<HTMLElement | null>) {
  const store = useCatalogueStore();
  const cache = useQueryCache();
  const refreshChanges = useChangesRefresh();
  const { t } = useUiLocale();
  const isOwner = usePageOwner();
  const running = shallowRef<ReleaseAction | null>(null);
  const returning = shallowRef<ReleaseReturn | null>(null);
  const loading = shallowRef(true);
  /** What a publish would change, as it was read or answered last. */
  const changes = shallowRef<ReleaseChanges | null>(null);
  /** What the page learned of single releases beside its history: its writes' answers, and what a read ruled out. */
  const learned = shallowRef<ReadonlyArray<ProductRelease>>([]);
  /** The newest releases as the history was read last. */
  const newest = shallowRef<ReadonlyArray<ProductRelease>>([]);
  const reading = new AbortController();
  let latestRead = 0;
  onScopeDispose(() => reading.abort());

  const loader = useLoadMore<ProductRelease, number>({
    source: offsetPaging(async ({ offset, limit, signal }) => {
      const read = await productReleaseApi.list(
        { pageNumber: Math.floor(offset / limit) + 1, pageSize: limit },
        signal,
      );
      if (!read.ok) return read;
      const page = LoadMorePageExtensions.fromOffsetPage(read.value);
      if (offset === 0) newest.value = page.items;
      // A release made since moves the rows, so the page can begin before the row asked for.
      return ResultExtensions.ok({ ...page, items: page.items.slice(offset % limit) });
    }),
    key: (release) => release.id,
    list: rows,
    isWindowed: false,
    // This page reads the history together with the changes.
    refreshesOnFocus: false,
    // The head is read behind the page's back, and the page then still shows what it knew.
    onFailure: (cause, phase) => phase !== LoadMorePhase.Head && store.fail(describeFailure(cause, t)),
  });

  const historyLoaded = computed(
    () => loader.state.value !== LoadMoreState.FirstLoad && loader.state.value !== LoadMoreState.Unavailable,
  );
  /** Every release the page knows of, newest first, as the answers together tell it. */
  const known = computed(() => {
    const live = changes.value?.liveRelease;
    return ProductReleaseExtensions.join(newest.value, loader.items.value, learned.value, live ? [live] : []);
  });
  const live = computed(() => (known.value[0]?.isLive ? known.value[0] : null));
  /** What a publish would change over the live release; null while the last answer was about another one. */
  const waiting = computed(() =>
    changes.value && (changes.value.liveRelease?.id ?? null) === (live.value?.id ?? null) ? changes.value : null,
  );

  function learn(release: ProductRelease): void {
    learned.value = [...learned.value.filter(({ id }) => id !== release.id), release];
  }

  /** Hands what is known to the sign on the other pages, which reads for itself when that is nothing. */
  function share(): void {
    if (waiting.value) cache.set(CatalogueQueryKeys.releaseChanges, waiting.value);
    // The page was left while its write ran, and the sign stands on the next one already.
    else if (reading.signal.aborted) void refreshChanges();
    else cache.remove(CatalogueQueryKeys.releaseChanges);
  }

  /** Reads what a publish would change now and answers why that failed, or null; the page then keeps what it knew. */
  async function readChanges(): Promise<ApiFailure | null> {
    const ticket = ++latestRead;
    const before = live.value;
    const read = await productReleaseApi.changes(reading.signal);
    // A later read, or a write's answer, replaces this one.
    if (ticket !== latestRead) return null;
    loading.value = false;
    if (!read.ok) return read.failure;
    const now = read.value.liveRelease;
    if (before && now && now.revision < before.revision) return null;
    if (before && now?.id !== before.id) learn({ ...before, isLive: false });
    changes.value = read.value;
    share();
    return null;
  }

  /** Reads what the page asked for and says why that failed. */
  async function readAloud(): Promise<void> {
    const failure = await readChanges();
    if (failure && failure.code !== 'cancelled' && isOwner()) store.fail(describeFailure(failure, t));
  }

  /** Reads everything again, as a person asked for it. */
  async function read(): Promise<void> {
    await Promise.all([readAloud(), loader.refresh()]);
  }

  /** Reads everything again behind what the page shows; a failure changes nothing and is not told. */
  async function readQuietly(): Promise<void> {
    await Promise.all([readChanges(), historyLoaded.value ? loader.refreshHead() : loader.refresh()]);
  }

  /** Shows what a write answered: the release, and after a publish that nothing waits any more. */
  function show(action: ReleaseAction, release: ProductRelease): void {
    latestRead++;
    learn(release);
    if (action === ReleaseAction.Publish) changes.value = ReleaseChangesExtensions.none(release);
    share();
  }

  /** Says why a write was refused, after reading what stands now when the page may no longer show it. */
  async function refuse(cause: ApiFailure): Promise<void> {
    if (cause.status === 409 || LostAnswerExtensions.is(cause)) await Promise.all([read(), readReturn()]);
    // A write is cancelled by the session's end alone, which the frame reports itself.
    if (!isOwner() || cause.code === 'cancelled') return;
    if (ProblemReasonExtensions.is(cause, ProblemReason.ChangesOutdated))
      return store.fail(t('Something changed since these changes were read. Check them again before you go on.'));
    store.fail(LostAnswerExtensions.describe(cause, describeRefusal(cause, t), t));
  }

  /** Runs one write at a time, shows its answer and reads everything again after it; false when it did not happen. */
  async function run(
    action: ReleaseAction,
    send: () => Promise<Outcome | null>,
    describe: (release: ProductRelease) => string,
  ): Promise<boolean> {
    if (running.value) return false;
    running.value = action;
    try {
      const result = await send();
      if (!result) return false;
      if (!result.ok) {
        await refuse(result.failure);
        return false;
      }
      show(action, result.value);
      returning.value = null;
      store.succeed(describe(result.value));
      await readQuietly();
      return true;
    } finally {
      running.value = null;
    }
  }

  /** Sends exactly the changes on screen; what leaves the public sites is named and confirmed first. */
  async function confirmRemovals(
    { fingerprint }: ReleaseChanges,
    note: string,
    send: (publication: ReleasePublication) => Promise<Outcome>,
  ): Promise<Outcome | null> {
    const publication = { fingerprint, note: note.trim() };
    const published = await send({ ...publication, allowRemovals: false });
    if (published.ok || !ProblemReasonExtensions.is(published.failure, ProblemReason.PublicationWouldRemove))
      return published;
    const isAccepted = await requestConfirmation(
      t('The public sites show these now, and will not show them after this publish:'),
      {
        title: t('Remove from the public sites?'),
        confirmLabel: t('Publish and remove'),
        items: ProblemReasonExtensions.removed(published.failure),
      },
    );
    return isAccepted && isOwner() ? send({ ...publication, allowRemovals: true }) : null;
  }

  /** Publishes what is saved, with a note. */
  async function publish(note: string): Promise<boolean> {
    const shown = waiting.value;
    if (!shown) return false;
    return run(
      ReleaseAction.Publish,
      () => confirmRemovals(shown, note, productReleaseApi.publish),
      ({ revision }) => t('Release {revision} is live. The public sites show it on their next read.', { revision }),
    );
  }

  /** Takes the live release off the public sites. */
  function withdraw({ id }: ProductRelease, reason: string): Promise<boolean> {
    return run(
      ReleaseAction.Withdraw,
      () => productReleaseApi.withdraw(id, reason.trim()),
      ({ revision }) => t('Release {revision} is withdrawn. The public feed lists no product now.', { revision }),
    );
  }

  /** Reads what the older release in question would change now; one that cannot come back is let go of. */
  async function readReturn(): Promise<void> {
    const asked = returning.value;
    if (!asked) return;
    const result = await productReleaseApi.returnChanges(asked.release.id);
    if (returning.value?.release.id !== asked.release.id) return;
    if (result.ok) {
      returning.value = { ...asked, changes: result.value };
      return;
    }
    const { status } = result.failure;
    const isGone = status === 404 || status === 409;
    // A read that only failed takes neither the changes on screen nor the note typed under them.
    if (returning.value.changes && !isGone) return;
    returning.value = null;
    if (!isOwner()) return;
    store.fail(describeRefusal(result.failure, t));
    if (isGone) await read();
  }

  /** Opens an older release to put back, with what that would change. */
  async function openReturn(release: ProductRelease): Promise<void> {
    if (running.value) return;
    returning.value = { release, changes: null };
    await readReturn();
  }

  /** Puts the opened older release back as a new one, with a note. */
  async function activate(note: string): Promise<boolean> {
    const asked = returning.value;
    if (!asked?.changes) return false;
    const { release, changes: shown } = asked;
    return run(
      ReleaseAction.Activate,
      () => confirmRemovals(shown, note, (publication) => productReleaseApi.activate(release.id, publication)),
      ({ revision }) =>
        t('Release {revision} is live and shows what release {earlier} showed.', {
          revision,
          earlier: release.revision,
        }),
    );
  }

  onMounted(readAloud);
  useReadAgain(() => {
    // A write reads everything again itself.
    if (!running.value) void Promise.all([readQuietly(), readReturn()]);
  });

  return {
    /** The release the public sites show, or null while they show none. */
    live,
    /** The newest release, when it is the withdrawal of it that left nothing live. */
    withdrawn: computed(() => (known.value[0]?.withdrawnAtUtc ? known.value[0] : null)),
    waiting,
    /** Whether anything was read, so that no live release means that nothing is public. */
    isKnown: computed(() => changes.value !== null || known.value.length > 0),
    /** True through the first read of what is live and what waits. */
    loading: readonly(loading),
    loader,
    /** The history's rows, with what the page learned since they were read. */
    releases: computed(() => (historyLoaded.value ? known.value : [])),
    /** What the loader follows a row by; one it has not read yet stands before its first. */
    rowAttrs: (index: number) => loader.itemAttrs(index - known.value.length + loader.items.value.length),
    /** Whether the history was read, so none means nothing was ever published. */
    historyLoaded,
    /** Whether the first read of the history failed. */
    historyFailed: computed(() => loader.state.value === LoadMoreState.Unavailable),
    /** The number of the older release a release put back; null for none, or one the history was not read down to. */
    sourceRevision: ({ sourceReleaseId }: ProductRelease): number | null =>
      known.value.find(({ id }) => id === sourceReleaseId)?.revision ?? null,
    /** Which write runs now, or null. */
    running: readonly(running),
    read,
    publish,
    withdraw,
    /** The older release about to be put back, or null. */
    returning: computed(() => returning.value),
    openReturn,
    closeReturn(): void {
      if (!running.value) returning.value = null;
    },
    activate,
  };
}
