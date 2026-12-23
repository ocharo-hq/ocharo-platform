<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue';
import { copyText } from '@wod-sdk-beta/fe/foundation/clipboard';
import { DeviceClass, useDeviceClass } from '@wod-sdk-beta/fe/foundation/device';
import { useResizeObserver } from '@wod-sdk-beta/fe/foundation/observers';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import {
  Card,
  CollapsibleGroup,
  CollapsibleGroupContent,
  CollapsibleGroupTrigger,
} from '@wod-sdk-beta/fe/presentation/display';
import {
  FilterSummary,
  FilterSummaryFiltersButton,
  SearchInput,
  ToggleGroup,
  type FilterSummaryLabels,
} from '@wod-sdk-beta/fe/presentation/forms';
import {
  Modal,
  ModalBody,
  ModalClose,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTrigger,
  Tooltip,
} from '@wod-sdk-beta/fe/presentation/overlays';
import {
  EventsFacetKind,
  EventsFacetPlacement,
  pickText,
  type EventsChoiceFacet,
  type EventsFacet,
  type EventsFilterLabels,
  type EventsFilterSelection,
} from '@wod-sdk-beta/fe-events/kit';

import { feedbackBus, notifyError } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { chosenValues, hasChoices, withChoice } from '@/domain/events/parsers/EventFilterChoices';
import { ocharoDefaultStage } from '@/domain/common/OcharoWorkflow';
import { ocharoKinds, ocharoRegions } from '@/domain/events/models/Events';
import { withPillHints } from '@/domain/events/constants/EventPillHints';
import { eventSortIcons, ShareFiltersIcon, withPillIcons } from '@/presentation/events/icons/EventPillIcons';
import { hasPillOptions, type EventPillChoiceFacet } from '@/domain/events/models/EventPillOption';
import { withPillOrder } from '@/domain/events/constants/EventPillOrder';

import EventFilterPill from './EventFilterPill.vue';
import EventKindSelect from './EventKindSelect.vue';
import EventMoreFilters from './EventMoreFilters.vue';
import EventRegionPills from './EventRegionPills.vue';

/** Shared Feed and Calendar controls with a responsive filter strip and expandable facets. */
defineOptions({ name: 'EventFilterCard' });
const props = defineProps<{
  /** The kit's facets in display order, each choice with the events it would match. */
  facetDefinitions: readonly EventsFacet[];
  /** The card's words, in the interface language. */
  labels: EventsFilterLabels;
  /** The events matching the choices and the search. */
  matchCount?: number | undefined;
  /** The total events before narrowing; with `matchCount` the count reads `n of m`. */
  totalCount?: number | undefined;
  /** The current view's link with these filters applied. */
  getShareHref: () => string;
  /** Whether to ask to save the filters a link brought. */
  offer?: boolean | undefined;
  /** Whether the view is narrowed by a date range outside its facet state. */
  hasDateRange?: boolean;
  /** Whether the read of the counts failed, so none is on its way. */
  countFailed?: boolean;
}>();
/** The choices by facet key. */
const selection = defineModel<EventsFilterSelection>({ required: true });
/** The search text. */
const search = defineModel<string>('search', { required: true });
const dateSort = defineModel<keyof typeof eventSortIcons>('dateSort', { default: 'starts' });

defineSlots<{
  'date-range'?(): unknown;
  download?(): unknown;
}>();

/** `clear` runs after the card has emptied its choices and search; the offers answer the link notice. */
const emit = defineEmits<{ clear: []; 'accept-offer': []; 'decline-offer': [] }>();
const { t, uiLocale } = useUiLocale();
// The class the app serves, never the viewport: a tablet gets the phone's strip and sheet.
const { effective, isCoarsePointer } = useDeviceClass();
const isPhone = computed(() => effective.value === DeviceClass.Phone);
const filterControls = ['search', 'kind', 'region-and-sort', 'results', 'actions'] as const;

const facetLayout = [
  ['scope', 'Region', EventsFacetPlacement.Inline],
  ['kind', 'Kind', EventsFacetPlacement.Inline],
  ['stage', 'Stage', EventsFacetPlacement.Popover],
  ['city', 'City', EventsFacetPlacement.Popover],
  ['source', 'Source', EventsFacetPlacement.Popover],
] as const;
const catalogOptions = { scope: ocharoRegions(), kind: ocharoKinds() };

