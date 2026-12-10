import { computed, shallowRef, watch } from 'vue';
import { Temporal } from 'temporal-polyfill';
import { ResultExtensions } from '@wow-two-beta/fe/foundation/results';
import type { TrackedEventModel } from '@wow-two-beta/fe-events/contracts';
import { useEventsRequest, type EventsClient, type EventsResult } from '@wow-two-beta/fe-events/kit';

import { useAddressFilters } from '@/application/events/UseAddressFilters';
import { useUiLocale } from '@/application/shared/UseUiLocale';
import {
  calendarFacetCounts,
  filterCalendarEvents,
  readCalendarFilters,
  writeCalendarFilters,
} from '@/domain/events/CalendarFilters';
import { sharedFilterQueryKeys } from '@/domain/events/EventFilterQuery';
import {
  calendarReportTime,
  calendarWindow,
  type CalendarDateFilter,
  type CalendarView,
} from '@/domain/events/EventsCalendar';
import { OcharoEventsCatalog, ocharoClosedStages } from '@/domain/events/Events';

/** The events one read asks for at a time; Events serves at most 200. */
const calendarPageSize = 100;
/** The most events the calendar reads for one window. A month or a year of showcase events is far below it; a window with more shows the first 1000 by start. */
export const calendarEventCap = 1000;

/**
 * The calendar's state: the view and focused day (the viewer's `v-model:view` and `v-model:date`, a month view on today
 * by default) and the organization's events for the days that view shows. It reads through the client the feed reads
 * through (`listTracking` of the tracking feed, skipped and rejected left out, undated events not asked for), paging with
 * the cursor until the window is complete or `calendarEventCap` events are in, and reads again when the view or the
 * focused day leaves the days already read. The events read stay on screen while the next window loads.
 *
 * The filters (region, kind, stage, city, source and a search text; `CalendarFilters`) narrow the events read, in the
 * browser, to those that match; none chosen shows them all. The choice lives in the address under the keys the feed's
 * filters use, so one address means the same filters on both pages
 * (`?regions=national&kinds=runway&kinds=market&stages=shortlisted&cities=tashkent&sources=afisha&q=silk`), replaced in
 * place so the back button does not step through each click, and `facets` counts the loaded window for the filter card:
 * each facet's choices counted with every other facet's choices applied but not its own, the events matching, and the
 * events the window draws. The feed's counts come from the server for its upcoming range; these describe this window,
 * and the two are never mixed.
 */
export function useEventsCalendar(client: EventsClient, catalog: string = OcharoEventsCatalog) {
  const { uiLocale } = useUiLocale();
  const view = shallowRef<CalendarView>('month');
  const date = shallowRef(Temporal.Now.zonedDateTimeISO());
  /** True once the first read has answered, whether it succeeded or failed. */
  const loaded = shallowRef(false);

  const { filters, setFilters } = useAddressFilters({
    keys: [...sharedFilterQueryKeys, 'from', 'to'],
    read: readCalendarFilters,
    write: writeCalendarFilters,
  });
  const sort = computed(() => filters.value.sort ?? 'starts');
  watch(
    () => filters.value.range?.from,
    (from) => {
      if (from) date.value = Temporal.PlainDate.from(from).toZonedDateTime(date.value.timeZoneId);
    },
    { immediate: true },
  );

  const request = useEventsRequest(
    async (signal, filter: CalendarDateFilter, zone: string): EventsResult<readonly TrackedEventModel[]> => {
      const { type, start, end } = filter;
      if (start > end) return ResultExtensions.ok([]);
      const items: TrackedEventModel[] = [];
      let cursor: string | undefined;
      let reachedEarlierDates = false;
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
      do {
        const page = await client.listTracking(
          catalog,
          {
            ...range,
            excludeStages: ocharoClosedStages,
            limit: calendarPageSize,
            ...(cursor ? { cursor } : {}),
          },
          signal,
        );
        if (!page.ok) return page;
        if (type === 'starts') {
          items.push(...page.value.items);
        } else {
          // The service puts known report dates newest first, followed by events with no timestamp.
          for (const item of page.value.items) {
            const day = calendarReportTime(item.event, type, zone)?.toPlainDate().toString();
            if (!day || day < start) {
              reachedEarlierDates = true;
              break;
            }
            if (day <= end) items.push(item);
          }
        }
        cursor = page.value.nextCursor ?? undefined;
      } while (cursor && !reachedEarlierDates && !signal.aborted && items.length < calendarEventCap);
      return ResultExtensions.ok(items.slice(0, calendarEventCap));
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
  async function load(): Promise<void> {
    await request.run(dateFilter.value, date.value.timeZoneId);
    loaded.value = true;
  }
  watch(
    () => [dateFilter.value.type, dateFilter.value.start, dateFilter.value.end, date.value.timeZoneId].join('/'),
    () => void load(),
    { immediate: true },
  );

  const options = computed(() => ({ locale: uiLocale.value, zone: date.value.timeZoneId, sort: sort.value }));
  const loadedEvents = computed(() => request.value.value ?? []);

  /** The filter card's numbers for the loaded window, whatever is chosen. */
  const facets = computed(() => calendarFacetCounts(loadedEvents.value, options.value, filters.value));

  /** The blocks to draw: the events read that match the filters, in the browser's time zone and the interface language. */
  const events = computed(() => filterCalendarEvents(loadedEvents.value, options.value, filters.value));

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
    reload: load,
  };
}
