import { EventsConstants, type LocalizedText, type TrackedEventModel } from '@wod-sdk-beta/fe-events/contracts';
import {
  eventsText,
  isEventWhenValue,
  pickText,
  safeHttpUrl,
  type EventsFacetOption,
} from '@wod-sdk-beta/fe-events/kit';

import { eventSourceType, readSourceChannelKey, sourceChannelKey } from '@/domain/events/models/EventSourceLinks';
import {
  filterQueryKeys,
  readQueryText,
  readQueryValues,
  searchQueryKey,
  writeQueryText,
  writeQueryValues,
} from '@/domain/events/parsers/EventFilterQuery';
import { ocharoClosedStages, ocharoDefaultStage, ocharoWorkflow } from '@/domain/common/OcharoWorkflow';
import { ocharoKinds, ocharoRegions } from '@/domain/events/models/Events';
import {
  calendarScope,
  ocharoCalendarEntry,
  untrackedStage,
  type CalendarDateSort,
  type CalendarWindow,
  type EventsCalendarEntry,
  type EventsCalendarOptions,
} from '@/domain/events/models/EventsCalendar';

/** The facets, in the order the card shows them, named as the kit's card names them. */
export const calendarFacetKeys = ['scope', 'kind', 'stage', 'city', 'source'] as const;
export type CalendarFacetKey = (typeof calendarFacetKeys)[number];
const calendarRegionKeys = ocharoRegions().map((region) => region.key);

/** What is chosen: the values of each facet (none for no choice) and the search text. */
export interface CalendarFilters {
  /** The selected region keys. An empty list shows every region. */
  readonly scope: readonly string[];
  /** Keys of the catalog's kinds. */
  readonly kind: readonly string[];
  /** Keys of Ocharo's stages; an event not tracked yet stands in the default stage. */
  readonly stage: readonly string[];
  /** Cities as `facetValue` writes them: what the feed's city facet holds. */
  readonly city: readonly string[];
  /** Source names as `facetValue` writes them, one channel of a source (`@instagram:afisha`), or `curated`. */
  readonly source: readonly string[];
  /** Matched anywhere in an event's titles, city and organizer, whatever the case; blank keeps every event. */
  readonly search: string;
  readonly sort?: CalendarDateSort | undefined;
  readonly range?: CalendarWindow | undefined;
}

/** Nothing chosen: every event drawn. */
export const noCalendarFilters: CalendarFilters = { scope: [], kind: [], stage: [], city: [], source: [], search: '' };

/** A city or source name as a filter value: trimmed and lowercase, as Events stores it. */
export function facetValue(name: string): string {
  return name.trim().toLowerCase();
}

/** Normalizes the values of a facet for links and saved filters. */
function cleanValues(key: CalendarFacetKey, values: readonly string[]): string[] {
  const unique = [...new Set(values.map((value) => value.trim()).filter((value) => value !== ''))];
  if (key === 'scope') return unique.filter((value) => calendarRegionKeys.includes(value));
  if (key === 'stage') return unique.filter((value) => value !== ocharoDefaultStage);
  if (key === 'city' || key === 'source') return [...new Set(unique.map(facetValue).filter((value) => value !== ''))];
  return unique;
}

/** Reads the filters an address's query holds; a region that is not one of Ocharo's is ignored. */
export function readCalendarFilters(query: Readonly<Record<string, unknown>>): CalendarFilters {
  const read = (key: CalendarFacetKey) => cleanValues(key, readQueryValues(query[filterQueryKeys[key]]));
  const sort = readQueryText(query.sort);
  const from = readQueryText(query.from);
  const to = readQueryText(query.to);
  return {
    scope: read('scope'),
    kind: read('kind'),
    stage: read('stage'),
    city: read('city'),
    source: read('source'),
    search: readQueryText(query[searchQueryKey]),
    ...(sort === 'added' || sort === 'harvested' ? { sort } : {}),
    ...(from <= to && isEventWhenValue(from, 'day') && isEventWhenValue(to, 'day') ? { range: { from, to } } : {}),
  };
}

/** The query values for the filters, each key undefined when it has nothing. */
export function writeCalendarFilters(
  filters: CalendarFilters,
): Readonly<Record<string, string | readonly string[] | undefined>> {
  return {
    ...Object.fromEntries(
      calendarFacetKeys.map((key) => {
        const values = cleanValues(key, filters[key]);
        const value = key === 'scope' && values.length === 1 ? values[0] : writeQueryValues(values);
        return [filterQueryKeys[key], value] as const;
      }),
    ),
    [searchQueryKey]: writeQueryText(filters.search),
    sort: filters.sort,
    from: filters.range?.from,
    to: filters.range?.to,
  };
}

