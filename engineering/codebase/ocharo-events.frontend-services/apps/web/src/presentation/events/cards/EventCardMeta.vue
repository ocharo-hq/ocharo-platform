<script setup lang="ts">
import { Calendar, MapPin } from 'lucide-vue-next';
import { eventsText } from '@wod-sdk-beta/fe-events/kit';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';

defineOptions({ name: 'EventCardMeta' });
defineProps<{
  dates: string;
  location?: string;
  finished: boolean;
}>();
const { uiLocale } = useUiLocale();
</script>

<template>
  <div class="min-w-0 space-y-1 text-[13px] leading-5" data-test="event-card-meta">
    <p class="flex min-w-0 items-start gap-1.5 text-white/80" data-test="event-dates">
      <Calendar :size="14" :stroke-width="1.8" class="mt-0.75 shrink-0 text-white/60" aria-hidden="true" />
      <span class="min-w-0">
        <span class="sr-only">{{ eventsText('date', uiLocale) + ' ' }}</span>
        <span>{{ dates }}</span>
        <span v-if="finished" class="ms-1.5 text-white/55" data-test="event-finished">{{
          eventsText('finished', uiLocale)
        }}</span>
      </span>
    </p>
    <p v-if="location" class="flex min-w-0 items-start gap-1.5 text-white/75">
      <MapPin :size="14" :stroke-width="1.8" class="mt-0.75 shrink-0 text-white/60" aria-hidden="true" />
      <span class="sr-only">{{ eventsText('where', uiLocale) + ' ' }}</span>
      <span class="line-clamp-2 min-w-0 wrap-break-word" :title="location" data-test="event-city">{{ location }}</span>
    </p>
  </div>
</template>
