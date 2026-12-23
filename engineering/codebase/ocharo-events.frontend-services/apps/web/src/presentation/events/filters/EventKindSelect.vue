<script setup lang="ts">
import { computed } from 'vue';
import { PillSelect, ToggleGroup } from '@wod-sdk-beta/fe/presentation/forms';
import type { EventsFilterLabels } from '@wod-sdk-beta/fe-events/kit';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { pillHintFadeDuration, pillHintOpenDelay } from '@/domain/events/constants/EventPillHints';
import type { EventPillChoiceFacet } from '@/domain/events/models/EventPillOption';

import EventFilterPill from './EventFilterPill.vue';
import EventPillHintContent from './EventPillHintContent.vue';

/** The event kinds: pills when the strip has room for them, the compact dropdown when it is narrow. */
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
    is-multiple
    :is-attached="false"
    :aria-label="facet.label"
    :model-value="model"
    class="h-10 shrink-0 flex-nowrap items-center gap-1 rounded-full border border-input bg-field px-1 pointer-coarse:h-11"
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
  <PillSelect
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
    class="event-kind-select h-10 gap-1 ps-1 pe-2.5 phone:h-11 phone:w-full pointer-coarse:h-11"
    data-test="event-kind-select"
    @update:model-value="choose"
  >
    <template #hint="{ option }">
      <EventPillHintContent :option="option" />
    </template>
  </PillSelect>
</template>

<style>
.event-kind-select {
  --event-kind-chip-size: 1.75rem;
}

/* Apply the same dimensions to the visible chips and the chips that measure overflow. */
.event-kind-select :is([data-pill-select-pill], [data-pill-select-more]) {
  height: var(--event-kind-chip-size);
  min-width: var(--event-kind-chip-size);
}

.event-kind-select [data-pill-select-pill][role='img'] {
  width: var(--event-kind-chip-size);
}

.event-kind-select [data-pill-select-pill] > svg {
  width: 22px;
  height: 22px;
}
</style>
