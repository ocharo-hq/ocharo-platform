<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue';
import { useLocaleFormatters } from '@wow-two-beta/fe/foundation/i18n';
import { useResizeObserver } from '@wow-two-beta/fe/foundation/observers';

const props = defineProps<{ labels: readonly string[]; placeholder: string }>();
defineSlots<{
  pill?(props: { index: number }): unknown;
}>();
const formatters = useLocaleFormatters();
const strip = useTemplateRef<HTMLSpanElement>('strip');
const probe = useTemplateRef<HTMLSpanElement>('probe');
const fit = ref<number | null>(null);
const visible = computed(() => props.labels.slice(0, fit.value ?? props.labels.length));
const hidden = computed(() => props.labels.length - visible.value.length);
const chip = 'rounded-full bg-primary-soft px-2 py-0.5 text-xs text-primary-soft-foreground';

function measure(): void {
  const available = strip.value?.getBoundingClientRect().width ?? 0;
  const row = probe.value;
  if (!row || available === 0) {
    fit.value = null;
    return;
  }

  const widths = Array.from(row.children, (child) => child.getBoundingClientRect().width);
  const summaryWidth = widths.pop() ?? 0;
  const gap = Number.parseFloat(getComputedStyle(row).columnGap) || 0;
  const total = widths.reduce((sum, width) => sum + width, 0) + gap * (widths.length - 1);
  if (total <= available + 0.5) {
    fit.value = null;
    return;
  }

  let used = summaryWidth;
  let visibleCount = 0;
  for (const width of widths) {
    used += width + gap;
    if (used > available + 0.5) break;
    visibleCount += 1;
  }
  fit.value = visibleCount;
}

useResizeObserver(strip, measure);
useResizeObserver(probe, measure);
watch(() => props.labels, measure, { flush: 'post' });
</script>

<template>
  <span ref="strip" class="relative flex min-w-0 flex-1 items-center gap-1 overflow-hidden text-start">
    <span v-if="labels.length === 0" class="truncate">{{ placeholder }}</span>
    <template v-else>
      <span
        v-for="(label, index) in visible"
        :key="index"
        :class="$slots.pill ? 'inline-flex shrink-0' : [chip, 'truncate']"
        :title="$slots.pill ? label : undefined"
        :aria-hidden="$slots.pill ? true : undefined"
        data-test="event-selected-pill"
      >
        <slot name="pill" :index="index">{{ label }}</slot>
      </span>
      <span
        v-if="hidden > 0"
        class="shrink-0 text-xs tabular-nums text-muted-foreground"
        data-test="event-selected-more"
      >
        +{{ formatters.number(hidden) }}
      </span>
      <!-- Natural widths for the overflow calculation, including space for the largest possible count. -->
      <span
        v-if="labels.length > 1"
        ref="probe"
        aria-hidden="true"
        class="pointer-events-none invisible absolute start-0 top-0 flex w-max items-center gap-1 whitespace-nowrap"
      >
        <span v-for="(label, index) in labels" :key="index" :class="$slots.pill ? 'inline-flex shrink-0' : chip">
          <slot name="pill" :index="index">{{ label }}</slot>
        </span>
        <span class="text-xs tabular-nums">+{{ formatters.number(labels.length) }}</span>
      </span>
    </template>
  </span>
</template>
