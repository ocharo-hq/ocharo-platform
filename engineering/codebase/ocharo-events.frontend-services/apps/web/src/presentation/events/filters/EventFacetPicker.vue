<script setup lang="ts">
import { computed } from 'vue';
import { useLocaleFormatters } from '@wow-two-beta/fe/foundation/i18n';
import {
  MultiSelectPicker,
  MultiSelectPickerContent,
  MultiSelectPickerItem,
  MultiSelectPickerTrigger,
  SelectPicker,
  SelectPickerContent,
  SelectPickerItem,
  SelectPickerTrigger,
  type SelectPickerOption,
} from '@wow-two-beta/fe/presentation/forms';
import { EventsFacetKind, type EventsChoiceFacet, type EventsFilterLabels } from '@wow-two-beta/fe-events/kit';

import EventFilterSelection from './EventFilterSelection.vue';
import EventSourcePicker from './EventSourcePicker.vue';

/** The option count past which a single picker offers a search box. */
const searchableFrom = 12;

/**
 * The picker of one facet behind "Filters": the SDK `SelectPicker` for a single facet (with the "Any" row that clears it)
 * and the SDK `MultiSelectPicker` for a multiple one. Both show the chosen values as pills in the trigger.
 */
defineOptions({ name: 'EventFacetPicker' });
const props = defineProps<{
  facet: EventsChoiceFacet;
  /** The kit's words for the empty value and search. */
  labels: EventsFilterLabels;
}>();
const model = defineModel<string | readonly string[] | null>({ required: true });
const formatters = useLocaleFormatters();

const isMulti = computed(() => props.facet.kind === EventsFacetKind.Multi);

/** The chosen value of a single facet. The empty key is the "any" row, so a cleared facet reads as chosen. */
const single = computed(() => (typeof model.value === 'string' ? model.value : ''));

/** The chosen values of a multiple facet. */
const many = computed<readonly string[]>(() => {
  const value = model.value;
  if (value === undefined || value === null) return [];
  return typeof value === 'string' ? [value] : value;
});

/** The options seeded into the single picker, so a chosen value shows its label before the list ever opens. */
const seeded = computed<ReadonlyArray<SelectPickerOption<string>>>(() => [
  { itemKey: '', value: '', label: props.labels.anyLabel },
  ...props.facet.options.map((option) => ({ itemKey: option.value, value: option.value, label: option.label })),
]);

const selectedLabels = computed(() => many.value.map(labelOf));

function countText(count: number | undefined): string | undefined {
  return count === undefined ? undefined : formatters.value.number(count);
}

function labelOf(value: string): string {
  return props.facet.options.find((option) => option.value === value)?.label ?? value;
}

/** A single pick: the "any" row and a clear both mean no value. */
function pick(key: string | null): void {
  model.value = key === null || key === '' ? null : key;
}
</script>

<template>
  <EventSourcePicker
    v-if="facet.key === 'source'"
    :facet="facet"
    :placeholder="labels.anyLabel"
    :model-value="many"
    @update:model-value="model = $event"
  />
  <SelectPicker v-else-if="!isMulti" :model-value="single" :options="seeded" @update:model-value="pick">
    <SelectPickerTrigger
      size="md"
      v-bind="{ 'aria-label': facet.label, 'aria-description': selectedLabels.join(', ') || labels.anyLabel }"
      class="min-w-0"
      data-test="event-filter-picker"
    >
      <EventFilterSelection :labels="selectedLabels" :placeholder="labels.anyLabel" />
    </SelectPickerTrigger>
    <SelectPickerContent
      has-trigger-width
      :is-searchable="facet.options.length > searchableFrom"
      :search-placeholder="labels.searchPlaceholder"
    >
      <SelectPickerItem item-key="" :label="labels.anyLabel" />
      <SelectPickerItem
        v-for="option in facet.options"
        :key="option.value"
        :item-key="option.value"
        :value="option.value"
        :label="option.label"
      >
        <span class="flex w-full min-w-0 items-center justify-between gap-3">
          <span class="truncate">{{ option.label }}</span>
          <span v-if="option.count !== undefined" class="tabular-nums text-muted-foreground" data-test="option-count">
            {{ countText(option.count) }}
          </span>
        </span>
      </SelectPickerItem>
    </SelectPickerContent>
  </SelectPicker>
  <MultiSelectPicker
    v-else
    :model-value="many"
    :get-option-label="labelOf"
    :is-disabled="facet.options.length === 0"
    @update:model-value="model = $event"
  >
    <MultiSelectPickerTrigger
      size="md"
      v-bind="{ 'aria-label': facet.label, 'aria-description': selectedLabels.join(', ') || labels.anyLabel }"
      class="h-10 min-w-0 flex-nowrap"
      data-test="event-filter-picker"
    >
      <EventFilterSelection :labels="selectedLabels" :placeholder="labels.anyLabel" />
    </MultiSelectPickerTrigger>
    <MultiSelectPickerContent :is-searchable="facet.key === 'city'" search-placeholder="Search cities…">
      <MultiSelectPickerItem
        v-for="option in facet.options"
        :key="option.value"
        :value="option.value"
        :label="option.label"
      >
        <span class="flex w-full min-w-0 items-center justify-between gap-3">
          <span class="truncate">{{ option.label }}</span>
          <span v-if="option.count !== undefined" class="tabular-nums text-muted-foreground" data-test="option-count">
            {{ countText(option.count) }}
          </span>
        </span>
      </MultiSelectPickerItem>
    </MultiSelectPickerContent>
  </MultiSelectPicker>
</template>
