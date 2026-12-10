<script setup lang="ts">
import { computed } from 'vue';
import { ChipSelect, ToggleGroup } from '@wow-two-beta/fe/presentation/forms';
import type { EventsFilterLabels } from '@wow-two-beta/fe-events/kit';

import { useUiLocale } from '@/application/shared/UseUiLocale';
import { pillHintFadeDuration, pillHintOpenDelay } from '@/domain/events/EventPillHints';
import type { EventPillChoiceFacet } from '@/domain/events/EventPillOption';

import EventFilterPill from './EventFilterPill.vue';
import EventPillHintContent from './EventPillHintContent.vue';

/**
 * Event-kind selection: a pill group when the filter strip has room for the pills, the compact dropdown when it is
 * narrow.
 *
 * Layout: the choice follows the strip's width alone (`compact`, measured by the card), so a mouse and a touch screen
 * of one size show the same control; the input never switches it. Touch: a pill's hint, shown on hover to a mouse,
 * opens on focus (a tap) under touch; nothing else changes under touch.
 */
defineOptions({ name: 'EventKindSelect' });
const props = defineProps<{
  facet: EventPillChoiceFacet;
  /** The kit's words for the picker (`anyLabel`, `selectedLabel`). */
  labels: EventsFilterLabels;
  /** Use the picker when the filter strip has insufficient room for the pills. */
  compact?: boolean;
}>();
/** The chosen values. */
const model = defineModel<readonly string[]>({ required: true });
const { t } = useUiLocale();
const showsPills = computed(() => !props.compact);

function choose(value: string | readonly string[] | null): void {
  model.value = value === null ? [] : typeof value === 'string' ? [value] : value;
}
</script>

<template>
  <ToggleGroup
    v-if="showsPills"
    type="multi"
    :is-attached="false"
    :aria-label="facet.label"
    :model-value="model"
    class="h-10 shrink-0 flex-nowrap items-center gap-1 rounded-full border border-input bg-field px-1"
    data-test="event-kind-pills"
    @update:model-value="choose"
  >
    <EventFilterPill
      v-for="option in facet.options"
      :key="option.value"
      :option="option"
      :is-empty="option.count === 0 && !model.includes(option.value)"
    />
  </ToggleGroup>
  <ChipSelect
    v-else
    is-multiple
    :label="facet.label"
    :options="facet.options"
    :model-value="model"
    :any-label="labels.anyLabel"
    :selected-label="labels.selectedLabel"
    :more-label="t('{count} more selected')"
    :show-row-hints="false"
    :hint-open-delay="pillHintOpenDelay"
    :hint-fade-duration="pillHintFadeDuration"
    class="event-kind-select h-10 gap-1 ps-1 pe-2.5 phone:h-11 phone:w-full"
    data-test="event-kind-select"
    @update:model-value="choose"
  >
    <template #hint="{ option }">
      <EventPillHintContent :option="option" />
    </template>
  </ChipSelect>
</template>

<style>
.event-kind-select {
  --event-kind-chip-size: 1.75rem;
}

/* Apply the same dimensions to the visible chips and the chips that measure overflow. */
.event-kind-select :is([data-chip-select-chip], [data-chip-select-more]) {
  height: var(--event-kind-chip-size);
  min-width: var(--event-kind-chip-size);
}

.event-kind-select [data-chip-select-chip][role='img'] {
  width: var(--event-kind-chip-size);
}

.event-kind-select [data-chip-select-chip] > svg {
  width: 22px;
  height: 22px;
}
</style>
