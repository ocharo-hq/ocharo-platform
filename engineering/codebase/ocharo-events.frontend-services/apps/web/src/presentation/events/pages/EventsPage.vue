<script setup lang="ts">
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Check } from 'lucide-vue-next';
import { Temporal } from 'temporal-polyfill';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { DateRangePicker, type DateRange } from '@wod-sdk-beta/fe/presentation/forms';
import { CoarseHitArea } from '@wod-sdk-beta/fe/foundation/styles';
import { UndoBar } from '@wod-sdk-beta/fe/presentation/feedback';
import type { EventModel, TrackingModel } from '@wod-sdk-beta/fe-events/contracts';
import {
  EventDetail,
  EventsFacetKind,
  EventsFeed,
  eventsFilterLabels,
  eventsText,
  eventTitle,
  isEventWhenValue,
  useEventsFilters,
  type EventsClient,
} from '@wod-sdk-beta/fe-events/kit';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { useFocusRefetch } from '@/application/common/hooks/UseFocusRefetch';
import { createFeedReads } from '@/application/events/CreateFeedReads';
import { bindAddressFilters } from '@/application/events/hooks/UseAddressFilters';
import { useBulkHide } from '@/application/events/hooks/UseBulkHide';
import { useEventPageTitle } from '@/application/events/hooks/UseEventPageTitle';
import { useEventSelection } from '@/application/events/hooks/UseEventSelection';
import type { EventsAccess, EventsWorkspace } from '@/application/events/hooks/UseEventsAccess';
import {
  createEventsPageClient,
  useEventToday,
  useEventsNavigation,
  withoutCounts,
  withoutHiddenEvents,
} from '@/application/events/hooks/UseEvents';
import { feedFileCutNotice, useFeedDownload } from '@/application/events/hooks/UseFeedDownload';
import { usePastToClose } from '@/application/events/hooks/UsePastToClose';
import { useSavedFilters } from '@/application/events/hooks/UseSavedFilters';
import { useStageWrites, type StageChange, type StageWrites } from '@/application/events/hooks/UseStageWrites';
import { eventsPath, eventsPlacePath, type EventsLocation } from '@/domain/common/EventsAddresses';
import { ocharoDefaultStage, ocharoWorkflow, OcharoEventsCatalog } from '@/domain/common/OcharoWorkflow';
import {
  ocharoCalendarOptions,
  ocharoKinds,
  ocharoProposal,
  ocharoRegions,
  readEventsOrigin,
} from '@/domain/events/models/Events';
import { storedImageSrc } from '@/domain/events/builders/EventImages';
import { isHiddenStage, namedHiddenStages, namesStages } from '@/domain/events/builders/HiddenEvents';
import { eventFavorite } from '@/domain/events/models/EventFavorite';
import { withChoice } from '@/domain/events/parsers/EventFilterChoices';
import { eventTelegramDrafts } from '@/domain/events/builders/EventForward';
import {
  feedFilterQueryKeys,
  readQueryText,
  readQueryValues,
  sharedLinkQueryKey,
} from '@/domain/events/parsers/EventFilterQuery';

import EventBulkActions from '../EventBulkActions.vue';
import EventCardActions from '../cards/EventCardActions.vue';
import EventCardDetail from '../cards/EventCardDetail.vue';
import EventCardMeta from '../cards/EventCardMeta.vue';
import EventCardPills from '../cards/EventCardPills.vue';
import { eventDateTileBackground } from '../cards/EventCardGradient';
import EventFilterCard from '../filters/EventFilterCard.vue';
import EventShareIcon from '../icons/EventShareIcon.vue';
import EventFacetPicker from '../filters/EventFacetPicker.vue';
import EventFilterDownload from '../filters/EventFilterDownload.vue';
import PastEventsStrip from '../PastEventsStrip.vue';