/** The filter card's selection: one list for each facet that has a choice. */
export function calendarSelection(filters: CalendarFilters): Record<string, readonly string[]> {
  return Object.fromEntries(
    calendarFacetKeys.filter((key) => filters[key].length > 0).map((key) => [key, filters[key]] as const),
  );
}

/** Replaces the facet choices and keeps the search. */
export function withCalendarSelection(
  filters: CalendarFilters,
  selection: Readonly<Record<string, unknown>>,
): CalendarFilters {
  const choose = (key: CalendarFacetKey) => {
    const value = selection[key];
    const listed = Array.isArray(value) ? value : [value];
    return cleanValues(
      key,
      listed.filter((part): part is string => typeof part === 'string'),
    );
  };
  return {
    ...filters,
    scope: choose('scope'),
    kind: choose('kind'),
    stage: choose('stage'),
    city: choose('city'),
    source: choose('source'),
  };
}

/** One drawn event with the values it stands in for each facet, read once so a filter or a count only compares. */
interface Row {
  readonly entry: EventsCalendarEntry;
  readonly values: Readonly<Record<CalendarFacetKey, readonly string[]>>;
  /** What the search looks in, lowercase. */
  readonly text: string;
}

/** The names the window's cities and sources go by (the first spelling met), by facet key and value. */
type Names = Readonly<Record<CalendarFacetKey, Map<string, string>>>;

/** A loaded window placed once, for every filter and count to read. */
export interface CalendarRows {
  /** The events the window draws, in the order read. */
  readonly rows: readonly Row[];
  readonly names: Names;
  /** The channel values each source reported through, by source value. */
  readonly channels: ReadonlyMap<string, ReadonlySet<string>>;
}

/** The value of the channel a source reported through, as the feed names it; none without a web address. */
function channelValue(url: string | null | undefined, source: string): string | null {
  const href = safeHttpUrl(url);
  return href ? sourceChannelKey(source, eventSourceType(new URL(href))) : null;
}

/** Places the events the window draws, with the names their city and source values were written from. */
export function calendarRows(loaded: readonly TrackedEventModel[], options: EventsCalendarOptions): CalendarRows {
  const names: Names = { scope: new Map(), kind: new Map(), stage: new Map(), city: new Map(), source: new Map() };
  const channels = new Map<string, Set<string>>();
  const named = (key: 'city' | 'source', name: string): string => {
    const value = facetValue(name);
    if (value !== '' && !names[key].has(value)) names[key].set(value, name.trim());
    return value;
  };
  const rows = loaded.flatMap((item): Row[] => {
    const entry = ocharoCalendarEntry(item, options);
    if (!entry) return [];
    const { facts, sources } = item.event;
    const city = named('city', facts.place?.city ?? '');
    const sourceValues = (sources ?? []).flatMap((source) => {
      const value = named('source', source.name ?? '');
      if (!value) return [];
      const channel = channelValue(source.url, value);
      if (!channel) return [value];
      channels.set(value, (channels.get(value) ?? new Set<string>()).add(channel));
      return [value, channel];
    });
    // An event no named source reported came from an import or a curator, as the feed's `curated` source says.
    if (sourceValues.length === 0) {
      names.source.set(EventsConstants.curatedSource, eventsText('sourceCurated', options.locale));
      sourceValues.push(EventsConstants.curatedSource);
    }
    const scope = calendarScope(item);
    return [
      {
        entry,
        values: {
          scope: scope === null ? [] : [scope],
          kind: facts.kind ? [facts.kind] : [],
          stage: [item.tracking?.stage ?? untrackedStage],
          city: city === '' ? [] : [city],
          source: [...new Set(sourceValues)],
        },
        text: [...Object.values(facts.title), facts.place?.city ?? '', facts.organizer?.name ?? '']
          .join('\n')
          .toLowerCase(),
      },
    ];
  });
  return { rows, names, channels };
}

/** Whether the row stands in one of the facet's chosen values; no choice keeps every row. */
const keepsFacet = (row: Row, key: CalendarFacetKey, chosen: readonly string[]): boolean =>
  chosen.length === 0 ||
  (key === 'scope' && calendarRegionKeys.every((region) => chosen.includes(region))) ||
  row.values[key].some((value) => chosen.includes(value));

/** Whether the row has the search text; a blank search keeps every row. */
function keepsSearch(row: Row, search: string): boolean {
  const wanted = search.trim().toLowerCase();
  return wanted === '' || row.text.includes(wanted);
}

