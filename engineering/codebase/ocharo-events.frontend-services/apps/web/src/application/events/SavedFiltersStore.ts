import { noSavedFilters, savedFiltersText, type SavedFilters } from '@/domain/events/models/SavedFilters';
import { isSessionEnded, onPersonChange, onSignInAgain, revalidateSession } from '@/integration/common/IdentitySession';
import { createSavedFiltersClient, type StoredSavedFilters } from '@/integration/events/SavedFiltersClient';

/** Runs when a choice taken back yields to a set saved elsewhere: `server` takes the place of `replaced`. */
export type ServerSetListener = (server: SavedFilters, replaced: SavedFilters) => void;

/** Defines one organization's saved filters for every page of the tab: what is stored and the writes underway. */
export interface SavedFiltersStore {
  /** The set the server holds once the queue drains, as `savedFiltersText`; undefined while unknown. */
  readonly known: string | undefined;
  /** Counts the writes sent, so a read can tell it was overtaken. */
  readonly generation: number;
  /** Saves `saved` after `delay` ms, in place of a change still waiting; `canSend` is asked when it is sent. */
  schedule(saved: SavedFilters, canSend: () => boolean, delay: number): void;
  /** Sends the waiting change now. */
  flush(): void;
  /** Writes the empty set in place of a waiting change, unless the stored row already holds it. */
  clear(): void;
  /** Takes what a read answered, unless a write was sent after it began at `generation`. */
  adopt(read: StoredSavedFilters, generation: number): void;
  /** Resolves once no write is underway. */
  settled(): Promise<void>;
  /** Sends what is unsent at once, in place of the write underway, for a tab being left. */
  unload(): void;
  /** Listens for a set saved elsewhere taking a choice's place; returns what stops listening. */
  onServerSet(listener: ServerSetListener): () => void;
  /** Sends the choice an ended session kept back, its person having signed in again. */
  release(): void;
  /** Drops everything unsent: the person it belongs to has left the tab. */
  drop(): void;
}

/** The most times one choice is sent while the stored revision keeps moving under it. */
const maxSends = 3;

/** Whether this session has already warned that the saved filters failed; one line is enough. */
let warned = false;

/** How many times a person has signed in again, which tells a refusal that is already out of date. */
let returns = 0;

/** Logs the first failure of the saved filters in a session, and none after it; the person is told nothing. */
export function warnSavedFiltersFailure(status: number): void {
  if (warned) return;
  warned = true;
  console.warn(
    `The saved events filters could not be read or saved (status ${status}); the filters work on this device only.`,
  );
}

