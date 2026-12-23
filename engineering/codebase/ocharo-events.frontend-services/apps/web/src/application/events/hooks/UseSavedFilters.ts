import { onScopeDispose, readonly, shallowRef, watch, type Ref } from 'vue';
import { useRoute } from 'vue-router';

import { sharedLinkQueryKey } from '@/domain/events/parsers/EventFilterQuery';
import {
  holdsSavedFilterKeys,
  isNoSavedFilters,
  noSavedFilters,
  savedFilterKeys,
  savedFiltersOf,
  savedFiltersQuery,
  savedFiltersText,
  type SavedFilters,
} from '@/domain/events/models/SavedFilters';
import { holdTab, lastSignedInUser } from '@/integration/common/IdentitySession';
import { createSavedFiltersClient } from '@/integration/events/SavedFiltersClient';

import { savedFiltersStore, warnSavedFiltersFailure } from '../SavedFiltersStore';
import type { AddressFilterQuery } from './UseAddressFilters';

/** How long a change waits for the next one before it is saved, in ms: a run of clicks is one write. */
export const savedFiltersDelay = 600;

/** The `sessionStorage` key a tab remembers a declined link's filters under, for an organization and person. */
function declinedStorageKey(organizationId: string): string {
  const key = `ocharo.events.saved-filters.declined.${organizationId.toLowerCase()}`;
  const person = lastSignedInUser()?.person.sub;
  return person ? `${key}.${person}` : key;
}

/** Whether the person said "Not now" to exactly this set in this tab; storage that fails remembers nothing. */
function wasDeclined(organizationId: string, text: string): boolean {
  try {
    return globalThis.sessionStorage.getItem(declinedStorageKey(organizationId)) === text;
  } catch {
    return false;
  }
}

/** Remembers for this tab that the person declined to save exactly this set; storage that fails is ignored. */
function rememberDeclined(organizationId: string, text: string): void {
  try {
    globalThis.sessionStorage.setItem(declinedStorageKey(organizationId), text);
  } catch {
    // The question is then asked again on the next open; the filters keep working.
  }
}

/** Defines what a page hands `useSavedFilters`: its filters and when the session may use them. */
export interface SavedFiltersOptions {
  /** The organization the saved set belongs to; empty while none is known. */
  organizationId: () => string;
  /** Whether the session is signed in with `events:read`; nothing is read or written before it is. */
  canRead: () => boolean;
  /** The query values the page's filters write now, search and all: a getter over reactive state. */
  write: () => AddressFilterQuery;
  /** Takes the filters a query holds in place of the current ones; a key left out reads as none. */
  read: (query: Readonly<Record<string, string | readonly string[]>>) => void;
}

/** The query values a page writes, without the keys it leaves out. */
function definedQuery(query: AddressFilterQuery): Record<string, string | readonly string[]> {
  return Object.fromEntries(
    Object.entries(query).filter((entry): entry is [string, string | readonly string[]] => entry[1] !== undefined),
  );
}

/** Defines what `useSavedFilters` gives a page: "Clear all", and the offer to save the filters of a link. */
export interface SavedFiltersControls {
  /** The card's "Clear all": the saved set becomes the defaults, at once. */
  clear(): void;
  /** Whether the card shows its notice asking to save the filters a link brought. */
  readonly offer: Readonly<Ref<boolean>>;
  /** "Save": writes the filters the address holds, now. */
  acceptOffer(): void;
  /** "Not now": saves nothing now and remembers, for this tab, to leave this set of filters alone. */
  declineOffer(): void;
  /** Takes the filters an address just brought as shown, not chosen, so they are never saved by themselves. */
  follow(): void;
}

/** Keeps the person's filters on the server, one set for the Feed and the Calendar; call it in a page's setup. */
export function useSavedFilters(options: SavedFiltersOptions): SavedFiltersControls {
  const route = useRoute();
  const held = () => savedFiltersOf(options.write());
  const heldText = () => savedFiltersText(held());
  /** False once another person signs in at this tab: this page then reads and saves nothing. */
  const isOwnTab = holdTab();
  const ready = () => isOwnTab() && options.canRead() && options.organizationId() !== '';
  const store = () => savedFiltersStore(options.organizationId());
  /** An explicit filter link wins over the saved set, even with no facet values. */
  const fromLink = route.query[sharedLinkQueryKey] === '1' || holdsSavedFilterKeys(route.query);
  const offered = shallowRef(false);
  /** The set of filters the notice asks about, as `savedFiltersText` writes it. */
  let offeredText = '';

  /** What the five keys held when the page last stood still; only a change from it is the person's. */
  let baseline = heldText();
  /** Whether the person changed a filter since the page opened. */
  let changed = false;
  /** Whether an address brought other filters since the page opened. */
  let followed = false;
  let disposed = false;
  let stopListening: (() => void) | undefined;

  /** Shows the set saved elsewhere in place of a choice taken back, when the page still holds that choice. */
  function takeServerSet(server: SavedFilters, replaced: SavedFilters): void {
    if (heldText() !== savedFiltersText(replaced)) return;
    const owned: readonly string[] = savedFilterKeys;
    const others = Object.entries(definedQuery(options.write())).filter(([key]) => !owned.includes(key));
    options.read({ ...Object.fromEntries(others), ...savedFiltersQuery(server) });
    baseline = heldText();
  }

  async function readSaved(): Promise<void> {
    const shared = store();
    stopListening = shared.onServerSet(takeServerSet);
    // A change another page left behind reaches the server before the set is read.
    shared.flush();
    await shared.settled();
    const since = shared.generation;
    const result = await createSavedFiltersClient(options.organizationId()).read();
    if (!result.ok) return warnSavedFiltersFailure(result.failure.status);
    shared.adopt(result.value, since);
    if (disposed || changed || followed || heldText() !== baseline) return;
    if (fromLink) return askAboutLink();
    const saved = result.value.record?.filters ?? noSavedFilters;
    if (since !== shared.generation || isNoSavedFilters(saved)) return;
    options.read({ ...definedQuery(options.write()), ...savedFiltersQuery(saved) });
    baseline = heldText();
  }

  /** Offers to save a link's filters, unless they are the saved set, hold nothing or were declined. */
  function askAboutLink(): void {
    const text = heldText();
    if (text === '' || text === store().known || wasDeclined(options.organizationId(), text)) return;
    offeredText = text;
    offered.value = true;
  }

  function save(delay: number): void {
    if (options.organizationId() !== '') store().schedule(held(), ready, delay);
  }

  /** The card's "Clear all": the defaults are written at once, and never again for the emptied choices. */
  function clear(): void {
    changed = true;
    offered.value = false;
    if (ready()) store().clear();
  }

  /** "Save": the filters of the link are the person's now. */
  function acceptOffer(): void {
    offered.value = false;
    save(0);
    store().flush();
  }

  /** "Not now": nothing is written, and this tab does not ask about this set again. */
  function declineOffer(): void {
    offered.value = false;
    rememberDeclined(options.organizationId(), offeredText);
  }

  function follow(): void {
    if (heldText() === baseline) return;
    baseline = heldText();
    followed = true;
    offered.value = false;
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
    save(savedFiltersDelay);
  });

  onScopeDispose(() => {
    disposed = true;
    stopListening?.();
    if (options.organizationId() !== '') store().flush();
  });

  return { clear, offer: readonly(offered), acceptOffer, declineOffer, follow };
}
