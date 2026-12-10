import { filterQueryKeys, readQueryValues } from './EventFilterQuery';

/**
 * The filters a person keeps on the server (`product/features/events-filters.md` § Saved filters): the choices of the
 * shared card's five facets, under the address keys of the card (`regions`, `kinds`, `stages`, `cities`, `sources`), so one
 * saved set serves the Feed and the Calendar and reads the same on every device. The search text, the date preset and the
 * sort are the page's and are not saved. Nothing here names a page.
 */

/** The five address keys a saved set holds, in the card's order: the keys the card's facets are kept under. */
export const savedFilterKeys = Object.values(filterQueryKeys);
export type SavedFilterKey = (typeof savedFilterKeys)[number];

/** A saved set: the values chosen under each key, none for a facet with no choice. The region has at most one. */
export type SavedFilters = Readonly<Record<SavedFilterKey, readonly string[]>>;

/** Nothing chosen under any of the five keys. */
export const noSavedFilters: SavedFilters = { regions: [], kinds: [], stages: [], cities: [], sources: [] };

/**
 * The saved set a query (an address's, or what a page's filters write) holds: each of the five keys read as the card
 * reads it, trimmed, once, an empty value left out; every other key is ignored. A key that is absent or not text reads as
 * none, so a malformed answer never throws.
 */
export function savedFiltersOf(query: Readonly<Record<string, unknown>>): SavedFilters {
  return {
    regions: readQueryValues(query.regions),
    kinds: readQueryValues(query.kinds),
    stages: readQueryValues(query.stages),
    cities: readQueryValues(query.cities),
    sources: readQueryValues(query.sources),
  };
}

/** Whether a query holds a value under any of the five keys; a link that names one carries filters, one that does not carries none. */
export function holdsSavedFilterKeys(query: Readonly<Record<string, unknown>>): boolean {
  return !isNoSavedFilters(savedFiltersOf(query));
}

/** Whether nothing is chosen under any key. */
export function isNoSavedFilters(saved: SavedFilters): boolean {
  return savedFilterKeys.every((key) => saved[key].length === 0);
}

/**
 * The saved set as one text to compare: the same choices in any order are the same set, and an empty set is `''`, so a
 * set read as none and one written as none are the same.
 */
export function savedFiltersText(saved: SavedFilters): string {
  return isNoSavedFilters(saved) ? '' : JSON.stringify(savedFilterKeys.map((key) => [...saved[key]].sort()));
}

/** The query values of a saved set, a key for each facet that has a choice, as an address holds them. */
export function savedFiltersQuery(saved: SavedFilters): Record<string, string[]> {
  return Object.fromEntries(
    savedFilterKeys.filter((key) => saved[key].length > 0).map((key) => [key, [...saved[key]]]),
  );
}

/** The route of the person's saved set in an organization, on this app's own backend. */
export function savedFiltersPath(organizationId: string): string {
  return `/api/organizations/${encodeURIComponent(organizationId)}/me/events-filters`;
}
