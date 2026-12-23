import { noSavedFilters, savedFiltersText, type SavedFilters } from '@/domain/events/models/SavedFilters';
import { createSavedFiltersClient, type SavedFiltersRecord } from '@/integration/events/SavedFiltersClient';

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
  adopt(record: SavedFiltersRecord | null, generation: number): void;
  /** Resolves once no write is underway. */
  settled(): Promise<void>;
  /** Sends what is unsent at once, in place of the write underway, for a tab being left. */
  unload(): void;
}

/** Whether this session has already warned that the saved filters failed; one line is enough. */
let warned = false;

/** Logs the first failure of the saved filters in a session, and none after it; the person is told nothing. */
export function warnSavedFiltersFailure(status: number): void {
  if (warned) return;
  warned = true;
  console.warn(
    `The saved events filters could not be read or saved (status ${status}); the filters work on this device only.`,
  );
}

function createSavedFiltersStore(organizationId: string): SavedFiltersStore {
  let known: string | undefined;
  /** Whether a row is stored: false only after a read that found none, so the first "Clear all" still writes one. */
  let stored = false;
  let generation = 0;
  let waiting: { readonly saved: SavedFilters; readonly canSend: () => boolean } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The set to send once the write underway answers; a later one takes its place. */
  let queued: SavedFilters | null = null;
  let draining: Promise<void> | null = null;
  let underway: AbortController | null = null;

  async function write(saved: SavedFilters): Promise<void> {
    const text = savedFiltersText(saved);
    const sending = (underway = new AbortController());
    const result = await createSavedFiltersClient(organizationId).write(saved, sending.signal);
    if (underway === sending) underway = null;
    if (result.ok || sending.signal.aborted) return;
    warnSavedFiltersFailure(result.failure.status);
    if (known === text && !queued) known = undefined;
  }

  async function drain(): Promise<void> {
    while (queued) {
      const saved = queued;
      queued = null;
      await write(saved);
    }
    draining = null;
  }

  function send(saved: SavedFilters): void {
    known = savedFiltersText(saved);
    stored = true;
    generation += 1;
    queued = saved;
    draining ??= drain();
  }

  function cancel(): void {
    clearTimeout(timer);
    waiting = null;
  }

  function flush(): void {
    const change = waiting;
    cancel();
    if (change?.canSend() && savedFiltersText(change.saved) !== known) send(change.saved);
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
      if (known !== '' || !stored) send(noSavedFilters);
    },
    adopt(record, since) {
      if (since !== generation) return;
      known = savedFiltersText(record?.filters ?? noSavedFilters);
      stored = record !== null;
    },
    async settled() {
      while (draining) await draining;
    },
    unload() {
      flush();
      const latest = queued;
      queued = null;
      if (!latest) return;
      // The older set must not land after this one.
      underway?.abort();
      void write(latest);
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

/** Drops every store and lets the next failure warn again, as a new tab does. For tests. */
export function forgetSavedFilters(): void {
  stores.clear();
  window.removeEventListener('pagehide', unloadAll);
  warned = false;
}
