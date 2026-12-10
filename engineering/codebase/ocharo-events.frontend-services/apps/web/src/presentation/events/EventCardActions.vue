<script setup lang="ts">
import { computed } from 'vue';
import { Flag, Star } from 'lucide-vue-next';
import { Button } from '@wow-two-beta/fe/presentation/actions';
import type { TrackingModel } from '@wow-two-beta/fe-events/contracts';

import { useUiLocale } from '@/application/shared/UseUiLocale';
import { eventFavorite } from '@/domain/events/EventFavorite';
import EventShareIcon from './EventShareIcon.vue';

/**
 * The high-priority mark, Telegram forward link and Favorites star sit above the feed card's stretched link.
 *
 * The star moves an event between Favorites and the default stage. It shows to people who may track.
 */
defineOptions({ name: 'EventCardActions' });
const props = defineProps<{
  /** The organization's tracking of the event; `null` while it has none. */
  tracking: TrackingModel | null;
  /** Whether the tracking's priority is high: the mark the slot would otherwise drop. */
  highPriority: boolean;
  /** Whether a stage write is running in the feed. */
  pending: boolean;
  /** Whether the person may write tracking (`events:track`). */
  canTrack: boolean;
  /** The workflow's default stage, which an untracked event reads as. */
  defaultStage: string;
  forwardHref?: string | undefined;
}>();
const emit = defineEmits<{
  /** Asks the feed to move the event to the stage. */
  track: [stage: string];
}>();
const { t } = useUiLocale();

const favorite = computed(() => eventFavorite(props.tracking, props.defaultStage));
const favoriteLabel = computed(() => {
  if (favorite.value.next === null) return t('In favorites');
  return favorite.value.saved ? t('Remove from favorites') : t('Add to favorites');
});
const favoriteListeners = computed(() => {
  const next = favorite.value.next;
  return next === null ? {} : { click: () => emit('track', next) };
});
</script>

<template>
  <span
    v-if="highPriority"
    role="img"
    :aria-label="t('High priority')"
    :title="t('High priority')"
    class="inline-flex size-(--event-card-pill-height) items-center justify-center rounded-full border border-white/20 bg-black/35 text-white backdrop-blur-md"
    data-test="event-priority"
  >
    <Flag :size="16" aria-hidden="true" />
  </span>
  <Button
    v-if="forwardHref"
    as-child
    variant="glass-surface"
    tone="neutral"
    size="xs"
    shape="circle"
    class="event-card-action"
  >
    <a
      :href="forwardHref"
      target="_blank"
      rel="noopener noreferrer"
      :aria-label="t('Forward to Telegram')"
      :title="t('Forward to Telegram')"
      data-test="event-share"
      @click.stop
    >
      <EventShareIcon />
    </a>
  </Button>
  <Button
    v-if="canTrack"
    variant="glass-surface"
    tone="neutral"
    size="xs"
    shape="circle"
    class="event-card-action group/favorite"
    :class="{ 'cursor-default': favorite.next === null }"
    :aria-label="favoriteLabel"
    :aria-pressed="favorite.saved"
    :aria-disabled="favorite.next === null ? true : undefined"
    :is-disabled="pending"
    :data-saved="favorite.saved"
    data-test="event-favorite"
    v-on="favoriteListeners"
  >
    <Star
      :size="18"
      :class="{
        'fill-current text-white opacity-90 group-hover/favorite:opacity-100 group-active/favorite:opacity-100':
          favorite.saved,
      }"
      aria-hidden="true"
    />
  </Button>
</template>