function createSavedFiltersStore(organizationId: string): SavedFiltersStore {
  const client = createSavedFiltersClient(organizationId);
  let known: string | undefined;
  /** Whether a row is stored: false only after a read that found none, so the first "Clear all" still writes one. */
  let stored = false;
  let generation = 0;
  /** The stored revision the server last answered; while `null` a save replaces whatever is stored. */
  let revision: number | null = null;
  /** The set the server last answered, which tells a choice made since from one taken back. */
  let answered: string | undefined;
  let waiting: { readonly saved: SavedFilters; readonly canSend: () => boolean } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The set to send once the write underway answers; a later one takes its place. */
  let queued: SavedFilters | null = null;
  /** The set being sent, until the server holds it or it is given up. */
  let unsettled: SavedFilters | null = null;
  /** A choice an ended session could not save, kept until its person signs in again. */
  let held: SavedFilters | null = null;
  let draining: Promise<void> | null = null;
  let underway: AbortController | null = null;
  const listeners = new Set<ServerSetListener>();

  function hear(answer: StoredSavedFilters): void {
    revision = answer.revision;
    answered = savedFiltersText(answer.record?.filters ?? noSavedFilters);
  }

  /** A set that failed is not remembered as stored, so the next change to it sends it again. */
  function fail(saved: SavedFilters, status: number): void {
    warnSavedFiltersFailure(status);
    // The save may have landed unheard, so the last answer no longer tells a choice taken back.
    answered = undefined;
    if (known === savedFiltersText(saved) && !queued) known = undefined;
  }

  /** Keeps a choice the server does not hold, a later one in its place, for its person's next sign-in. */
  function hold(saved: SavedFilters): void {
    unsettled = null;
    held = queued ?? saved;
    queued = null;
    known = undefined;
  }

  /** A 401 keeps the choice and has the session read again, so the page offers the sign-in. */
  function signedOut(saved: SavedFilters): void {
    hold(saved);
    void revalidateSession();
  }

  /** One request; `null` when it was aborted, as another took its place or its person left the tab. */
  async function put(saved: SavedFilters, expectedRevision: number | null) {
    const sending = (underway = new AbortController());
    const result = await client.write(saved, { expectedRevision, signal: sending.signal });
    if (underway === sending) underway = null;
    return sending.signal.aborted ? null : result;
  }

  /** After a refusal: reads again, then sends a choice made since the last answer, or takes the server's set. */
  async function reconcile(): Promise<void> {
    const before = answered;
    const read = await client.read();
    // Sent on the way out, or dropped with its person, while this was reading.
    if (!unsettled) return;
    // A newer choice takes the refused one's place.
    const choice: SavedFilters = queued ?? unsettled;
    queued = null;
    unsettled = null;
    if (!read.ok) return read.failure.status === 401 ? signedOut(choice) : fail(choice, read.failure.status);
    hear(read.value);
    const text = savedFiltersText(choice);
    if (text === answered) return;
    if (text !== before) {
      unsettled = choice;
      return;
    }
    known = answered;
    stored = read.value.record !== null;
    const server = read.value.record?.filters ?? noSavedFilters;
    listeners.forEach((listener) => listener(server, choice));
  }

  async function deliver(saved: SavedFilters): Promise<void> {
    unsettled = saved;
    for (let sends = 1; unsettled; sends += 1) {
      const sent: SavedFilters = unsettled;
      if (isSessionEnded()) return hold(sent);
      const returnsBefore = returns;
      const result = await put(sent, revision);
      if (!result) return;
      if (!result.ok && result.failure.status === 401) {
        // The person signed in again while this was on its way, so it goes once more on the new session.
        if (returns !== returnsBefore) continue;
        return signedOut(sent);
      }
      if (!result.ok && result.failure.status === 409 && sends < maxSends) {
        await reconcile();
        continue;
      }
      // A service rolled back under this tab refuses a revision, so the set goes once more without one.
      if (!result.ok && result.failure.status === 400 && revision !== null) {
        revision = null;
        continue;
      }
      unsettled = null;
      if (result.ok) hear(result.value);
      else fail(sent, result.failure.status);
    }
  }

  async function drain(): Promise<void> {
    while (queued) {
      const saved = queued;
      queued = null;
      await deliver(saved);
    }
    draining = null;
  }

  function send(saved: SavedFilters): void {
    known = savedFiltersText(saved);
    stored = true;
    generation += 1;
    held = null;
    queued = saved;
    draining ??= drain();
  }

  function cancel(): void {
    clearTimeout(timer);
    waiting = null;
  }

  /** The change still waiting, when it may be sent and is not what the server is to hold already. */
  function due(): SavedFilters | null {
    const change = waiting;
    cancel();
    return change?.canSend() && savedFiltersText(change.saved) !== known ? change.saved : null;
  }

  function flush(): void {
    const saved = due();
    if (saved) send(saved);
  }

  return {
    get known() {
      return known;
    },
    get generation() {
      return generation;
    },
    schedule(saved, canSend, delay) {
      cancel();
      waiting = { saved, canSend };
      timer = setTimeout(flush, delay);
    },
    flush,
    clear() {
      cancel();
      if (known === '' && stored) return;
      // "Clear all" is the person's choice even where the last answer held nothing.
      answered = undefined;
      send(noSavedFilters);
    },
    adopt(read, since) {
      if (since !== generation) return;
      hear(read);
      known = answered;
      stored = read.record !== null;
    },
    async settled() {
      while (draining) await draining;
    },
    unload() {
      // A set on its way that names a revision could be refused unheard, so it is unsent too.
      const latest = due() ?? queued ?? (underway && revision === null ? null : unsettled);
      if (!latest) return;
      queued = null;
      unsettled = null;
      underway?.abort();
      known = savedFiltersText(latest);
      stored = true;
      generation += 1;
      // Nothing hears a refusal once the tab is gone: with no revision this lands over the older set, in any order.
      void put(latest, null).then((result) => {
        if (result?.ok) hear(result.value);
        else if (result) fail(latest, result.failure.status);
      });
    },
    onServerSet(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    release() {
      if (held) send(held);
    },
    drop() {
      cancel();
      queued = null;
      unsettled = null;
      held = null;
      listeners.clear();
      underway?.abort();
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
onSignInAgain(() => {
  returns += 1;
  stores.forEach((store) => store.release());
});

/** Drops every store and lets the next failure warn again, as a new tab does. For tests. */
export function forgetSavedFilters(): void {
  stores.clear();
  window.removeEventListener('pagehide', unloadAll);
  warned = false;
}
