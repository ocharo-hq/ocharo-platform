import { onScopeDispose, readonly, shallowRef, watch, type Ref } from 'vue';
import { useRoute } from 'vue-router';

import { sharedLinkQueryKey } from '@/domain/events/EventFilterQuery';
import {
  holdsSavedFilterKeys,
  isNoSavedFilters,
  noSavedFilters,
  savedFiltersOf,
  savedFiltersQuery,
  savedFiltersText,
} from '@/domain/events/SavedFilters';
import { createSavedFiltersClient } from '@/integration/events/SavedFiltersClient';

import type { AddressFilterQuery } from './UseAddressFilters';

/** How long a change waits for the next one before it is saved, in ms: a run of clicks is one write. */
export const savedFiltersDelay = 600;

/** Whether this session has already warned that the saved filters failed; one line is enough. */
let warned = false;

/** Logs the first failure of the saved filters in a session, and none after it; the person is told nothing. */
function warnOnce(status: number): void {
  if (warned) return;
  warned = true;
  console.warn(
    `The saved events filters could not be read or saved (status ${status}); the filters work on this device only.`,
  );
}

/** Lets the next failure warn again, as a new session does. For tests. */
export function forgetSavedFiltersWarning(): void {
  warned = false;
}

/** The `sessionStorage` key under which a tab remembers the filters of a link the person declined to save, for an organization. */
const declinedStorageKey = (organizationId: string) =>
  `ocharo.events.saved-filters.declined.${organizationId.toLowerCase()}`;

/** Whether the person said "Not now" in this tab to exactly this set of filters (`savedFiltersText`); storage that fails remembers nothing. */
function wasDeclined(organizationId: string, text: string): boolean {
  try {
    return globalThis.sessionStorage.getItem(declinedStorageKey(organizationId)) === text;
  } catch {
    return false;
  }
}

/** Remembers for this tab that the person declined to save exactly this set of filters; storage that fails is ignored. */
function rememberDeclined(organizationId: string, text: string): void {
  try {
    globalThis.sessionStorage.setItem(declinedStorageKey(organizationId), text);
  } catch {
    // The question is then asked again on the next open; the filters keep working.
  }
}

/** What a page hands `useSavedFilters`: where its filters are and how to change them, and when the session may use them. */
export interface SavedFiltersOptions {
  /** The organization the saved set belongs to; empty while none is known. */
  organizationId: () => string;
  /** Whether the Identity session is signed in with `events:read`; nothing is read or written before it is. */
  canRead: () => boolean;
  /** The query values the page's filters write now, search and all: a getter over reactive state, as `AddressFilterState.write`. */
  write: () => AddressFilterQuery;
  /** Takes the filters a query holds in place of the current ones, as `AddressFilterState.read`; a key left out reads as none. */
  read: (query: Readonly<Record<string, string | readonly string[]>>) => void;
}

/** The query values a page writes, without the keys it leaves out. */
function definedQuery(query: AddressFilterQuery): Record<string, string | readonly string[]> {
  return Object.fromEntries(
    Object.entries(query).filter((entry): entry is [string, string | readonly string[]] => entry[1] !== undefined),
  );
}

/** What `useSavedFilters` gives a page: the card's "Clear all" handler, and the offer to save the filters of a link. */
export interface SavedFiltersControls {
  /** The card's "Clear all": the saved set becomes the defaults, at once. */
  clear(): void;
  /** Whether the card shows its notice asking to save the filters a link brought. */
  readonly offer: Readonly<Ref<boolean>>;
  /** "Save": writes the filters the address holds, now. */
  acceptOffer(): void;
  /** "Not now": saves nothing now and remembers, for this tab, to leave this set of filters alone. */
  declineOffer(): void;
}

/**
 * Keeps the person's filters on the server so every device opens on them (`product/features/events-filters.md` § Saved
 * filters); call in a page's setup after its filters are read from the address, the Feed and the Calendar alike, as they
 * share one saved set. The set is the five facet keys (`regions`, `kinds`, `stages`, `cities`, `sources`); the search text,
 * the date preset and the sort are never saved.
 *
 * - A page that opens without explicit filters reads the saved set once the session is signed in with
 *   `events:read`, and takes it through its own filter state (`read`), so its address then shows it; a choice made before
 *   the read answers wins over it.
 * - A page opened on a filter link lets the address win, including an explicitly empty share, and writes nothing until the person
 *   answers or changes a filter. It still reads the saved set, to ask once: `offer` turns true when the read has answered
 *   and the address's filters differ from the saved set (or none is saved), unless this tab already declined exactly this
 *   set (`sessionStorage`, one key per organization, the set's canonical text as its value). `acceptOffer` writes the
 *   address's filters now; `declineOffer` writes nothing and the next change of any filter saves the whole current set
 *   as usual. A change or "Clear all" withdraws the offer.
 * - Every change the person makes saves the five keys after `savedFiltersDelay`, one write for a run of changes. A write
 *   that only applies a read, or whose content equals the set last read or written, is skipped. A write still waiting when
 *   the page closes is sent then.
 * - `clear` (the card's "Clear all") writes the defaults, an empty set, at once; the row then exists and holds nothing
 *   chosen. Nothing deletes it.
 *
 * A failing read or write changes nothing the person sees: the filters keep working on this device, and the first
 * failure of the session logs one `console.warn`.
 */
