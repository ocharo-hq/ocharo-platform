import { filterQueryKeys, readQueryValues } from '../parsers/EventFilterQuery';

/** The five address keys a saved set holds, in the card's order: the keys the card's facets are kept under. */
export const savedFilterKeys = Object.values(filterQueryKeys);
export type SavedFilterKey = (typeof savedFilterKeys)[number];

/** A saved set: the values chosen under each key, none for a facet with no choice. The region has at most one. */
export type SavedFilters = Readonly<Record<SavedFilterKey, readonly string[]>>;

/** Nothing chosen under any of the five keys. */
export const noSavedFilters: SavedFilters = { regions: [], kinds: [], stages: [], cities: [], sources: [] };

/** The saved set a query holds; an absent or malformed key reads as none. */
export function savedFiltersOf(query: Readonly<Record<string, unknown>>): SavedFilters {
  return {
    regions: readQueryValues(query.regions),
    kinds: readQueryValues(query.kinds),
    stages: readQueryValues(query.stages),
    cities: readQueryValues(query.cities),
    sources: readQueryValues(query.sources),
  };
}

/** Whether a query holds a value under any of the five keys. */
export function holdsSavedFilterKeys(query: Readonly<Record<string, unknown>>): boolean {
  return !isNoSavedFilters(savedFiltersOf(query));
}

/** Whether nothing is chosen under any key. */
export function isNoSavedFilters(saved: SavedFilters): boolean {
  return savedFilterKeys.every((key) => saved[key].length === 0);
}

/** The saved set as one text to compare: any order of the same choices is one set, and an empty set is `''`. */
export function savedFiltersText(saved: SavedFilters): string {
  return isNoSavedFilters(saved) ? '' : JSON.stringify(savedFilterKeys.map((key) => [...saved[key]].sort()));
}

/** `stored` with each key that differs between `before` and `after` taken from `after`. */
export function layOverSavedFilters(stored: SavedFilters, before: SavedFilters, after: SavedFilters): SavedFilters {
  const text = (values: readonly string[]) => JSON.stringify([...values].sort());
  return Object.fromEntries(
    savedFilterKeys.map((key) => [key, text(before[key]) === text(after[key]) ? stored[key] : after[key]]),
  ) as SavedFilters;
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
