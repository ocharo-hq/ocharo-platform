<script setup lang="ts">
import { computed, shallowRef, useTemplateRef, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Check } from 'lucide-vue-next';
import { Temporal } from 'temporal-polyfill';
import { Button } from '@wow-two-beta/fe/presentation/actions';
import { DateRangePicker, type DateRange } from '@wow-two-beta/fe/presentation/forms';
import { CoarseHitArea } from '@wow-two-beta/fe/foundation/styles';
import type { EventModel, TrackingModel } from '@wow-two-beta/fe-events/contracts';
import {
  EventDetail,
  EventsFacetKind,
  EventsFeed,
  eventsFilterLabels,
  eventTitle,
  isEventWhenValue,
  useEventsFilters,
  type EventCardSlotBase,
} from '@wow-two-beta/fe-events/kit';

import { useUiLocale } from '@/application/shared/UseUiLocale';
import { bindAddressFilters } from '@/application/events/UseAddressFilters';
import { useEventPageTitle } from '@/application/events/UseEventPageTitle';
import type { EventsAccess, EventsWorkspace } from '@/application/events/UseEventsAccess';
import { createEventsPageClient, useEventToday, useEventsNavigation } from '@/application/events/UseEvents';
import { useSavedFilters } from '@/application/events/UseSavedFilters';
import {
  eventsPath,
  ocharoCalendarOptions,
  ocharoDefaultStage,
  ocharoKinds,
  ocharoProposal,
  ocharoRegions,
  ocharoWorkflow,
  OcharoEventsCatalog,
  type EventsLocation,
} from '@/domain/events/Events';
import { storedImageSrc } from '@/domain/events/EventImages';
import { eventFavorite } from '@/domain/events/EventFavorite';
import { withChoice } from '@/domain/events/EventFilterChoices';
import { eventTelegramDrafts } from '@/domain/events/EventForward';
import {
  feedFilterQueryKeys,
  readQueryText,
  readQueryValues,
  sharedLinkQueryKey,
} from '@/domain/events/EventFilterQuery';

import EventBulkActions from '../EventBulkActions.vue';
import EventCardActions from '../EventCardActions.vue';
import EventCardDetail from '../EventCardDetail.vue';
import EventCardMeta from '../EventCardMeta.vue';
import EventCardPills from '../EventCardPills.vue';
import { eventDateTileBackground } from '../EventCardGradient';
import EventFilterCard from '../EventFilterCard.vue';
import EventShareIcon from '../EventShareIcon.vue';
import EventFacetPicker from '../filters/EventFacetPicker.vue';
import EventFilterDownload from '../filters/EventFilterDownload.vue';

/**
 * Records events where Ocharo could show its products; it never applies, registers or pays. The page renders WoW2 Events'
 * own screens from `fe-events`' kit (OE07) over this app's mirror of Events' routes: the organization's tracking feed
 * (`EventsFeed` v2: a grid of the kit's `EventMediaCard`s that loads more on scroll, each with Ocharo's own top-end
 * actions in `EventCardActions`: forwarding through Telegram and the Favorites star. Card selection sits beside the
 * pills and opens a bulk action panel under the filter bar.
 * The `#card-detail` slot holds the deadline and source links. All tracking stages share the gallery. The event
 * detail shows its facts and sources. Tracking controls on that view are deferred.
 *
 * The filters are the kit's shared state (`useEventsFilters`, with server counts) in the filter card the calendar shares
 * (`EventFilterCard`). Stage, City, Source, and Date range sit in the expansion. The date sort and calendar download
 * live in the primary strip.
 * The address carries the state
 * (`filters.toRouteQuery()` replaced in place, read back on load and on back and forward: `bindAddressFilters`), under the
 * keys the calendar reads too. The Date filter includes a Past option for browsing past events in the same gallery.
 *
 * The five facet keys of the filters are also kept on the server (`useSavedFilters`, the one saved set the calendar
 * shares): a page with no explicit filter link takes the saved set through the filter state, and a change
 * saves after a pause; "Clear all" in the card writes the defaults; a page opened on a link's filters asks once, in a notice
 * at the top of the card, whether to save them.
 */
