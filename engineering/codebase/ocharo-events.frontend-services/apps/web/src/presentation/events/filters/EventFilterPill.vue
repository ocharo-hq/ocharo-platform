<script setup lang="ts">
import { computed } from 'vue';
import { CircleHelp } from 'lucide-vue-next';
import { PointerType, usePointerType } from '@wod-sdk-beta/fe/foundation/device';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { CoarseHitArea } from '@wod-sdk-beta/fe/foundation/styles';
import { ToggleInput } from '@wod-sdk-beta/fe/presentation/forms';
import { Tooltip } from '@wod-sdk-beta/fe/presentation/overlays';

import { useEventCountLine } from '@/application/events/hooks/UseEventCountLine';
import { pillHintFadeDuration, pillHintOpenDelay } from '@/domain/events/constants/EventPillHints';
import type { EventPillOption } from '@/domain/events/models/EventPillOption';

import EventPillHintContent from './EventPillHintContent.vue';

/** A filter toggle with its label, description and count in a hover and focus tooltip. */
defineOptions({ name: 'EventFilterPill' });
const props = defineProps<{
  option: EventPillOption;
  /** Whether the option is not chosen and holds no events (its count is exactly `0`), so the pill reads muted. */
  isEmpty: boolean;
}>();
defineSlots<{ tooltip?(): unknown }>();
/** The event count in the icon button's accessible name. */
const countLine = useEventCountLine(() => props.option.count);
/** A tapped pill keeps focus, and so its card: below the pill it covers no notice above the filters. */
const pointer = usePointerType();
const hintPlacement = computed(() => (pointer.value === PointerType.Coarse ? 'bottom' : 'top'));
</script>

<template>
  <Tooltip :placement="hintPlacement" :open-delay="pillHintOpenDelay" :fade-duration="pillHintFadeDuration">
    <ToggleInput
      :value="option.value"
      :aria-label="countLine ? `${option.label}, ${countLine}` : option.label"
      :data-empty="isEmpty ? '' : undefined"
      variant="soft"
      tone="primary"
      class="relative size-8 shrink-0 rounded-full bg-muted/60 p-0 text-muted-foreground [--coarse-hit-gap-x:calc(0.25rem+2px)] data-[empty]:opacity-60 phone:size-10 pointer-coarse:size-10"
      :class="CoarseHitArea.After"
    >
      <Icon :icon="option.icon ?? CircleHelp" :size="22" />
    </ToggleInput>
    <template #content>
      <slot name="tooltip"><EventPillHintContent :option="option" /></slot>
    </template>
  </Tooltip>
</template>
