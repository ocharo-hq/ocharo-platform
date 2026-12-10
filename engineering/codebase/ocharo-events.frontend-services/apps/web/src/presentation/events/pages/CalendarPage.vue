<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { Temporal } from 'temporal-polyfill';
import { EventCalendarViewer, type EventCalendarViewerEvent } from '@wow-two-beta/fe/presentation/display';
import { SkeletonState } from '@wow-two-beta/fe/presentation/feedback';
import { DateRangePicker, type DateRange } from '@wow-two-beta/fe/presentation/forms';
import {
  createEventsCalendar,
  downloadEventCalendar,
  EventsFacetKind,
  EventsFacetPlacement,
  eventsFilterLabels,
  FailureNotice,
  type EventsFacet,
  type EventsFilterSelection,
} from '@wow-two-beta/fe-events/kit';

import { notifyError } from '@/application/common/UseFeedback';
import { createEventsPageClient } from '@/application/events/UseEvents';
import { useEventsCalendar } from '@/application/events/UseEventsCalendar';
import { useSavedFilters } from '@/application/events/UseSavedFilters';
import { useUiLocale } from '@/application/shared/UseUiLocale';
import {
  calendarSelection,
  readCalendarFilters,
  withCalendarSelection,
  writeCalendarFilters,
  type CalendarFacetKey,
} from '@/domain/events/CalendarFilters';
import { sharedLinkQueryKey } from '@/domain/events/EventFilterQuery';
import { eventsPath, eventsPlacePath } from '@/domain/events/Events';

import EventFilterCard from '../EventFilterCard.vue';
import EventFilterDownload from '../filters/EventFilterDownload.vue';

/**
 * The organization's events on a calendar (the fe sdk's `EventCalendarViewer`): each event with a known day as a block
 * on it, coloured by where Ocharo stands with it, over the same tracking feed the feed page reads. An event known only
 * to its month or year has no day and is not drawn. Opening a block goes to the event's page in the feed. The viewer
 * offers every view it has: the fe sdk pinned now has month, week, day and agenda, and its re-pin adds the year.
 *
 * The filter card the feed shares (`EventFilterCard`) sits directly under the top bar, above the viewer, and narrows the
 * events drawn: Region and Kind as pills, Stage,
 * City, Source and Date range behind "Filters", and a search of the titles, cities and organizers, each choice with how many events
 * it would match and the match pill reading `n of m` for the loaded window. The counts describe the window the calendar
 * has read, not the feed's upcoming range: they are counted here, never taken from the server. None chosen shows every
 * event, those with no country included. The choices stay in the address under the feed's keys
 * (`?regions=national&kinds=runway&q=silk`), so the filters carry between pages. The date group places the cards by
 * occurrence, publication or harvest. The viewer keeps its own toolbar for changing the period and view. The card
 * counts only once a read has answered and not failed; before then a count of 0 would mislead. The five facet keys are
 * also kept on the server (`useSavedFilters`, the one saved set the feed shares): a page opened with none of them in its
 * address takes the saved set, and a change saves after a pause; "Clear all" in the card writes the defaults; a page
 * opened on a link's filters asks once, in a notice at the top of the card, whether to save them.
 */
defineOptions({ name: 'CalendarPage' });
const props = defineProps<{
  organizationId: string;
  /** Whether the session is signed in with `events:read`; the saved filters are read and written only then. */
  canRead: boolean;
}>();
const { t, uiLocale } = useUiLocale();
const router = useRouter();
const { view, date, events, matchingItems, filters, setFilters, facets, failure, loading, loaded, reload } =
  useEventsCalendar(createEventsPageClient(props.organizationId));
const dateSort = computed({
  get: () => filters.value.sort ?? 'starts',
  set: (sort) => setFilters({ ...filters.value, sort: sort === 'starts' ? undefined : sort }),
});
const dates = computed<DateRange | null>({
  get: () =>
    filters.value.range
      ? {
          start: Temporal.PlainDate.from(filters.value.range.from),
          end: Temporal.PlainDate.from(filters.value.range.to),
        }
      : null,
  set: (range) =>
    setFilters({
      ...filters.value,
      range: range ? { from: range.start.toString(), to: range.end.toString() } : undefined,
    }),
});
const {
  clear: clearSaved,
  offer: savedOffer,
  acceptOffer,
  declineOffer,
} = useSavedFilters({
  organizationId: () => props.organizationId,
  canRead: () => props.canRead,
  write: () => writeCalendarFilters(filters.value),
  read: (query) => setFilters(readCalendarFilters(query)),
});

/**
 * The layout of the calendar's region, kind, and additional filters.
 */
const facetLayout = computed<
  Readonly<Record<CalendarFacetKey, { label: string; kind: 'single' | 'multi'; placement: EventsFacetPlacement }>>