defineOptions({ name: 'EventsPage' });
const props = withDefaults(
  defineProps<{
    access: EventsAccess;
    workspace: EventsWorkspace;
    initialLocation?: EventsLocation | undefined;
    /** Whether the feed offers "Propose an event" to a person who may track. Off for now: disabled for now (developer, 2026-11-22: "we'll work on it later"); the proposal code stays, so turning this on brings the button back. */
    offerProposal?: boolean;
  }>(),
  { initialLocation: undefined, offerProposal: false },
);
const { t, uiLocale } = useUiLocale();
const router = useRouter();
const { setName: setPageName } = useEventPageTitle();
const organizationId = () => props.workspace.organization.value?.id.toLowerCase() ?? '';
const client = createEventsPageClient(organizationId());
/** Gives the kit the backend route of an image's stored copy; it falls back to the image's source link when that fails. */
const imageSrc = storedImageSrc(organizationId());
const feed: EventsLocation = { view: 'feed', eventId: null };
const navigation = useEventsNavigation(props.access, organizationId, props.initialLocation ?? feed);
const current = navigation.current;
const showsFeed = computed(() => current.value.view !== 'event' || !current.value.eventId);
const today = useEventToday();
const canTrack = computed(() => props.workspace.canEdit.value);
const canPropose = computed(() => props.offerProposal && canTrack.value);
const workflow = ocharoWorkflow();
const kinds = ocharoKinds();
const regions = ocharoRegions();
const proposal = ocharoProposal();
/**
 * The filter state, read from the address on load and kept in it after: the card edits it and the feed lists from it.
 */
const filters = useEventsFilters({
  client,
  catalog: OcharoEventsCatalog,
  locale: uiLocale,
  today,
  kinds,
  tracking: true,
  workflow,
  regions,
  multipleRegions: true,
});
const { search, selection, sort, preset, customRange, facetDefinitions, matchCount, totalCount } = filters;

function writeFilters() {
  const query = filters.toRouteQuery();
  if (preset.value === 'custom' && customRange.value) {
    query.from = customRange.value.from;
    query.to = customRange.value.to;
  }
  return query;
}

function readFilters(query: Parameters<typeof filters.fromRouteQuery>[0]): void {
  filters.fromRouteQuery({
    ...query,
    stages: readQueryValues(query.stages).filter((stage) => stage !== ocharoDefaultStage),
  });
  if (sort.value === 'deadline') sort.value = 'starts';
  const from = readQueryText(query.from).trim();
  const to = readQueryText(query.to).trim();
  customRange.value =
    preset.value === 'custom' && from <= to && isEventWhenValue(from, 'day') && isEventWhenValue(to, 'day')
      ? { from, to }
      : null;
}
bindAddressFilters({
  keys: feedFilterQueryKeys,
  write: writeFilters,
  read: readFilters,
});
const {
  clear: clearSaved,
  offer: savedOffer,
  acceptOffer,
  declineOffer,
} = useSavedFilters({
  organizationId,
  canRead: () => props.workspace.canRead.value,
  write: writeFilters,
  read: readFilters,
});
const labels = computed(() => eventsFilterLabels(uiLocale.value));
const dateFacet = computed(() => facetDefinitions.value.find((facet) => facet.key === 'when'));
const dateSort = computed({
  get: () => (sort.value === 'deadline' ? 'starts' : sort.value),
  set: (value) => (sort.value = value),
});
/** The mount for the feed's proposal and calendar controls. */
const actionsId = 'feed-actions';
const dates = computed<DateRange | null>({
  get: () =>
    customRange.value
      ? { start: Temporal.PlainDate.from(customRange.value.from), end: Temporal.PlainDate.from(customRange.value.to) }
      : null,
  set: (range) => {
    customRange.value = range ? { from: range.start.toString(), to: range.end.toString() } : null;
  },
});

function chooseDatePreset(value: string | readonly string[] | null): void {
  selection.value = withChoice(selection.value, 'when', typeof value === 'string' ? value : null);
}

function sharedFiltersHref(): string {
  return router.resolve({
    path: eventsPath(organizationId(), feed),
    query: { ...writeFilters(), [sharedLinkQueryKey]: '1' },
  }).href;
}

