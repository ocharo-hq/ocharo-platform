<script setup lang="ts">
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';

import { useEventCountLine } from '@/application/events/hooks/UseEventCountLine';
import type { EventPillOption } from '@/domain/events/models/EventPillOption';

defineOptions({ name: 'EventPillHintContent' });
const props = defineProps<{ option: Pick<EventPillOption, 'label' | 'count' | 'hint' | 'icon'> }>();
const countLine = useEventCountLine(() => props.option.count);
</script>

<template>
  <div class="grid w-64 max-w-[calc(100vw-3rem)] gap-1.5" data-test="pill-hint">
    <img
      v-if="option.hint?.imageSrc"
      :src="option.hint.imageSrc"
      :alt="option.hint.imageAlt ?? ''"
      class="aspect-video w-full rounded-md object-cover"
    />
    <div
      v-else-if="option.icon"
      aria-hidden="true"
      class="grid aspect-video place-items-center rounded-md border border-border bg-muted/60 text-muted-foreground"
      data-test="pill-hint-icon"
    >
      <Icon :icon="option.icon" :size="24" />
    </div>
    <span class="text-sm font-semibold" data-test="pill-hint-label">{{ option.label }}</span>
    <span v-if="option.hint" class="text-xs leading-snug" data-test="pill-hint-description">
      {{ option.hint.description }}
    </span>
    <span v-if="countLine" class="text-xs tabular-nums text-muted-foreground" data-test="pill-hint-count">
      {{ countLine }}
    </span>
  </div>
</template>