/** Whether the row passes the search and every facet's choices, but not those of `skipped`, the facet being counted. */
function keeps(row: Row, filters: CalendarFilters, skipped?: CalendarFacetKey): boolean {
  return (
    keepsSearch(row, filters.search) &&
    calendarFacetKeys.every((key) => key === skipped || keepsFacet(row, key, filters[key]))
  );
}

/** The blocks of the events that match the search and every facet with a choice, in the order read. */
export function filterCalendarEvents(window: CalendarRows, filters: CalendarFilters): EventsCalendarEntry[] {
  return window.rows.filter((row) => keeps(row, filters)).map((row) => row.entry);
}

/** One choice of a facet: its value, its label in the reader's language, and what choosing it would match. */
export interface CalendarFacetOption {
  readonly value: string;
  readonly label: string;
  readonly count: number;
  /** A source's channels in the window, each with the events choosing it would match. */
  readonly sourceChannels?: EventsFacetOption['sourceChannels'];
}

/** One facet and its choices, in the order the card lists them. */
export interface CalendarFacetCounts {
  readonly key: CalendarFacetKey;
  readonly options: readonly CalendarFacetOption[];
}

/** Represents the filter card's numbers for the window. */
export interface CalendarCounts {
  /** The events passing every facet and the search. */
  readonly match: number;
  /** The events the window draws, with nothing applied. */
  readonly total: number;
  readonly facets: readonly CalendarFacetCounts[];
}

/** The choices a facet has whatever is loaded: Ocharo's regions, the catalog's kinds, the stages still open. */
function catalogOptions(key: CalendarFacetKey, options: EventsCalendarOptions): { value: string; label: string }[] {
  const labelled = (item: { key: string; label?: LocalizedText | undefined }) => ({
    value: item.key,
    label: pickText(item.label, options.locale) || item.key,
  });
  if (key === 'scope') return ocharoRegions().map(labelled);
  if (key === 'kind') return ocharoKinds().map(labelled);
  if (key === 'stage')
    return ocharoWorkflow()
      .stages.filter((stage) => !(ocharoClosedStages as readonly string[]).includes(stage.key))
      .map(labelled);
  return [];
}

/** The choices of one facet: the catalog's, then the window's by count, then a chosen value it no longer holds. */
function facetOptions(
  key: CalendarFacetKey,
  rows: readonly Row[],
  names: Names,
  chosen: readonly string[],
  options: EventsCalendarOptions,
): { value: string; label: string }[] {
  const listed = catalogOptions(key, options);
  const known = new Set(listed.map((option) => option.value));
  const totals = new Map<string, number>();
  for (const row of rows) for (const value of row.values[key]) totals.set(value, (totals.get(value) ?? 0) + 1);
  const labelled = (value: string) => ({ value, label: names[key].get(value) ?? value });
  // A source's channel is offered under its source, never as a source of its own.
  const found = [...totals.keys()]
    .filter((value) => !known.has(value) && !(key === 'source' && readSourceChannelKey(value)))
    .map(labelled)
    .sort(
      (a, b) =>
        (totals.get(b.value) ?? 0) - (totals.get(a.value) ?? 0) || a.label.localeCompare(b.label, options.locale),
    );
  const missing = chosen.filter((value) => !known.has(value) && !totals.has(value)).map(labelled);
  return [...listed, ...found, ...missing];
}

/** Counts the window for the filter card: each facet under every other facet's choices, never its own. */
export function calendarFacetCounts(
  window: CalendarRows,
  options: EventsCalendarOptions,
  filters: CalendarFilters,
): CalendarCounts {
  const { rows, names, channels } = window;
  const channelsOf = (source: string, counts: ReadonlyMap<string, number>) =>
    [...(channels.get(source) ?? [])].sort().map((value) => ({
      value,
      platform: readSourceChannelKey(value)!.platform,
      count: counts.get(value) ?? 0,
    }));
  const facets = calendarFacetKeys.map((key): CalendarFacetCounts => {
    const counts = new Map<string, number>();
    for (const row of rows)
      if (keeps(row, filters, key))
        for (const value of row.values[key]) counts.set(value, (counts.get(value) ?? 0) + 1);
    return {
      key,
      options: facetOptions(key, rows, names, filters[key], options).map((option) => ({
        ...option,
        count: counts.get(option.value) ?? 0,
        ...(key === 'source' && channels.has(option.value) ? { sourceChannels: channelsOf(option.value, counts) } : {}),
      })),
    };
  });
  return { match: rows.filter((row) => keeps(row, filters)).length, total: rows.length, facets };
}