const eventHref = (id: string) => eventsPath(organizationId(), { view: 'event', eventId: id });
const absoluteEventHref = (id: string) => new URL(eventHref(id), window.location.origin).href;
const feedView = useTemplateRef<InstanceType<typeof EventsFeed>>('feedView');
const selected = shallowRef(new Map<string, EventCardSlotBase>());
const savingSelection = shallowRef(false);
const selectionPending = computed(() => savingSelection.value || (feedView.value?.savingStages ?? false));
const selectionDrafts = computed(() =>
  eventTelegramDrafts(
    Array.from(selected.value.values(), ({ event }) => event),
    absoluteEventHref,
    uiLocale.value,
  ),
);
const hideChanges = computed(() =>
  [...selected.value.values()]
    .filter(({ tracking }) => tracking?.stage !== 'skipped' && tracking?.stage !== 'rejected')
    .map(({ event }) => ({ eventId: event.id, stage: 'skipped' })),
);
const favoriteChanges = computed(() =>
  [...selected.value.values()].flatMap(({ event, tracking }) => {
    const favorite = eventFavorite(tracking, workflow.defaultStage);
    return favorite.next && !favorite.saved ? [{ eventId: event.id, stage: favorite.next }] : [];
  }),
);

function forwardHref(event: EventModel): string | undefined {
  return eventTelegramDrafts([event], absoluteEventHref, uiLocale.value)[0];
}

function clearSelection(): void {
  selected.value = new Map();
}
watch(filters.queryKey, clearSelection);
watch(canTrack, clearSelection);

function toggleSelection(item: EventCardSlotBase): void {
  if (selectionPending.value) return;
  const next = new Map(selected.value);
  if (!next.delete(item.event.id)) next.set(item.event.id, { event: item.event, tracking: item.tracking });
  selected.value = next;
}

function updateSelectedTracking(tracking: TrackingModel): void {
  const item = selected.value.get(tracking.eventId);
  if (item) selected.value = new Map(selected.value).set(tracking.eventId, { event: item.event, tracking });
}

async function applySelection(changes: readonly { eventId: string; stage: string }[]): Promise<void> {
  if (!canTrack.value || selectionPending.value || !feedView.value || !changes.length) return;
  savingSelection.value = true;
  try {
    const saved = new Set(await feedView.value.setTrackingStages(changes));
    const failed = new Set(changes.filter(({ eventId }) => !saved.has(eventId)).map(({ eventId }) => eventId));
    selected.value = new Map([...selected.value].filter(([id]) => failed.has(id)));
  } finally {
    savingSelection.value = false;
  }
}

function open(location: EventsLocation): void {
  void navigation.open(location);
}
function openEvent(id: string): void {
  open({ view: 'event', eventId: id });
}
</script>

