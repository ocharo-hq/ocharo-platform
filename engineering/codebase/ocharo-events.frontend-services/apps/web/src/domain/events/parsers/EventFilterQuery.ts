/** The address key of the search text. */
export const searchQueryKey = 'q';

/** The address key each facet is kept under, the kit's: the region is its `scope` facet, the other four are plurals. */
export const filterQueryKeys = {
  scope: 'regions',
  kind: 'kinds',
  stage: 'stages',
  city: 'cities',
  source: 'sources',
} as const;

/** The keys of the filter card that carry between pages. */
export const sharedFilterQueryKeys: readonly string[] = [
  searchQueryKey,
  filterQueryKeys.stage,
  filterQueryKeys.kind,
  filterQueryKeys.city,
  filterQueryKeys.source,
  filterQueryKeys.scope,
  'sort',
];

/** Every filter key the feed keeps in the address, including a picked custom date range. */
export const feedFilterQueryKeys: readonly string[] = [...sharedFilterQueryKeys, 'when', 'from', 'to'];

/** An explicit snapshot also wins over saved filters when it carries no facet choices. */
export const sharedLinkQueryKey = 'sharedFilters';

/** The strings a query value holds; anything but a string is dropped. */
function textsOf(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value]).filter((part): part is string => typeof part === 'string');
}

/** Reads the values a facet's key chooses, each trimmed and once; a comma is part of a value. */
export function readQueryValues(value: unknown): string[] {
  const listed = textsOf(value)
    .map((part) => part.trim())
    .filter((part) => part !== '');
  return [...new Set(listed)];
}

/** The query value for chosen values; undefined for none, which leaves the key out of the address. */
export function writeQueryValues(values: readonly string[]): string[] | undefined {
  return values.length ? [...values] : undefined;
}

/** Reads the search text of the address's `q` key as written (the first one when repeated); empty when absent. */
export function readQueryText(value: unknown): string {
  return textsOf(value)[0] ?? '';
}

/** The `q` value for a search text; undefined for none, or only blanks, which leaves the key out of the address. */
export function writeQueryText(text: string): string | undefined {
  return text.trim() === '' ? undefined : text;
}

/** The part of an address's query the filter card owns: the shared keys that hold a value. */
export function sharedFilterQuery(query: Readonly<Record<string, unknown>>): Record<string, string[]> {
  const carried: Record<string, string[]> = {};
  for (const key of sharedFilterQueryKeys) {
    const values = textsOf(query[key]).filter((part) => part !== '');
    if (values.length) carried[key] = values;
  }
  return carried;
}

/** A path with the query's shared filter keys after it, as one address a link can point at; the bare path for none. */
export function withSharedFilters(path: string, query: Readonly<Record<string, unknown>>): string {
  const params = new URLSearchParams();
  for (const [key, values] of Object.entries(sharedFilterQuery(query)))
    for (const value of values) params.append(key, value);
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}
