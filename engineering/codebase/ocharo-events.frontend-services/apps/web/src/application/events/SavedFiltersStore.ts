import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';

import { feedbackBus } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import {
  layOverSavedFilters,
  noSavedFilters,
  savedFiltersText,
  type SavedFilters,
} from '@/domain/events/models/SavedFilters';
import { isSessionEnded, onPersonChange, onSignInAgain, revalidateSession } from '@/integration/common/IdentitySession';
import {
  createSavedFiltersClient,
  isSessionRefusal,
  type SavedFiltersResult,
  type StoredSavedFilters,
} from '@/integration/events/SavedFiltersClient';

/** Runs when `server` takes the place of `replaced`: a choice yields to it, or is laid over the stored set. */
export type ServerSetListener = (server: SavedFilters, replaced: SavedFilters) => void;

/** Represents what a page opens with. */
export interface OpenedFilters {
  /** The unsaved choice, else the stored set, else the one last answered; undefined while none is known. */
  readonly saved: SavedFilters | undefined;
  /** Whether the stored set was read; a page opened without it asks again when its person is back. */
  readonly isAnswered: boolean;
}

/** Defines one organization's saved filters for every page of the tab. */
export interface SavedFiltersStore {
  /** The unsaved choice, else the set last answered: what a page shows while it reads. */
  known(): SavedFilters | undefined;
  /** Saves what an earlier page left unsaved, then reads the set a page opens with. */
  open(): Promise<OpenedFilters>;
  /** Saves the newest choice after `delay` ms; `before` is what the page held, else the whole set is meant. */
  choose(saved: SavedFilters, delay: number, before?: SavedFilters): void;
  /** Saves a choice still waiting out its delay now. */
  flush(): void;
  /** Saves the empty set now, unless the stored row already holds it. */
  clear(): void;
  /** Sends the unsaved choice on a request that outlives the tab. */
  unload(): void;
  /** Listens for a set saved elsewhere taking a choice's place; returns what stops listening. */
  onServerSet(listener: ServerSetListener): () => void;
  /** Tries a kept choice again, its person having signed in again. */
  release(): void;
  /** Drops the choice unsent: the person who made it has left the tab. */
  drop(): void;
}

/** Represents what was chosen before any read answered: the page's set before and after it. */
interface Change {
  /** `null` when the whole set after it is meant. */
  readonly before: SavedFilters | null;
  readonly after: SavedFilters;
}

/** Represents the person's newest choice until the server answers that it holds it. */
interface Choice {
  readonly saved: SavedFilters;
  readonly text: string;
  /** Whether it is "Clear all", which also writes where nothing was ever stored. */
  readonly isClear: boolean;
  readonly madeAt: number;
  /** Whether it waits for its session or the service, or stands on a set never read: a stored one may be newer. */
  isKept: boolean;
  /** Set for a choice made before any read: it is laid over each set read until the server holds it. */
  change?: Change | undefined;
}

/** Represents the set the server last answered. */
interface Stored {
  readonly saved: SavedFilters;
  readonly text: string;
  /** Whether a row stands behind it; an empty set may be a row or none. */
  readonly hasRow: boolean;
  /** `null` from a service that counts no revisions. */
  readonly revision: number | null;
}

/** How long a choice counts as just made, in ms; a device that slept over it sends it later than any other. */
const freshFor = 10_000;

/** The most times one choice is sent while the stored revision keeps moving under it. */
const maxSends = 3;

/** Tells the person that a choice kept back has yielded: the one thing they are told about saved filters. */
function tellChoiceYielded(): void {
  const { t } = useUiLocale();
  feedbackBus.notify({
    id: 'saved-filters-yielded',
    tone: 'warning',
    title: t('Your last filter change was not saved'),
    description: t('Your saved filters are used instead.'),
    durationMs: 10_000,
  });
}

/** Whether this session has already warned that the saved filters failed; one line is enough. */
let warned = false;

/** Logs the first failure of the saved filters in a session, and none after it. */
function warnSavedFiltersFailure(status: number): void {
  if (warned) return;
  warned = true;
  console.warn(
    `The saved events filters could not be read or saved (status ${status}); the filters work on this device only.`,
  );
}

/** Whether the stored set moved from `before` to `now` by a save that is none of this tab's own `unheard` ones. */
function hasMoved(before: Stored | undefined, now: Stored, unheard: readonly string[]): boolean {
  if (!before) return now.hasRow && !unheard.includes(now.text);
  const isCounted = before.revision !== null && now.revision !== null;
  if (unheard.includes(now.text) && (!isCounted || now.revision! <= before.revision! + unheard.length)) return false;
  return isCounted ? now.revision !== before.revision : now.text !== before.text;
}