<template>
  <section>
    <!-- The top bar names the page (developer, 2026-11-21): the heading stays for screen readers only. -->
    <header v-if="showsFeed">
      <h1 class="sr-only">{{ t('Feed') }}</h1>
    </header>
    <!-- The feed stays mounted behind an open event, so its filters survive the round trip. -->
    <div v-show="showsFeed" class="flex flex-col gap-4" data-test="events-feed">
      <EventFilterCard
        v-model="selection"
        v-model:search="search"
        v-model:date-sort="dateSort"
        :facet-definitions="facetDefinitions"
        :labels="labels"
        :match-count="matchCount"
        :total-count="totalCount"
        :get-share-href="sharedFiltersHref"
        :offer="savedOffer"
        @clear="clearSaved"
        @accept-offer="acceptOffer"
        @decline-offer="declineOffer"
      >
        <template #date-range>
          <EventFacetPicker
            v-if="dateFacet?.kind === EventsFacetKind.Single"
            :facet="dateFacet"
            :labels="labels"
            :model-value="preset"
            class="[&>button]:w-full phone:[&>button]:h-11"
            @update:model-value="chooseDatePreset"
          />
          <DateRangePicker
            v-if="preset === 'custom'"
            v-model="dates"
            size="md"
            :placeholder="t('Custom date range')"
            v-bind="{ 'aria-label': t('Custom date range') }"
            class="max-w-full"
            data-test="custom-range"
          />
        </template>
        <template #download>
          <div :id="actionsId" data-test="feed-actions" />
        </template>
      </EventFilterCard>
      <EventBulkActions
        v-if="selected.size"
        :count="selected.size"
        :drafts="selectionDrafts"
        :pending="selectionPending"
        :can-track="canTrack"
        :can-hide="hideChanges.length > 0"
        :can-favorite="favoriteChanges.length > 0"
        @clear="clearSelection"
        @hide="applySelection(hideChanges)"
        @favorite="applySelection(favoriteChanges)"
      />
      <EventsFeed
        ref="feedView"
        class="ocharo-event-gallery [--event-card-action-target:2.75rem] desktop:[--event-card-action-target:var(--event-card-pill-height)]"
        :client="client"
        :catalog="OcharoEventsCatalog"
        :locale="uiLocale"
        :today="today"
        omit-current-year-in-range
        group-by-added-month
        :kinds="kinds"
        :workflow="workflow"
        :regions="regions"
        :filters="filters"
        :show-query-controls="false"
        :show-default-stage-badge="false"
        show-ongoing-badge
        :actions-to="`#${actionsId}`"
        :can-track="canTrack"
        :can-propose="canPropose"
        :proposal="proposal"
        :event-href="eventHref"
        :image-src="imageSrc"
        :date-tile-background="eventDateTileBackground"
        card-panel-height="14rem"
        @open="openEvent"
        @tracked="updateSelectedTracking"
      >
        <template #calendar-action="{ pending, download }">
          <EventFilterDownload :pending="pending" @download="download" />
        </template>
        <template #card-pills="pills">
          <EventCardPills :pills="pills">
            <template #selection>
              <Button
                role="checkbox"
                variant="glass-surface"
                tone="neutral"
                size="xs"
                shape="circle"
                class="event-card-action event-card-select p-0"
                :aria-label="t('Select {event}', { event: eventTitle(pills.event.facts, uiLocale) })"
                :aria-checked="selected.has(pills.event.id)"
                :is-disabled="selectionPending"
                data-test="select-event"
                @click.stop="toggleSelection(pills)"
              >
                <Check :size="16" aria-hidden="true" />
              </Button>
            </template>
          </EventCardPills>
        </template>
        <template #card-actions="scope">
          <EventCardActions
            :tracking="scope.tracking"
            :high-priority="scope.highPriority"
            :pending="scope.pending"
            :can-track="canTrack"
            :default-stage="workflow.defaultStage"
            :forward-href="forwardHref(scope.event)"
            @track="scope.track"
          />
        </template>
        <template #card-meta="scope">
          <EventCardMeta
            :dates="scope.dates"
            :location="scope.city || scope.event.facts.place?.venue?.trim()"
            :finished="scope.finished"
          />
        </template>
        <template #card-detail="{ event, deadline }">
          <EventCardDetail :event="event" :deadline="deadline" />
        </template>
      </EventsFeed>
    </div>
    <div v-if="!showsFeed && current.eventId">
      <button
        type="button"
        class="relative mb-4 inline-flex h-10 items-center text-sm font-medium text-primary underline-offset-4 hover:underline active:underline disabled:opacity-50"
        :class="CoarseHitArea.After"
        :disabled="access.busy.value"
        data-test="back-to-feed"
        @click="open(feed)"
      >
        ← {{ t('All events') }}
      </button>
      <EventDetail
        :key="current.eventId"
        class="[&_ul_a]:relative pointer-coarse:[&_ul_a]:after:absolute pointer-coarse:[&_ul_a]:after:top-1/2 pointer-coarse:[&_ul_a]:after:left-1/2 pointer-coarse:[&_ul_a]:after:size-full pointer-coarse:[&_ul_a]:after:min-h-11 pointer-coarse:[&_ul_a]:after:min-w-11 pointer-coarse:[&_ul_a]:after:-translate-1/2"
        :client="client"
        :catalog="OcharoEventsCatalog"
        :event-id="current.eventId"
        title-tag="h1"
        :locale="uiLocale"
        :today="today"
        :kinds="kinds"
        :regions="regions"
        :calendar-options="ocharoCalendarOptions(current.eventId)"
        :image-src="imageSrc"
        @title-change="setPageName"
      >
        <template #header-actions="{ event }">
          <Button as-child variant="outline" class="min-h-11 rounded-full">
            <a :href="forwardHref(event)" target="_blank" rel="noopener noreferrer" data-test="forward-event-detail">
              <EventShareIcon />
              {{ t('Forward to Telegram') }}
            </a>
          </Button>
        </template>
      </EventDetail>
    </div>
  </section>
