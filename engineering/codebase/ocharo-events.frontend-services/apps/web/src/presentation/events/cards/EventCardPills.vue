<script setup lang="ts">
import { computed } from 'vue';
import { CircleHelp } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { SurfaceBlur } from '@wod-sdk-beta/fe/foundation/styles';
import { InertPill, InertPillVariant } from '@wod-sdk-beta/fe/presentation/display';
import { Tooltip } from '@wod-sdk-beta/fe/presentation/overlays';
import { EventsLabels, eventsText, type EventCardPillsSlot } from '@wod-sdk-beta/fe-events/kit';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { eventKindIcons } from '@/presentation/events/icons/EventKindIcons';
import { ocharoFavoritesStage } from '@/domain/common/OcharoWorkflow';
import EventLiveIcon from '../icons/EventLiveIcon.vue';

defineOptions({ name: 'EventCardPills' });
defineSlots<{ selection?(): unknown }>();

const props = defineProps<{
  pills: Pick<
    EventCardPillsSlot,
    'event' | 'tracking' | 'ongoing' | 'kind' | 'stage' | 'status' | 'online' | 'removed'
  >;
}>();
const { uiLocale } = useUiLocale();
const kindIcon = computed(() => {
  const key = props.pills.event.facts.kind;
  return key && Object.hasOwn(eventKindIcons, key) ? eventKindIcons[key as keyof typeof eventKindIcons] : CircleHelp;
});
const ongoingLabel = computed(() => eventsText('ongoing', uiLocale.value));
const labels = computed(() => {
  const { kind, stage, status, online, removed, tracking } = props.pills;
  const locale = uiLocale.value;
  return [
    { key: 'kind', label: kind },
    { key: 'stage', label: tracking?.stage === ocharoFavoritesStage ? '' : stage },
    { key: 'status', label: status },
    { key: 'online', label: online ? EventsLabels.attendance('online', locale) : '' },
    { key: 'removed', label: removed ? eventsText('sourceStateGone', locale) : '' },
  ].filter(({ label }) => label);
});
</script>

<template>
  <div class="flex min-w-0 items-start gap-1.5">
    <slot name="selection" />
    <div
      v-if="pills.ongoing || labels.length"
      class="flex max-w-[10.5rem] flex-wrap items-center gap-1.5"
      data-test="event-pills"
    >
      <Tooltip v-if="pills.ongoing">
        <span
          class="inline-flex size-(--event-card-pill-height) shrink-0 items-center justify-center text-emerald-300"
          role="img"
          :aria-label="ongoingLabel"
          data-test="event-ongoing-badge"
        >
          <EventLiveIcon class="size-full" />
        </span>
        <template #content>{{ ongoingLabel }}</template>
      </Tooltip>
      <InertPill
        v-for="{ key, label } in labels"
        :key="key"
        :variant="InertPillVariant.Quiet"
        :blur="SurfaceBlur.Md"
        :class="['bg-black/60 text-white', key === 'kind' && 'ps-[7.5px]']"
        is-shrinkable
        :data-test="`event-${key}`"
      >
        <template v-if="key === 'kind'" #leading>
          <Icon :icon="kindIcon" :size="14" />
        </template>
        {{ label.toLocaleLowerCase(uiLocale) }}
      </InertPill>
    </div>
  </div>
</template>