export function useSavedFilters(options: SavedFiltersOptions): SavedFiltersControls {
  const route = useRoute();
  const held = () => savedFiltersOf(options.write());
  const heldText = () => savedFiltersText(held());
  const ready = () => options.canRead() && options.organizationId() !== '';
  const client = () => createSavedFiltersClient(options.organizationId());
  /** An explicit filter link wins over the saved set, even with no facet values. */
  const fromLink = route.query[sharedLinkQueryKey] === '1' || holdsSavedFilterKeys(route.query);
  const offered = shallowRef(false);
  /** The set of filters the notice asks about, as `savedFiltersText` writes it. */
  let offeredText = '';

  /** The saved set the server holds as far as this page knows (`savedFiltersText`): the last read or written; none before. */
  let known: string | undefined;
  /** Whether a row is stored: false only after a read that found none, so the first "Clear all" still writes the defaults. */
  let stored = false;
  /** What the five keys held when the page last stood still: at open, and after a read was applied. Only a change from it is the person's. */
  let baseline = heldText();
  /** Whether the person changed a filter since the page opened. */
  let changed = false;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function readSaved(): Promise<void> {
    const result = await client().read();
    if (!result.ok) return warnOnce(result.failure.status);
    const saved = result.value?.filters ?? noSavedFilters;
    known = savedFiltersText(saved);
    stored = result.value !== null;
    if (disposed || changed || heldText() !== baseline) return;
    if (fromLink) return askAboutLink();
    if (isNoSavedFilters(saved)) return;
    options.read({ ...definedQuery(options.write()), ...savedFiltersQuery(saved) });
    baseline = heldText();
  }

  /** Offers to save the filters a link brought, once the saved set is known: not when it holds the same, has nothing to save or was declined. */
  function askAboutLink(): void {
    const text = heldText();
    if (text === '' || text === known || wasDeclined(options.organizationId(), text)) return;
    offeredText = text;
    offered.value = true;
  }

  function save(): void {
    timer = undefined;
    if (!ready()) return;
    const saved = held();
    const text = savedFiltersText(saved);
    if (text === known) return;
    known = text;
    stored = true;
    void client()
      .write(saved)
      .then((result) => {
        if (result.ok) return;
        warnOnce(result.failure.status);
        if (known === text) known = undefined;
      });
  }

  /** The card's "Clear all": the defaults are written at once, and the empty set the choices now make is not written again. */
  function clear(): void {
    clearTimeout(timer);
    timer = undefined;
    changed = true;
    offered.value = false;
    if (!ready() || (known === '' && stored)) return;
    known = '';
    stored = true;
    void client()
      .write(noSavedFilters)
      .then((result) => {
        if (result.ok) return;
        warnOnce(result.failure.status);
        if (known === '') known = undefined;
      });
  }

  /** "Save": the filters of the link are the person's now. */
  function acceptOffer(): void {
    offered.value = false;
    clearTimeout(timer);
    save();
  }

  /** "Not now": nothing is written, and this tab does not ask about this set again. */
  function declineOffer(): void {
    offered.value = false;
    rememberDeclined(options.organizationId(), offeredText);
  }

  let started = false;
  watch(
    ready,
    (isReady) => {
      if (!isReady || started) return;
      started = true;
      void readSaved();
    },
    { immediate: true },
  );

  watch(heldText, (text) => {
    if (text === baseline) return;
    baseline = text;
    changed = true;
    offered.value = false;
    clearTimeout(timer);
    timer = setTimeout(save, savedFiltersDelay);
  });

  onScopeDispose(() => {
    disposed = true;
    if (timer !== undefined) {
      clearTimeout(timer);
      save();
    }
  });

  return { clear, offer: readonly(offered), acceptOffer, declineOffer };
}
