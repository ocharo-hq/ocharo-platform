<script setup lang="ts">
import { computed } from 'vue';
import { BadgeCheck, Facebook, Globe, Instagram, Send } from 'lucide-vue-next';

import afisha from '@/assets/events/sources/afisha.png';
import type { EventSourceType } from '@/domain/events/models/EventSourceLinks';

const props = defineProps<{
  name: string;
  platform?: EventSourceType | undefined;
  channelOnly?: boolean;
  showInitial?: boolean;
}>();

const platforms = { website: Globe, instagram: Instagram, telegram: Send, facebook: Facebook };
const isAfisha = computed(() => /^afisha(?:\.uz)?$/i.test(props.name.trim()));
</script>

<template>
  <img
    v-if="!channelOnly && isAfisha"
    :src="afisha"
    alt=""
    class="size-5 shrink-0 rounded-full object-cover"
    data-test="event-publisher-icon"
  />
  <span
    v-else-if="!channelOnly && showInitial"
    aria-hidden="true"
    class="grid size-5 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground"
    data-test="event-publisher-initial"
  >
    {{ name.slice(0, 1).toLocaleUpperCase() }}
  </span>
  <component :is="platform ? platforms[platform] : BadgeCheck" v-else :size="15" aria-hidden="true" />
</template>
