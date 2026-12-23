<script setup lang="ts">
import type { EventSourceType } from '@/domain/events/models/EventSourceLinks';

import EventSourceIcon from '../icons/EventSourceIcon.vue';

withDefaults(
  defineProps<{
    name: string;
    platform?: EventSourceType | undefined;
    showInitial?: boolean;
  }>(),
  { platform: undefined, showInitial: true },
);
</script>

<template>
  <span
    class="inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-full border border-white/20 bg-black/35 text-white"
    :class="platform ? 'ps-1 pe-1.5' : 'min-w-7'"
  >
    <EventSourceIcon :name="name" :show-initial="showInitial" />
    <EventSourceIcon v-if="platform" :name="name" :platform="platform" channel-only />
    <slot />
  </span>
</template>