>(() => ({
  scope: { label: t('Region'), kind: EventsFacetKind.Multi, placement: EventsFacetPlacement.Inline },
  kind: { label: t('Kind'), kind: EventsFacetKind.Multi, placement: EventsFacetPlacement.Inline },
  stage: { label: t('Stage'), kind: EventsFacetKind.Multi, placement: EventsFacetPlacement.Popover },
  city: { label: t('City'), kind: EventsFacetKind.Multi, placement: EventsFacetPlacement.Popover },
  source: { label: t('Source'), kind: EventsFacetKind.Multi, placement: EventsFacetPlacement.Popover },
}));
const labels = computed(() => eventsFilterLabels(uiLocale.value));

const counted = computed(() => loaded.value && !failure.value);

/**
 * The choices for each facet, with counts once the window is loaded.
 */
const facetDefinitions = computed<readonly EventsFacet[]>(() =>
  facets.value.facets
    .filter((facet) => facet.options.length > 0)
    .map((facet) => ({
      key: facet.key,
      ...facetLayout.value[facet.key],
      options: facet.options.map(({ value, label, count }) => ({ value, label, ...(counted.value ? { count } : {}) })),
    })),
);
const selection = computed(() => calendarSelection(filters.value));

function chooseFacets(next: EventsFilterSelection): void {
  setFilters(withCalendarSelection(filters.value, next));
}
function searchFor(search: string): void {
  setFilters({ ...filters.value, search });
}
function clearFilters(): void {
  dates.value = null;
  clearSaved();
}

function sharedFiltersHref(): string {
  return router.resolve({
    path: eventsPlacePath(props.organizationId, 'calendar'),
    query: { ...writeCalendarFilters(filters.value), [sharedLinkQueryKey]: '1' },
  }).href;
}

function downloadCalendar(): void {
  const calendar = createEventsCalendar(
    matchingItems.value.map(({ event }) => event),
    uiLocale.value,
    {
      fileName: 'ocharo-fashion-events.ics',
    },
  );
  if (!calendar) notifyError('No events with exact dates to download.', 'calendar-download');
  else if (!downloadEventCalendar(calendar)) notifyError('Could not download the calendar.', 'calendar-download');
}

function openEvent(event: EventCalendarViewerEvent): void {
  void router.push(eventsPath(props.organizationId, { view: 'event', eventId: event.id }));
}
</script>

<template>
  <section class="flex flex-col gap-3 sm:gap-4">
    <h1 class="sr-only">{{ t('Calendar') }}</h1>
    <EventFilterCard
      v-model:date-sort="dateSort"
      :facet-definitions="facetDefinitions"
      :labels="labels"
      :get-share-href="sharedFiltersHref"
      :model-value="selection"
      :search="filters.search"
      :has-date-range="Boolean(dates)"
      :match-count="counted ? facets.match : undefined"
      :total-count="counted ? facets.total : undefined"
      :offer="savedOffer"
      @update:model-value="chooseFacets"
      @update:search="searchFor"
      @clear="clearFilters"
      @accept-offer="acceptOffer"
      @decline-offer="declineOffer"
    >
      <template #date-range>
        <DateRangePicker
          v-model="dates"
          size="md"
          :placeholder="t('Custom date range')"
          v-bind="{ 'aria-label': t('Custom date range') }"
          data-test="custom-range"
        />
      </template>
      <template #download>
        <EventFilterDownload :pending="loading" @download="downloadCalendar" />
      </template>
    </EventFilterCard>
    <FailureNotice v-if="failure" :failure="failure" :locale="uiLocale" retry @retry="reload" />
    <div v-if="!loaded && !failure" aria-busy="true" data-test="calendar-loading">
      <span class="sr-only" role="status">{{ t('Loading…') }}</span>
      <SkeletonState class="h-[36rem] w-full" />
    </div>
    <EventCalendarViewer
      v-else
      v-model:view="view"
      v-model:date="date"
      class="ocharo-calendar"
      :events="events"
      v-bind="{ 'aria-busy': loading || undefined }"
      data-test="calendar"
      @event-click="openEvent"
    />
  </section>
</template>

<style scoped>
.ocharo-calendar {
  --calendar-control-height: calc(var(--spacing) * 10);
}

.ocharo-calendar > :deep(:first-child > button),
.ocharo-calendar > :deep(:first-child > [data-calendar-period] > button) {
  min-block-size: var(--calendar-control-height);
}

.ocharo-calendar > :deep(:first-child > [data-calendar-period] > button) {
  min-inline-size: var(--calendar-control-height);
}

/* The switcher's padding adds one spacing unit to the segments' height. */
.ocharo-calendar > :deep(:first-child > [role='group'] > button) {
  min-block-size: calc(var(--calendar-control-height) - var(--spacing));
}
</style>
