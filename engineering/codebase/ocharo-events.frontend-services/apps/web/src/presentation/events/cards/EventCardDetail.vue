<script setup lang="ts">
import { computed } from 'vue';
import { ExternalLink } from 'lucide-vue-next';
import { Tooltip } from '@wod-sdk-beta/fe/presentation/overlays';
import { CoarseHitArea } from '@wod-sdk-beta/fe/foundation/styles';
import type { EventCardDetailSlot } from '@wod-sdk-beta/fe-events/kit';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { eventSourceLinks, eventSourceTypeLabels } from '@/domain/events/models/EventSourceLinks';

import EventSourcePill from './EventSourcePill.vue';

defineOptions({ name: 'EventCardDetail' });
const props = defineProps<{
  event: EventCardDetailSlot['event'];
  deadline: EventCardDetailSlot['deadline'];
}>();
const { t } = useUiLocale();
const links = computed(() => eventSourceLinks(props.event));
</script>

<template>
  <div v-if="deadline || links.length" class="flex min-w-0 items-center gap-2">
    <p
      v-if="deadline"
      class="flex min-w-0 flex-1 items-center gap-1.5 whitespace-nowrap text-[13px] leading-5"
      :class="deadline.tone === 'urgent' ? 'text-red-300' : 'text-white/75'"
      :data-tone="deadline.tone"
      data-test="event-deadline"
    >
      <span class="truncate" :title="deadline.label">{{ deadline.label }}</span>
      <span v-if="deadline.left" class="shrink-0 before:me-1.5 before:content-['·']">{{ deadline.left }}</span>
    </p>
    <!-- The vertical padding, cancelled by the margin, keeps the links' 44px touch hit area inside the scroller. -->
    <ul
      v-if="links.length"
      :aria-label="t('Sources')"
      :class="deadline ? 'max-w-1/2' : 'max-w-full'"
      class="relative z-10 -my-2 flex w-max min-w-0 items-center gap-1.5 overflow-x-auto py-2"
      data-test="event-source-links"
    >
      <li v-for="source in links" :key="source.href" class="shrink-0">
        <Tooltip :open-delay="150">
          <a
            :href="source.href"
            target="_blank"
            rel="noopener noreferrer"
            :aria-label="`${source.name} · ${t(eventSourceTypeLabels[source.type])}`"
            class="group/source relative flex items-center justify-center rounded-full text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white phone:min-h-11 phone:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            :class="CoarseHitArea.After"
            data-test="event-source-link"
          >
            <EventSourcePill
              :name="source.name"
              :platform="source.type"
              class="relative overflow-hidden phone:h-11 phone:px-2 pointer-coarse:h-11 pointer-coarse:px-2"
            >
              <span
                class="pointer-events-none absolute inset-0 grid place-items-center bg-black/75 opacity-0 group-hover/source:opacity-100 group-focus-visible/source:opacity-100 group-active/source:opacity-100 motion-safe:transition-opacity"
                aria-hidden="true"
                data-test="event-source-open-overlay"
              >
                <ExternalLink :size="15" />
              </span>
            </EventSourcePill>
          </a>
          <template #content>
            <div class="grid gap-0.5" data-test="event-source-tooltip">
              <span class="font-medium">{{ source.name }}</span>
              <span class="text-muted-foreground">{{ t(eventSourceTypeLabels[source.type]) }}</span>
            </div>
          </template>
        </Tooltip>
      </li>
    </ul>
  </div>
</template>
