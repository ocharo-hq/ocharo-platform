<script setup lang="ts">
import { computed } from 'vue';
import { CircleHelp } from 'lucide-vue-next';
import { interpolate, useLocaleFormatters } from '@wow-two-beta/fe/foundation/i18n';
import { Icon } from '@wow-two-beta/fe/foundation/icons';
import { ToggleInput } from '@wow-two-beta/fe/presentation/forms';
import { Tooltip } from '@wow-two-beta/fe/presentation/overlays';

import { useUiLocale } from '@/application/shared/UseUiLocale';
import { pillHintFadeDuration, pillHintOpenDelay } from '@/domain/events/EventPillHints';
import type { EventPillOption } from '@/domain/events/EventPillOption';

import EventPillHintContent from './EventPillHintContent.vue';

/** A filter toggle with its label, description and count in a hover and focus tooltip. */
defineOptions({ name: 'EventFilterPill' });
const props = defineProps<{
  option: EventPillOption;
  /** Whether the option is not chosen and holds no events (its count is exactly `0`), so the pill reads muted. */
  isEmpty: boolean;
}>();
defineSlots<{ tooltip?(): unknown }>();
const { t } = useUiLocale();
const formatters = useLocaleFormatters();

/** The event count in the icon button's accessible name. */
const countLine = computed(() =>
  props.option.count === undefined
    ? undefined
    : interpolate(t(formatters.value.plural(props.option.count) === 'one' ? '{count} event' : '{count} events'), {
        count: formatters.value.number(props.option.count),
      }),
);
</script>

<template>
  <Tooltip :open-delay="pillHintOpenDelay" :fade-duration="pillHintFadeDuration">
    <ToggleInput
      :value="option.value"
      :aria-label="countLine ? `${option.label}, ${countLine}` : option.label"
      :data-empty="isEmpty ? '' : undefined"
      variant="soft"
      tone="primary"
      class="size-8 shrink-0 rounded-full bg-muted/60 p-0 text-muted-foreground data-[empty]:opacity-60 phone:size-10"
    >
      <Icon :icon="option.icon ?? CircleHelp" :size="22" />
    </ToggleInput>
    <template #content>
      <slot name="tooltip"><EventPillHintContent :option="option" /></slot>
    </template>
  </Tooltip>
</template>