/** Keep the same fields available as each view loads and keep zero-count kinds and regions in place. */
const filterFacets = computed<EventsChoiceFacet[]>(() => {
  const supplied = props.facetDefinitions.filter((facet) => facet.kind !== EventsFacetKind.Toggle);
  return facetLayout.map(([key, label, placement]) => {
    const options = supplied.find((facet) => facet.key === key)?.options ?? [];
    const catalog = key === 'kind' || key === 'scope' ? catalogOptions[key] : [];
    return {
      key,
      label: t(label),
      kind: EventsFacetKind.Multi,
      placement,
      options: [
        ...options.filter((option) => key !== 'stage' || option.value !== ocharoDefaultStage),
        ...catalog
          .filter((item) => !options.some((option) => option.value === item.key))
          .map((item) => ({
            value: item.key,
            label: pickText(item.label, uiLocale.value) || item.key,
            ...(props.matchCount === undefined ? {} : { count: 0 }),
          })),
      ],
    };
  });
});

/** The region and kind options in their fixed order, each with its icon and hint. */
const inlineFacets = computed(() =>
  withPillIcons(
    withPillHints(withPillOrder(filterFacets.value.filter((facet) => facet.placement === EventsFacetPlacement.Inline))),
  ).filter(hasPillOptions),
);
const regionFacet = computed<EventPillChoiceFacet | undefined>(() =>
  inlineFacets.value.find((facet) => facet.key === 'scope'),
);
const kindFacet = computed<EventPillChoiceFacet | undefined>(() =>
  inlineFacets.value.find((facet) => facet.key === 'kind'),
);
/** The facets in Additional filters. */
const moreFacets = computed(() =>
  filterFacets.value.filter((facet) => facet.placement === EventsFacetPlacement.Popover),
);
const dateOptions = [
  { value: 'starts', label: t('Occurring'), icon: eventSortIcons.starts },
  { value: 'added', label: t('Posted'), icon: eventSortIcons.added },
  { value: 'harvested', label: t('Harvested'), icon: eventSortIcons.harvested },
] as const;
const additionalFiltersOpen = ref(false);
const filterStrip = useTemplateRef<HTMLDivElement>('filterStrip');
const singleRow = ref(false);
/** Whether the search and the kinds take a row of their own: on a phone, and where one row is too short for all. */
const stacks = ref(false);
/** The Kind dropdown until the strip is measured wide enough for the pills, under a mouse and under touch alike. */
const compactKinds = ref(true);
const searchFields = useTemplateRef<HTMLDivElement[]>('searchField');
const compactSearch = ref(false);
/** The search field's width, in px, from which its full placeholder fits. */
const searchPlaceholderFits = 200;
const isFiltered = computed(
  () => props.hasDateRange || hasChoices(selection.value, props.facetDefinitions) || search.value.length > 0,
);
/** The filters in effect behind the filters button, for its badge. */
const advancedFilterCount = computed(
  () =>
    [...moreFacets.value.map((facet) => facet.key), 'when'].reduce(
      (count, key) => count + chosenValues(selection.value, key).length,
      0,
    ) + (props.hasDateRange ? 1 : 0),
);
/** The count's words: the number alone without a total, a dash when its read failed. */
const countText = computed(() => {
  if (props.matchCount === undefined && props.countFailed) return '—';
  return props.totalCount === undefined ? '{matched}' : undefined;
});
const summaryLabels = computed<FilterSummaryLabels>(() => ({
  clear: props.labels.clearAllLabel,
  filters: t('Additional filters'),
  ...(countText.value ? { match: countText.value, compactMatch: countText.value } : {}),
}));

useResizeObserver(filterStrip, ({ target, contentRect }) => {
  if (contentRect.width > 0) {
    // Eight type pills, the other controls, and a readable search field need one wide strip.
    compactKinds.value = contentRect.width < (isCoarsePointer.value ? 1160 : 1040);
  }
  const controls = Array.from(target.firstElementChild?.children ?? [], (control) => control.getBoundingClientRect());
  // The search and the kinds need 9rem each; the other controls keep their width in either layout.
  const oneRow = controls.slice(2).reduce((width, control) => width + control.width + 10, 2 * 144 + 10);
  stacks.value = compactKinds.value && contentRect.width > 0 && contentRect.width < oneRow;
  const tallestControl = Math.max(0, ...controls.map((control) => control.height));
  singleRow.value = contentRect.height > 0 && contentRect.height <= tallestControl + 0.5;
});
useResizeObserver(
  () => searchFields.value?.[0],
  ({ contentRect }) => {
    if (contentRect.width > 0) compactSearch.value = contentRect.width < searchPlaceholderFits;
  },
);