</template>

<style scoped>
@reference 'tailwindcss';

.ocharo-event-gallery {
  /* Make room for a fifth card as the sidebar releases space. Keep the same minimum on smaller screens. */
  --sidebar-space-released: calc(var(--frame-sidebar-width) - var(--frame-sidebar-size, var(--frame-sidebar-width)));
  --event-card-min-width: max(
    15.5rem,
    calc((100% - 3rem) / 5),
    calc((100% - 2.25rem) / 4 - var(--sidebar-space-released))
  );
  --event-card-pill-height: calc(var(--spacing) * 7);
}

.ocharo-event-gallery :deep([data-test='event-pills'] > *) {
  block-size: var(--event-card-pill-height);
}

.ocharo-event-gallery :deep(.event-card-action) {
  inline-size: var(--event-card-action-target);
  block-size: var(--event-card-action-target);
  flex-shrink: 0;
}

/*
 * Caps the touch hit areas of the card actions row at its gap (gap-1.5) plus the actions' two 1px borders, so
 * Forward and Favorite never share a tap where they are smaller than 44px.
 */
.ocharo-event-gallery :deep([data-media-card-top='end']:has(.event-card-action)) {
  --coarse-hit-gap-x: calc(0.375rem + 2px);
}

.ocharo-event-gallery :deep([data-test='event-media-card']:has([data-test='event-ongoing-badge'])) {
  --ongoing-card-glow: var(--color-emerald-200);
  border-color: color-mix(in oklab, var(--ongoing-card-glow) 60%, var(--color-border));
  box-shadow: 0 0 12px color-mix(in oklab, var(--ongoing-card-glow) 28%, transparent);
}

/* Give the badges enough room to wrap beside the two card actions and the optional priority mark. */
.ocharo-event-gallery :deep([data-test='event-media-card']:has([data-test='event-priority'])) {
  --event-card-priority-space: calc(var(--event-card-pill-height) + 0.375rem);
}

.ocharo-event-gallery
  :deep(
    [data-test='event-media-card']:has([data-media-card-top='end'] .event-card-action) [data-media-card-top='start']
  ) {
  max-inline-size: calc(100% - 2 * var(--event-card-action-target) - 2.25rem - var(--event-card-priority-space, 0px));
}
.ocharo-event-gallery :deep([data-test='event-media-card']:has([data-test='select-event'][aria-checked='true'])) {
  border-color: var(--color-primary);
}

.event-card-select[aria-checked='true'] {
  --event-card-selection-fill: color-mix(in srgb, var(--color-white) 90%, transparent);
  border-color: transparent;
  background-color: var(--event-card-selection-fill);
  color: var(--color-black);
}

@media (hover: hover) {
  .event-card-select[aria-checked='true']:hover {
    --event-card-selection-fill: var(--color-white);
  }
}

@variant md {
  @variant max-lg {
    .ocharo-event-gallery :deep([data-test='event-pills']) {
      margin-block-start: calc((var(--event-card-action-target) - var(--event-card-pill-height)) / 2);
    }

    /* The inset surface follows the badges while the button keeps its full tap area. It is drawn with `::after`,
       since the SDK Button draws its touch hit area with `::before`. */
    .ocharo-event-gallery :deep(.event-card-action) {
      position: relative;
      isolation: isolate;
      border-color: transparent;
      background-color: transparent;
      backdrop-filter: none;
    }

    .ocharo-event-gallery :deep(.event-card-action::after) {
      position: absolute;
      z-index: -1;
      inset: calc((100% - var(--event-card-pill-height)) / 2);
      border: 1px solid rgb(255 255 255 / 10%);
      border-radius: inherit;
      background-color: rgb(0 0 0 / 45%);
      backdrop-filter: blur(var(--blur-md));
      pointer-events: none;
      content: '';
    }

    @media (hover: hover) {
      .ocharo-event-gallery :deep(.event-card-action:where(:hover)::after) {
        background-color: rgb(0 0 0 / 65%);
      }
    }

    .ocharo-event-gallery :deep(.event-card-action:where(:active)::after) {
      background-color: rgb(0 0 0 / 75%);
    }

    .event-card-select[aria-checked='true']::after {
      border-color: transparent;
      background-color: var(--event-card-selection-fill);
    }
  }
}
</style>
