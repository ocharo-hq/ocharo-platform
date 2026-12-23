<script setup lang="ts">
import {
  EventsFacetKind,
  type EventsChoiceFacet,
  type EventsFilterLabels,
  type EventsFilterSelection,
} from '@wod-sdk-beta/fe-events/kit';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { chosenValue, chosenValues, withChoice } from '@/domain/events/parsers/EventFilterChoices';

import EventFacetPicker from './EventFacetPicker.vue';

/** The individual pickers in the expanded filter section. */
defineOptions({ name: 'EventMoreFilters' });
defineProps<{
  /** The facets behind the button. */
  facets: readonly EventsChoiceFacet[];
  /** The kit's words for the pickers. */
  labels: EventsFilterLabels;
}>();
const selection = defineModel<EventsFilterSelection>({ required: true });
defineSlots<{ 'date-range'?(): unknown }>();
const { t } = useUiLocale();

function choose(key: string, next: string | readonly string[] | null): void {
  selection.value = withChoice(selection.value, key, next);
}
</script>

<template>
  <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
    <div
      v-for="facet in facets"
      :key="facet.key"
      class="grid min-w-0 gap-1 self-start text-sm font-medium"
      :data-facet="facet.key"
      data-test="event-filter-field"
    >
      <span>{{ facet.label }}</span>
      <EventFacetPicker
        :facet="facet"
        :labels="labels"
        :model-value="
          facet.kind === EventsFacetKind.Multi ? chosenValues(selection, facet.key) : chosenValue(selection, facet.key)
        "
        @update:model-value="choose(facet.key, $event)"
      />
    </div>
    <div
      v-if="$slots['date-range']"
      class="grid min-w-0 gap-1 self-start text-sm font-medium"
      data-test="event-date-range"
    >
      <span>{{ t('Date range') }}</span>
      <slot name="date-range" />
    </div>
  </div>
</template>
