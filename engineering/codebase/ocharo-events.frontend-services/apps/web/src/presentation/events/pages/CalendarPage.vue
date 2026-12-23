<script lang="ts">
/** How tall the calendar stood when it was last left; its skeleton stands as tall, so the scroll position holds. */
let leftHeight = 0;
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, useTemplateRef, type ComponentPublicInstance } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Temporal } from 'temporal-polyfill';
import { EventCalendarViewer, type EventCalendarViewerEvent } from '@wod-sdk-beta/fe/presentation/display';
import { SkeletonState } from '@wod-sdk-beta/fe/presentation/feedback';
import { DateRangePicker, type DateRange } from '@wod-sdk-beta/fe/presentation/forms';
import {
  EventsFacetKind,
  EventsFacetPlacement,
  eventsFilterLabels,
  FailureNotice,
  type EventsFacet,
  type EventsFilterSelection,
} from '@wod-sdk-beta/fe-events/kit';

import { downloadEventsFile } from '@/application/events/DownloadEventsFile';
import { createEventsPageClient } from '@/application/events/hooks/UseEvents';
import { useEventsCalendar } from '@/application/events/hooks/UseEventsCalendar';
import { useSavedFilters } from '@/application/events/hooks/UseSavedFilters';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import {
  calendarSelection,
  readCalendarFilters,
  withCalendarSelection,
  writeCalendarFilters,
  type CalendarFacetKey,
} from '@/domain/events/models/CalendarFilters';
import { sharedLinkQueryKey } from '@/domain/events/parsers/EventFilterQuery';
import { eventsPath, eventsPlacePath } from '@/domain/common/EventsAddresses';
import { eventsOriginState } from '@/domain/events/models/Events';

import EventFilterCard from '../filters/EventFilterCard.vue';
import EventFilterDownload from '../filters/EventFilterDownload.vue';

/** The organization's events on the SDK calendar, under the filter card the Feed shares. */
defineOptions({ name: 'CalendarPage' });
const props = defineProps<{
  organizationId: string;
  /** Whether the session may read events; the saved filters are read and written only then. */
  canRead: boolean;
}>();
const { t, uiLocale } = useUiLocale();
const route = useRoute();
const router = useRouter();
const {
  view,
  date,
  events,
  matchingItems,
  filters,
  setFilters,
  facets,
  failure,
  loading,
  loaded,
  current,
  cutNotice,
  reload,
} = useEventsCalendar(createEventsPageClient(props.organizationId), () => followAddress());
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
  follow: followAddress,
} = useSavedFilters({
  organizationId: () => props.organizationId,
  canRead: () => props.canRead,
  write: () => writeCalendarFilters(filters.value),
  read: (query) => setFilters(readCalendarFilters(query)),
});

/** Each facet's label, choice and place in the filter card. */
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

const counted = computed(() => loaded.value && !failure.value && current.value);

/** The choices of each facet, with counts once the window is loaded. */
const facetDefinitions = computed<readonly EventsFacet[]>(() =>
  facets.value.facets
    .filter((facet) => facet.options.length > 0)
    .map((facet) => ({
      key: facet.key,
      ...facetLayout.value[facet.key],
      options: facet.options.map(({ value, label, count, sourceChannels }) => ({
        value,
        label,
        ...(counted.value ? { count } : {}),
        ...(sourceChannels ? { sourceChannels } : {}),
      })),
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
  downloadEventsFile(
    matchingItems.value.map(({ event }) => event),
    uiLocale.value,
  );
}

const viewer = useTemplateRef<ComponentPublicInstance>('viewer');
onBeforeUnmount(() => {
  leftHeight = (viewer.value?.$el as HTMLElement | undefined)?.offsetHeight ?? 0;
});

/** Opens the event with this page's query and the calendar as its origin, so its back link returns to this place. */
function openEvent(event: EventCalendarViewerEvent): void {
  void router.push({
    path: eventsPath(props.organizationId, { view: 'event', eventId: event.id }),
    query: route.query,
    state: eventsOriginState('calendar'),
  });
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
      :count-failed="Boolean(failure)"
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
        <EventFilterDownload :pending="loading" :unavailable="!current" @download="downloadCalendar" />
      </template>
    </EventFilterCard>
    <p v-if="cutNotice" role="status" class="text-sm text-muted-foreground" data-test="events-truncated">
      {{ t(cutNotice) }}
    </p>
    <FailureNotice v-if="failure" :failure="failure" :locale="uiLocale" retry @retry="reload" />
    <div
      v-if="!loaded && !failure"
      class="flex min-h-[36rem]"
      :style="leftHeight ? { minHeight: `${leftHeight}px` } : undefined"
      aria-busy="true"
      data-test="calendar-loading"
    >
      <span class="sr-only" role="status">{{ t('Loading…') }}</span>
      <SkeletonState class="h-auto w-full" />
    </div>
    <EventCalendarViewer
      v-else
      ref="viewer"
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

@media (pointer: coarse) {
  .ocharo-calendar > :deep(:first-child > [role='group'] > button) {
    min-inline-size: 2.75rem;
  }
}
</style>