function createSavedFiltersStore(organizationId: string): SavedFiltersStore {
  const client = createSavedFiltersClient(organizationId);
  let choice: Choice | null = null;
  /** Runs while the choice waits out its delay; nothing is sent meanwhile. */
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stored: Stored | undefined;
  /** The sets whose saves were never answered for, each of which may have landed all the same. */
  let unheard: readonly string[] = [];
  /** Whether a read has failed; until one succeeds, a choice may stand on less than what is stored. */
  let hasFailedRead = false;
  /** Counts the saves sent, so a read can tell it was overtaken. */
  let generation = 0;
  let underway: { readonly sent: Choice; readonly revision: number | null; readonly aborter: AbortController } | null =
    null;
  let isDelivering = false;
  let isDropped = false;
  /** Settles once nothing is being sent. */
  let work: Promise<void> | null = null;
  const listeners = new Set<ServerSetListener>();

  function hear({ record, revision }: StoredSavedFilters): void {
    const saved = record?.filters ?? noSavedFilters;
    stored = { saved, text: savedFiltersText(saved), hasRow: record !== null, revision };
    unheard = [];
  }

  /** Takes a read's answer: a choice made before any read goes over the set it brought, on the page too. */
  function hearRead(read: StoredSavedFilters): void {
    const isFirst = !stored;
    hear(read);
    const pick = choice;
    if (!pick?.change) return;
    const { before, after } = pick.change;
    const saved = before ? layOverSavedFilters(stored!.saved, before, after) : after;
    const text = savedFiltersText(saved);
    if (text !== pick.text) {
      choice = { ...pick, saved, text };
      listeners.forEach((listener) => listener(saved, pick.saved));
    }
    // What waited for this read goes now.
    if (isFirst) start();
  }

  function noteUnread(failure: ApiFailure): void {
    hasFailedRead = true;
    // The unsaved choice stands on the same unread set: it is kept back, whole.
    if (!stored && choice) {
      choice.isKept = true;
      choice.change = undefined;
    }
    if (!isSessionRefusal(failure)) warnSavedFiltersFailure(failure.status);
  }

  /** Whether the server is known to hold the choice already. */
  const isStored = ({ text, isClear }: Choice): boolean =>
    !unheard.length && stored?.text === text && (stored.hasRow || !isClear);

  function stopWaiting(): void {
    clearTimeout(timer);
    timer = undefined;
  }

  function track(task: Promise<void>): void {
    const next: Promise<void> = Promise.all([work, task]).then(() => {
      if (work === next) work = null;
    });
    work = next;
  }

  async function settled(): Promise<void> {
    while (work) await work;
  }

  /** Runs a call, and once more when its refusal was only this tab's: the person is back, or never left. */
  async function inSession<T extends SavedFiltersResult<unknown> | null>(call: () => Promise<T>): Promise<T> {
    const answer = await call();
    if (!answer || answer.ok || !isSessionRefusal(answer.failure)) return answer;
    // The session is read again, so the page offers the sign-in where it has ended.
    await revalidateSession();
    return isSessionEnded() || isDropped ? answer : call();
  }

  /** One save; `null` when it was aborted, as another took its place or its person left the tab. */
  async function put(sent: Choice, revision: number | null) {
    generation += 1;
    const sending = (underway = { sent, revision, aborter: new AbortController() });
    const { signal } = sending.aborter;
    const result = await client.write(sent.saved, { expectedRevision: revision, signal });
    if (underway === sending) underway = null;
    return signal.aborted ? null : result;
  }

  /** Takes a save's last answer: the server holds the choice, or it is kept for the next occasion. */
  function finish(sent: Choice, result: SavedFiltersResult<StoredSavedFilters>): void {
    if (result.ok) {
      hear(result.value);
      if (choice === sent) choice = null;
      return;
    }
    const { status } = result.failure;
    sent.isKept = true;
    if (isSessionRefusal(result.failure)) return;
    warnSavedFiltersFailure(status);
    if (status !== 400 && status !== 409) unheard = [...unheard, sent.text];
  }

  /** Reads the stored set again and lets it take the place of a choice it is newer than; false when unread. */
  async function reconcile(): Promise<boolean> {
    const before = stored;
    const lost = unheard;
    const read = await inSession(() => client.read());
    if (!read.ok) {
      noteUnread(read.failure);
      return false;
    }
    hearRead(read.value);
    // Sent on the way out while this was reading.
    if (!choice || underway || !stored) return true;
    const isTakenBack = !lost.length && choice.text === before?.text && !choice.isClear;
    const isOld = choice.isKept || Date.now() - choice.madeAt > freshFor;
    if (choice.text !== stored.text && (isOld || isTakenBack) && hasMoved(before, stored, lost))
      yieldTo(stored.saved, choice, isTakenBack);
    else choice.isKept = false;
    return true;
  }

  function yieldTo(server: SavedFilters, replaced: Choice, isTakenBack: boolean): void {
    stopWaiting();
    choice = null;
    listeners.forEach((listener) => listener(server, replaced.saved));
    if (!isTakenBack) tellChoiceYielded();
  }

  /** Sends the newest choice until the server holds it, it yields, or it has to be kept. */
  async function deliver(): Promise<void> {
    isDelivering = true;
    let sends = 0;
    /** Whether the service refused a revision, as one rolled back under this tab does. */
    let namesNone = false;
    try {
      while (choice && !timer && !underway) {
        const sent = choice;
        if (isSessionEnded()) {
          sent.isKept = true;
          return;
        }
        // The first read lays it over the stored set.
        if (sent.change && !stored) return;
        const isRead = !sent.isKept || (await reconcile());
        if (choice !== sent || timer || underway) continue;
        if (!isRead) return;
        if (isStored(sent)) {
          choice = null;
          continue;
        }
        const revision = namesNone ? null : (stored?.revision ?? null);
        const result = await inSession(() => put(sent, revision));
        if (!result) return;
        const status = result.ok ? 200 : result.failure.status;
        if (status === 409 && (sends += 1) < maxSends && (await reconcile())) continue;
        if (status === 400 && revision !== null) {
          namesNone = true;
          continue;
        }
        finish(sent, result);
        if (!result.ok && choice === sent) return;
        sends = 0;
      }
    } finally {
      isDelivering = false;
    }
  }

  function start(): void {
    if (choice && !isDelivering) track(deliver());
  }

  function flush(): void {
    if (!timer) return;
    stopWaiting();
    start();
  }

  function take(saved: SavedFilters, isClear: boolean, before?: SavedFilters): void {
    stopWaiting();
    const text = savedFiltersText(saved);
    // The page reports the emptied choices of a "Clear all" as a change of its own.
    const isCleared = isClear || (choice?.isClear === true && choice.text === text);
    const earlier = choice?.change;
    choice = { saved, text, isClear: isCleared, madeAt: Date.now(), isKept: hasFailedRead && !stored };
    if (stored || hasFailedRead) return;
    // Made before any read answered: a change to the stored set, unless "Clear all" made it the whole one.
    const from = earlier ? earlier.before : (before ?? null);
    choice.change = { before: isCleared ? null : from, after: saved };
  }

  return {
    known: () => (choice ?? stored)?.saved,
    async open() {
      flush();
      start();
      await settled();
      if (choice?.isKept) return { saved: choice.saved, isAnswered: false };
      const since = generation;
      const read = await inSession(() => client.read());
      if (!read.ok) noteUnread(read.failure);
      else if (since === generation) hearRead(read.value);
      return { saved: (choice ?? stored)?.saved, isAnswered: read.ok };
    },
    choose(saved, delay, before) {
      take(saved, false, before);
      timer = setTimeout(flush, delay);
    },
    flush,
    clear() {
      take(noSavedFilters, true);
      start();
    },
    unload() {
      stopWaiting();
      const left = choice;
      if (!left) return;
      if (isSessionEnded()) {
        left.isKept = true;
        return;
      }
      // It waits for a read this tab will not hear; sent blind it would replace the set.
      if (left.change && !stored) return;
      if (!underway && isStored(left)) return;
      // One on its way that names no revision cannot be refused as stale, so it stands by itself.
      if (underway?.sent === left && underway.revision === null) return;
      // Nothing hears a refusal once the tab is gone, so only a kept choice names what it was made over.
      const revision = left.isKept ? (stored?.revision ?? null) : null;
      if (left.isKept && revision === null) return;
      if (underway) {
        // Its answer is never heard now, and it may have landed.
        unheard = [...unheard, underway.sent.text];
        underway.aborter.abort();
      }
      track(
        put(left, revision).then((result) => {
          if (result) finish(left, result);
          if (choice !== left) start();
        }),
      );
    },
    onServerSet(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    release: start,
    drop() {
      stopWaiting();
      isDropped = true;
      choice = null;
      listeners.clear();
      underway?.aborter.abort();
    },
  };
}

const stores = new Map<string, SavedFiltersStore>();
const unloadAll = () => stores.forEach((store) => store.unload());

/** The organization's store, one per tab. */
export function savedFiltersStore(organizationId: string): SavedFiltersStore {
  const key = organizationId.toLowerCase();
  let store = stores.get(key);
  if (!store) {
    store = createSavedFiltersStore(organizationId);
    stores.set(key, store);
    window.addEventListener('pagehide', unloadAll);
  }
  return store;
}

/** @internal Drops every store, with whatever it had still to send. */
function dropStores(): void {
  stores.forEach((store) => store.drop());
  stores.clear();
  window.removeEventListener('pagehide', unloadAll);
}

// What one person left unsent would go out on the next one's session.
onPersonChange(dropStores);
onSignInAgain(() => stores.forEach((store) => store.release()));

/** Drops every store and lets the next failure warn again, as a new tab does. For tests. */
export function forgetSavedFilters(): void {
  stores.clear();
  window.removeEventListener('pagehide', unloadAll);
  warned = false;
}