/** The organization's Feed and one event's page: WoD Events' screens under Ocharo's filter card and actions. */
defineOptions({ name: 'EventsPage' });
const props = withDefaults(
  defineProps<{
    access: EventsAccess;
    workspace: EventsWorkspace;
    initialLocation?: EventsLocation | undefined;
    /** Whether the feed offers "Propose an event" to a person who may track. */
    offerProposal?: boolean;
  }>(),
  { initialLocation: undefined, offerProposal: false },
);
const { t, uiLocale } = useUiLocale();
const router = useRouter();
const route = useRoute();
const { setName: setPageName } = useEventPageTitle();
const organizationId = () => props.workspace.organization.value?.id.toLowerCase() ?? '';
const client = createEventsPageClient(organizationId());
/** The backend route of an image's stored copy; the kit falls back to the source link when it fails. */
const imageSrc = storedImageSrc(organizationId());
const feed: EventsLocation = { view: 'feed', eventId: null };
const navigation = useEventsNavigation(props.access, organizationId, props.initialLocation ?? feed);
const current = navigation.current;
const showsFeed = computed(() => current.value.view !== 'event' || !current.value.eventId);
/** The Feed mounts when first shown, so opening one event reads nothing for a page nobody sees. */
const feedSeen = shallowRef(showsFeed.value);
watch(showsFeed, (shows) => {
  if (shows) feedSeen.value = true;
});
/** What the Feed lists, counts and downloads: hidden events only when the stage filter names them. */
const feedSource = withoutHiddenEvents(client, () => filters.trackingQuery.value);
const reads = createFeedReads(
  feedSource,
  () => filters.trackingQuery.value,
  (items) => {
    for (const { event, tracking } of items) updateSelected(event.id, tracking ?? null);
    // The Feed's Reload reads the list alone.
    countAgain();
  },
);
/** The client the Feed reads through; a fresh copy makes the Feed read again with its filters kept. */
const feedClient = shallowRef<EventsClient>(reads.client);
/** The client the counts are read through, renewed the same way. */
const countsClient = shallowRef<EventsClient>(reads.client);
const unseenClient = withoutCounts(client);
const today = useEventToday();
const canTrack = computed(() => props.workspace.canEdit.value);
const canPropose = computed(() => props.offerProposal && canTrack.value);
const workflow = ocharoWorkflow();
const kinds = ocharoKinds();
const regions = ocharoRegions();
const proposal = ocharoProposal();
const filters = useEventsFilters({
  client: () => (feedSeen.value ? countsClient.value : unseenClient),
  catalog: OcharoEventsCatalog,
  locale: uiLocale,
  today,
  kinds,
  tracking: true,
  workflow,
  regions,
  multipleRegions: true,
});
const { search, selection, sort, preset, customRange, facetDefinitions, matchCount } = filters;
/** The upcoming events the matches are among: none for dates reaching into the past, or while it lags behind them. */
const totalCount = computed(() => {
  const total = filters.totalCount.value;
  const { from } = filters.trackingQuery.value;
  if (!from || from < today.value) return undefined;
  return total !== undefined && total < (matchCount.value ?? 0) ? undefined : total;
});
// The total holds the hidden stages the filter names, so it is read again, with the matches, as those change.
watch(
  () => namedHiddenStages(filters.trackingQuery.value).join(),
  () => (countsClient.value = { ...countsClient.value }),
  { flush: 'sync' },
);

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
  // The address of an open event is not the Feed's.
  active: () => showsFeed.value,
  followed: () => followAddress(),
});
const {
  clear: clearSaved,
  offer: savedOffer,
  acceptOffer,
  declineOffer,
  follow: followAddress,
} = useSavedFilters({
  organizationId,
  canRead: () => props.workspace.canRead.value && feedSeen.value,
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
const stageWrites = useStageWrites({
  client,
  reads,
  throughFeed: async (changes) => feedView.value?.setTrackingStages(changes),
  outdated: refreshFeed,
});
const selectionPending = computed(() => stageWrites.writing.value || (feedView.value?.savingStages ?? false));
const {
  selected,
  toggle: toggleSelection,
  clear: clearSelection,
  update: updateSelected,
  apply: applySelection,
} = useEventSelection({
  canTrack: () => canTrack.value,
  pending: () => selectionPending.value,
  save: saveStages,
});
watch(filters.queryKey, clearSelection);
watch(canTrack, clearSelection);
const selectionDrafts = computed(() =>
  eventTelegramDrafts(
    Array.from(selected.value.values(), ({ event }) => event),
    absoluteEventHref,
    uiLocale.value,
  ),
);
const favoriteChanges = computed(() =>
  [...selected.value.values()].flatMap(({ event, tracking }): StageChange[] => {
    const favorite = eventFavorite(tracking, workflow.defaultStage);
    return favorite.next && !favorite.saved ? [{ eventId: event.id, stage: favorite.next, tracking }] : [];
  }),
);

function forwardHref(event: EventModel): string | undefined {
  return eventTelegramDrafts([event], absoluteEventHref, uiLocale.value)[0];
}

async function saveStages(changes: readonly StageChange[]): Promise<StageWrites> {
  const writes = await stageWrites.write(changes);
  void past.reload();
  return writes;
}

function onTracked(tracking: TrackingModel): void {
  updateSelected(tracking.eventId, tracking);
  if (!stageWrites.writing.value) void past.reload();
}

/** The Feed reads again with its filters kept: a stage written elsewhere on the page reaches it. */
function refreshFeed(): void {
  feedClient.value = { ...reads.client };
  countsClient.value = feedClient.value;
}

/** Reads the counts again when their last read failed; the cards stay as they are. */
function countAgain(): void {
  if (reads.countsFailed.value) countsClient.value = { ...reads.client };
}

const past = usePastToClose({
  client: () => client,
  catalog: () => OcharoEventsCatalog,
  today: () => today.value,
  closed: (tracking) => {
    updateSelected(tracking.eventId, tracking);
    refreshFeed();
  },
  active: () => feedSeen.value,
});
const { items: pastItems, failure: pastFailure, writing: pastWriting, changedNotice: pastChanged } = past;
const pastKey = 'past';
const attention = computed(() => [
  { key: pastKey, label: t('{count} past to close', { count: past.count.value }), count: past.count.value },
]);

const bulkHide = useBulkHide({
  selection: () => [...selected.value.values()],
  defaultStage: workflow.defaultStage,
  apply: applySelection,
  save: saveStages,
});
const hideChanges = computed(() => bulkHide.changes());
const { hidden: undoHidden, batch: undoBatch, message: undoMessage, undoFailed, stays: undoStays } = bulkHide;

/** Whether a card left the Feed: its event is hidden for good, and the stage filter does not ask for hidden ones. */
const hasLeft = (eventId: string, tracking: TrackingModel | null): boolean =>
  isHiddenStage(tracking?.stage) && !namesStages(filters.trackingQuery.value) && !bulkHide.holds(eventId);
/** Whether every card has left and none is to come: the kit still counts them, so the page says that none is there. */
const isEmptied = computed(
  () =>
    reads.isWhole.value &&
    reads.listing.size > 0 &&
    [...reads.listing].every(([eventId, tracking]) => hasLeft(eventId, tracking)),
);

/** Moves a keyboard user into the undo bar a write opened: it sits at the page's end and closes by itself. */
async function withUndoBar(write: () => Promise<void>): Promise<void> {
  const byKeyboard = document.activeElement?.matches('button:focus-visible') ?? false;
  await write();
  await nextTick();
  if (byKeyboard) [...document.querySelectorAll<HTMLElement>('.ocharo-undo button')].at(-1)?.focus();
}

const {
  pending: downloading,
  truncated: downloadTruncated,
  download,
} = useFeedDownload(feedSource, () => ({
  ...filters.trackingQuery.value,
  sort: filters.sort.value,
}));

const feedRoot = useTemplateRef<HTMLElement>('feedRoot');
/** Whether the Feed can start over and take nothing from the person: a selection, a place or a focused card. */
const canStartOver = () =>
  showsFeed.value &&
  !selected.value.size &&
  !selectionPending.value &&
  (feedRoot.value?.getBoundingClientRect().top ?? 0) >= 0 &&
  !feedRoot.value?.querySelector('[data-test="event-cards"] :focus-visible');
async function readAgain(): Promise<void> {
  if (!showsFeed.value) return;
  void past.reload();
  countAgain();
  if (canStartOver() && (await reads.changed()) && canStartOver()) refreshFeed();
}
useFocusRefetch(() => void readAgain());

function open(location: EventsLocation): void {
  void navigation.open(location);
}
function openEvent(id: string): void {
  open({ view: 'event', eventId: id });
}

/** The page the open event came from, as its history entry says. */
const origin = computed(() => {
  void route.fullPath;
  return readEventsOrigin(router.options.history.state);
});

/** Returns to that page: back in history when the entry before is that page, so it keeps its place. */
async function goBack(): Promise<void> {
  if (props.access.busy.value) return;
  const fromCalendar = origin.value === 'calendar';
  const path = fromCalendar ? eventsPlacePath(organizationId(), 'calendar') : eventsPath(organizationId(), feed);
  const previous = router.options.history.state.back;
  if (typeof previous === 'string' && router.resolve(previous).path.toLowerCase() === path.toLowerCase()) router.back();
  else if (fromCalendar) await router.push({ path, query: route.query });
  else await navigation.open(feed);
}
</script>

<template>
  <section>
    <!-- The top bar names the page (developer, 2026-11-21): the heading stays for screen readers only. -->
    <header v-if="showsFeed">
      <h1 class="sr-only">{{ t('Feed') }}</h1>
    </header>
    <!-- The feed stays mounted behind an open event, so its filters survive the round trip. -->
    <div v-if="feedSeen" v-show="showsFeed" ref="feedRoot" class="flex flex-col gap-4" data-test="events-feed">
      <EventFilterCard
        v-model="selection"
        v-model:search="search"
        v-model:date-sort="dateSort"
        :facet-definitions="facetDefinitions"
        :labels="labels"
        :match-count="matchCount"
        :total-count="totalCount"
        :count-failed="reads.countsFailed.value"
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
      <p v-if="downloadTruncated" role="status" class="text-sm text-muted-foreground" data-test="events-truncated">
        {{ t(feedFileCutNotice) }}
      </p>
      <EventBulkActions
        v-if="selected.size"
        :count="selected.size"
        :drafts="selectionDrafts"
        :pending="selectionPending"
        :can-track="canTrack"
        :can-hide="hideChanges.length > 0"
        :can-favorite="favoriteChanges.length > 0"
        @clear="clearSelection"
        @hide="withUndoBar(bulkHide.hide)"
        @favorite="applySelection(favoriteChanges)"
      />
      <UndoBar
        v-if="canTrack"
        :key="undoBatch"
        :open="undoHidden.length > 0"
        :undo-label="t(undoFailed ? 'Try again' : 'Undo')"
        :duration="undoStays || workspace.isEnded?.value ? Infinity : undefined"
        class="ocharo-undo w-max pointer-coarse:py-0.5 pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11"
        @undo="withUndoBar(bulkHide.undo)"
        @update:open="(shown: boolean) => !shown && bulkHide.dismiss()"
      >
        <template #message>
          <span class="flex items-center gap-3">
            {{ undoMessage }}
            <button
              v-if="undoStays"
              type="button"
              class="ms-auto rounded-sm px-1 text-muted-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden active:underline"
              data-test="dismiss-undo"
              @click="bulkHide.dismiss"
            >
              {{ t('Dismiss') }}
            </button>
          </span>
        </template>
      </UndoBar>
      <EventsFeed
        ref="feedView"
        class="ocharo-event-gallery [--event-card-action-target:2.75rem] desktop:pointer-fine:[--event-card-action-target:var(--event-card-pill-height)]"
        :class="{ 'is-emptied': isEmptied }"
        :client="feedClient"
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
        :attention="attention"
        @open="openEvent"
        @proposed="past.reload"
        @tracked="onTracked"
      >
        <template #calendar-action>
          <EventFilterDownload :pending="downloading" @download="download" />
        </template>
        <template #attention="{ key }">
          <PastEventsStrip
            v-if="key === pastKey"
            :items="pastItems"
            :failure="pastFailure"
            :writing="pastWriting"
            :changed-notice="pastChanged"
            :stages="workflow.stages"
            :can-track="canTrack"
            :event-href="eventHref"
            @open="openEvent"
            @close="past.close"
            @retry="past.reload"
          />
        </template>
        <template #card-pills="pills">
          <!-- What the gallery's styles read to take a hidden card, and a month left empty, off the Feed. -->
          <span v-if="hasLeft(pills.event.id, pills.tracking)" hidden data-card-left />
          <span v-else hidden data-card-stays />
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
      <p v-if="isEmptied" class="-mt-4 py-8 text-center text-sm text-muted-foreground" data-test="feed-emptied">
        {{ eventsText(filters.filtered.value ? 'noEventsMatch' : 'noUpcoming', uiLocale) }}
      </p>
    </div>
    <div v-if="!showsFeed && current.eventId">
      <button
        type="button"
        class="relative mb-4 inline-flex h-10 items-center text-sm font-medium text-primary underline-offset-4 hover:underline active:underline disabled:opacity-50"
        :class="CoarseHitArea.After"
        :disabled="access.busy.value"
        data-test="back-to-feed"
        @click="goBack"
      >
        ← {{ t(origin === 'calendar' ? 'Calendar' : 'All events') }}
      </button>
      <EventDetail
        :key="current.eventId"
        class="ocharo-event-detail"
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
          <Button as-child variant="outline" class="min-h-11 rounded-full pointer-coarse:mt-1">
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

.ocharo-event-gallery :deep(li:has([data-card-left])),
.ocharo-event-gallery :deep([data-test='event-group']:not(:has([data-card-stays]))) {
  display: none;
}

/* The words for an emptied Feed stand where the kit's own do. */
.ocharo-event-gallery.is-emptied :deep(.min-h-40) {
  min-block-size: 0;
}

.ocharo-event-gallery :deep([data-test='event-pills'] > *) {
  block-size: var(--event-card-pill-height);
}

.ocharo-event-gallery :deep(.event-card-action) {
  inline-size: var(--event-card-action-target);
  block-size: var(--event-card-action-target);
  flex-shrink: 0;
}

/* The touch areas of Forward and Favorite end at the gap between them, so they never share a tap. */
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

/* A stage below the kind stays clear of the tile's day. */
.ocharo-event-gallery :deep([data-test='event-date-tile']) {
  padding-block-start: 3rem;
}

/* On a phone the undo bar stands above the bottom bar, out of the SDK's fixed box, which would cover its links. */
:global([data-device-class='phone'] .ocharo-undo) {
  --undo-width: min(28rem, calc(100vw - 2rem));
  position: absolute;
  inset-block-end: calc(3.5rem + env(safe-area-inset-bottom));
  inset-inline-start: calc(var(--undo-width) / -2);
  inline-size: var(--undo-width);
}

/* What the kit draws under 44px grows to it under touch. */
@media (pointer: coarse) {
  .ocharo-event-gallery :deep([data-test='attention-pills'] > button),
  .ocharo-event-detail :deep([data-test='event-calendar']) {
    min-block-size: 2.75rem;
  }

  .ocharo-event-gallery :deep([data-test='attention-panel'] a) {
    display: inline-flex;
    align-items: center;
    min-block-size: 2.75rem;
  }

  .ocharo-event-detail :deep(:is(p, ul) a) {
    position: relative;
  }

  .ocharo-event-detail :deep(:is(p, ul) a)::after {
    position: absolute;
    inset-block-start: 50%;
    inset-inline-start: 50%;
    inline-size: 100%;
    block-size: 100%;
    min-inline-size: 2.75rem;
    min-block-size: 2.75rem;
    translate: -50% -50%;
    content: '';
  }
}

@media (width >= 48rem) and ((width < 64rem) or (pointer: coarse)) {
  .ocharo-event-gallery :deep([data-test='event-pills']) {
    margin-block-start: calc((var(--event-card-action-target) - var(--event-card-pill-height)) / 2);
  }

  /* The inset surface is drawn with `::after`; the SDK Button draws its touch area with `::before`. */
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
</style>
