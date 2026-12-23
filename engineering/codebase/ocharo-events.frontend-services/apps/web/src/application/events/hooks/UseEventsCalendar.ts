import { computed, shallowRef, watch } from 'vue';
import { Temporal } from 'temporal-polyfill';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { useEventsRequest, type EventsClient, type EventsResult } from '@wod-sdk-beta/fe-events/kit';

import { useFocusRefetch } from '@/application/common/hooks/UseFocusRefetch';
import { readTrackedEvents, type TrackedEventsRead } from '@/application/events/ReadTrackedEvents';
import { bindAddressFilters } from '@/application/events/hooks/UseAddressFilters';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import {
  calendarFacetCounts,
  calendarRows,
  filterCalendarEvents,
  noCalendarFilters,
  readCalendarFilters,
  writeCalendarFilters,
  type CalendarFilters,
} from '@/domain/events/models/CalendarFilters';
import { sharedFilterQueryKeys } from '@/domain/events/parsers/EventFilterQuery';
import {
  calendarPlaceKeys,
  calendarReportTime,
  calendarWindow,
  readCalendarPlace,
  writeCalendarPlace,
  type CalendarDateFilter,
  type CalendarDateSort,
  type CalendarView,
} from '@/domain/events/models/EventsCalendar';
import { OcharoEventsCatalog, ocharoClosedStages } from '@/domain/common/OcharoWorkflow';

/** What the Calendar says when a cap cut its read short, by the date the read goes by. */
export const calendarCutNotices: Readonly<Record<CalendarDateSort, string>> = {
  starts: 'This period holds more events than the calendar loads. Choose a shorter date range to see the rest.',
  added:
    'Some events of this period are missing: the calendar reads the newest first and stops before it reaches them all.',
  harvested:
    'Some events of this period are missing: the calendar reads the newest first and stops before it reaches them all.',
};

/** Represents what one read answered, under the window it read. */
interface WindowRead extends TrackedEventsRead {
  readonly windowKey: string;
}

/** Manages the Calendar's place, filters and events; `followed` runs after an address brought other filters. */
export function useEventsCalendar(client: EventsClient, followed?: () => void) {
  const { uiLocale } = useUiLocale();
  const zone = Temporal.Now.timeZoneId();
  const dayStart = (day: string) => Temporal.PlainDate.from(day).toZonedDateTime(zone);
  const view = shallowRef<CalendarView>('month');
  const date = shallowRef(Temporal.Now.zonedDateTimeISO());
  const filters = shallowRef<CalendarFilters>(noCalendarFilters);
  /** True once the first read has answered, whether it succeeded or failed. */
  const loaded = shallowRef(false);

  bindAddressFilters({
    keys: [...sharedFilterQueryKeys, 'from', 'to', ...calendarPlaceKeys],
    write: () => ({
      ...writeCalendarFilters(filters.value),
      ...writeCalendarPlace(view.value, date.value.toPlainDate(), Temporal.Now.plainDateISO(zone)),
    }),
    read: (query) => {
      filters.value = readCalendarFilters(query);
      const place = readCalendarPlace(query);
      const day = place.day ?? filters.value.range?.from;
      view.value = place.view;
      date.value = day ? dayStart(day) : Temporal.Now.zonedDateTimeISO();
    },
    followed: () => followed?.(),
  });

  /** Chooses the filters; a newly picked range moves the calendar to its first day. */
  function setFilters(next: CalendarFilters): void {
    const from = next.range?.from;
    if (from && from !== filters.value.range?.from) date.value = dayStart(from);
    filters.value = next;
  }
  const sort = computed(() => filters.value.sort ?? 'starts');

  const request = useEventsRequest(
    async (signal, filter: CalendarDateFilter, windowKey: string): EventsResult<WindowRead> => {
      const { type, start, end } = filter;
      if (start > end) return ResultExtensions.ok({ windowKey, items: [], truncated: false });
      const range =
        type === 'starts'
          ? { from: start, to: end, includeUndated: false }
          : {
              sort: type,
              includeUndated: true,
              ...(type === 'added'
                ? { publishedSince: Temporal.PlainDate.from(start).toZonedDateTime(zone).toInstant().toString() }
                : {}),
            };
      const read = await readTrackedEvents(
        client,
        OcharoEventsCatalog,
        { ...range, excludeStages: ocharoClosedStages },
        signal,
        // The service puts known report dates newest first, followed by events with no timestamp.
        type === 'starts'
          ? undefined
          : (item) => {
              const day = calendarReportTime(item.event, type, zone)?.toPlainDate().toString();
              return !day || day < start ? null : day <= end;
            },
      );
      return read.ok ? ResultExtensions.ok({ windowKey, ...read.value }) : read;
    },
  );

  const dateFilter = computed<CalendarDateFilter>(() => {
    const visible = calendarWindow(view.value, date.value.toPlainDate());
    const range = filters.value.range;
    return {
      type: sort.value,
      start: range && visible.from < range.from ? range.from : visible.from,
      end: range && visible.to > range.to ? range.to : visible.to,
    };
  });
  const windowKey = computed(() => [dateFilter.value.type, dateFilter.value.start, dateFilter.value.end].join('/'));
  let runs = 0;
  async function load(): Promise<void> {
    const run = ++runs;
    await request.run(dateFilter.value, windowKey.value);
    // A read a newer one overtook has answered nothing yet.
    if (run === runs) loaded.value = true;
  }
  watch(windowKey, () => void load(), { immediate: true });
  useFocusRefetch(() => void load());

  /** Whether the events held are those of the window shown; false while another window loads. */
  const current = computed(() => request.value.value?.windowKey === windowKey.value);
  const options = computed(() => ({ locale: uiLocale.value, zone, sort: sort.value }));
  const loadedEvents = computed(() => request.value.value?.items ?? []);
  /** The loaded window placed once; a filter choice only reads it. */
  const rows = computed(() => calendarRows(loadedEvents.value, options.value));

  /** The filter card's numbers for the loaded window. */
  const facets = computed(() => calendarFacetCounts(rows.value, options.value, filters.value));

  /** The blocks to draw: the events read that match the filters. */
  const events = computed(() => filterCalendarEvents(rows.value, filters.value));

  return {
    view,
    date,
    events,
    matchingItems: computed(() => {
      const ids = new Set(events.value.map((event) => event.id));
      return loadedEvents.value.filter((item) => ids.has(item.event.id));
    }),
    filters,
    setFilters,
    facets,
    failure: request.failure,
    loading: request.pending,
    loaded,
    current,
    /** What to say about the events a cap left out of the window shown; `null` for none. */
    cutNotice: computed(() =>
      current.value && request.value.value?.truncated ? calendarCutNotices[sort.value] : null,
    ),
    reload: load,
  };
}