function choose(key: string, next: string | readonly string[] | null): void {
  selection.value = withChoice(selection.value, key, next);
}
function chooseDateSort(value: string | readonly string[] | null): void {
  if (value === 'starts' || value === 'added' || value === 'harvested') dateSort.value = value;
}
function clearAll(): void {
  selection.value = {};
  search.value = '';
  emit('clear');
}

async function shareFilters(): Promise<void> {
  const url = new URL(props.getShareHref(), window.location.origin);
  const result = await copyText(url.href, { legacyFallback: true });
  if (result.ok) {
    feedbackBus.notify({ id: 'share-event-filters', tone: 'success', title: t('Filter link copied') });
  } else {
    notifyError('Could not copy the filter link.', 'share-event-filters');
  }
}
</script>

<template>
  <Card
    radius="2xl"
    class="motion-safe:transition-[border-radius] motion-safe:duration-(--duration-base) motion-safe:ease-(--ease-out)"
    :class="[
      isPhone ? 'p-2' : 'p-3 sm:p-5',
      { 'rounded-[32px]': !isPhone && singleRow && !additionalFiltersOpen && !offer },
    ]"
    data-test="event-filters"
  >
    <div
      v-if="offer"
      role="status"
      class="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm"
      data-test="saved-filters-offer"
    >
      <p class="min-w-0 flex-1">{{ t('These filters came from a link. Save them as your filters?') }}</p>
      <div class="flex shrink-0 gap-2">
        <Button size="sm" data-test="saved-filters-offer-save" @click="$emit('accept-offer')">{{ t('Save') }}</Button>
        <Button size="sm" variant="outline" data-test="saved-filters-offer-decline" @click="$emit('decline-offer')">{{
          t('Not now')
        }}</Button>
      </div>
    </div>
    <CollapsibleGroup v-model:open="additionalFiltersOpen" class="flex min-w-0 flex-col gap-3">
      <div>
        <!-- The strip is the summary's container: its count reads "n / m" below 300px of strip, never by device. -->
        <div ref="filterStrip" class="event-filter-strip @container grid min-w-0 gap-2" data-test="event-filter-row">
          <div class="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-2" data-test="event-filter-primary">
            <template v-for="control in filterControls" :key="control">
              <div
                v-if="control === 'search'"
                ref="searchField"
                class="min-w-0 flex-1 sm:min-w-36"
                :class="{ 'basis-[calc(100%-7.75rem)]': isPhone || stacks }"
                data-test="event-filter-search"
              >
                <SearchInput
                  :model-value="search"
                  :placeholder="compactSearch ? t('Search…') : labels.searchPlaceholder"
                  :aria-label="labels.searchLabel"
                  is-clearable
                  class="[&>input]:rounded-full [&>button]:rounded-full phone:[&>input]:h-11 pointer-coarse:[&>input]:h-11"
                  @update:model-value="search = $event"
                />
              </div>
              <div
                v-else-if="control === 'kind' && kindFacet"
                class="min-w-0 shrink-0 [&>button]:w-full"
                :class="isPhone || stacks ? 'w-28' : { 'w-36': compactKinds }"
                data-test="event-filter-types"
              >
                <EventKindSelect
                  :facet="kindFacet"
                  :labels="labels"
                  :compact="isPhone || compactKinds"
                  :model-value="chosenValues(selection, kindFacet.key)"
                  @update:model-value="choose(kindFacet.key, $event)"
                />
              </div>
              <div
                v-else-if="control === 'region-and-sort'"
                class="flex max-w-full flex-wrap items-center gap-x-2.5 gap-y-2"
                data-test="event-filter-region-results"
              >
                <EventRegionPills
                  v-if="regionFacet"
                  :facet="regionFacet"
                  :model-value="chosenValues(selection, regionFacet.key)"
                  @update:model-value="choose(regionFacet.key, $event)"
                />
                <div
                  class="flex h-10 shrink-0 items-center gap-1 rounded-full border border-input bg-field px-1 phone:h-11 pointer-coarse:h-11"
                  data-test="event-filter-dates"
                >
                  <ToggleGroup
                    :is-attached="false"
                    :model-value="dateSort"
                    :aria-label="t('Sort events')"
                    class="flex-nowrap items-center gap-1"
                    data-test="feed-sort"
                    @update:model-value="chooseDateSort"
                  >
                    <EventFilterPill
                      v-for="option in dateOptions"
                      :key="option.value"
                      :option="option"
                      :is-empty="false"
                    >
                      <template #tooltip>{{
                        option.value === 'added' ? t('Posted to Events') : option.label
                      }}</template>
                    </EventFilterPill>
                  </ToggleGroup>
                </div>
              </div>
              <!-- `Modal` renders no element, so the summary stays a strip item. -->
              <Modal v-else-if="control === 'results'">
                <FilterSummary
                  :matched="matchCount ?? 0"
                  :total="totalCount ?? matchCount ?? 0"
                  :is-filtered="isFiltered"
                  :is-counting="matchCount === undefined && !countFailed"
                  :active-filter-count="advancedFilterCount"
                  :labels="summaryLabels"
                  class="ms-auto [--coarse-hit-gap:1rem]"
                  data-test="event-filter-summary"
                  @clear="clearAll"
                >
                  <template #filters-trigger>
                    <ModalTrigger v-if="isPhone" as-child>
                      <FilterSummaryFiltersButton class="z-10" data-test="event-phone-filters" />
                    </ModalTrigger>
                    <CollapsibleGroupTrigger v-else as-child>
                      <FilterSummaryFiltersButton class="z-10" data-test="event-filters-button" />
                    </CollapsibleGroupTrigger>
                  </template>
                </FilterSummary>
                <ModalContent
                  v-if="isPhone"
                  phone-layout="sheet"
                  show-handle
                  class="pt-7"
                  data-test="event-filter-sheet"
                >
                  <ModalClose class="z-10 h-11 w-11" />
                  <ModalHeader class="pr-11">
                    <ModalTitle>{{ t('Filters') }}</ModalTitle>
                  </ModalHeader>
                  <ModalBody>
                    <EventMoreFilters v-model="selection" :facets="moreFacets" :labels="labels">
                      <template v-if="$slots['date-range']" #date-range><slot name="date-range" /></template>
                    </EventMoreFilters>
                  </ModalBody>
                  <ModalFooter class="mt-4">
                    <ModalClose as-child>
                      <Button class="h-11 w-full">{{ t('Done') }}</Button>
                    </ModalClose>
                  </ModalFooter>
                </ModalContent>
              </Modal>
              <div
                v-else-if="control === 'actions'"
                class="flex shrink-0 items-center gap-1"
                data-test="event-filter-actions"
              >
                <Tooltip>
                  <Button
                    variant="ghost"
                    shape="circle"
                    class="size-10 p-0 phone:size-11 pointer-coarse:size-11"
                    :aria-label="t('Share filters')"
                    data-test="share-event-filters"
                    @click="shareFilters"
                  >
                    <ShareFiltersIcon :size="18" aria-hidden="true" />
                  </Button>
                  <template #content>{{ t('Copy filter link') }}</template>
                </Tooltip>
                <slot name="download" />
              </div>
            </template>
          </div>
        </div>
        <CollapsibleGroupContent v-if="!isPhone" is-force-mounted data-test="event-additional-filters">
          <EventMoreFilters v-model="selection" :facets="moreFacets" :labels="labels" class="pt-4">
            <template v-if="$slots['date-range']" #date-range><slot name="date-range" /></template>
          </EventMoreFilters>
        </CollapsibleGroupContent>
      </div>
    </CollapsibleGroup>
  </Card>
</template>

<style scoped>
/* Keep the line weight consistent across the strip's 14–22 px SVGs. */
.event-filter-strip :deep(svg :is(path, rect, circle, ellipse, line, polygon, polyline)) {
  stroke-width: 1.6px;
  vector-effect: non-scaling-stroke;
}
</style>
