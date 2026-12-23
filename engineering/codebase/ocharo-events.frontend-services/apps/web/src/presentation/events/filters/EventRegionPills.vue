<script setup lang="ts">
import { ToggleGroup } from '@wod-sdk-beta/fe/presentation/forms';

import type { EventPillChoiceFacet } from '@/domain/events/models/EventPillOption';

import EventFilterPill from './EventFilterPill.vue';

/** Independent region pills. An empty group leaves the feed unrestricted. */
defineOptions({ name: 'EventRegionPills' });
defineProps<{ facet: EventPillChoiceFacet }>();
const model = defineModel<readonly string[]>({ required: true });
</script>

<template>
  <ToggleGroup
    is-multiple
    :is-attached="false"
    :aria-label="facet.label"
    :model-value="model"
    class="h-10 shrink-0 flex-nowrap items-center gap-1 rounded-full border border-input bg-field px-1 phone:h-11 pointer-coarse:h-11"
    data-test="event-region-pills"
    @update:model-value="model = Array.isArray($event) ? $event : []"
  >
    <EventFilterPill
      v-for="option in facet.options"
      :key="option.value"
      :option="option"
      :is-empty="option.count === 0 && !model.includes(option.value)"
    />
  </ToggleGroup>
</template>
