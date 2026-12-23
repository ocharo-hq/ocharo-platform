<script setup lang="ts">
import { EyeOff, Star, X } from 'lucide-vue-next';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import {
  Modal,
  ModalBody,
  ModalClose,
  ModalContent,
  ModalHeader,
  ModalTitle,
  ModalTrigger,
} from '@wod-sdk-beta/fe/presentation/overlays';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import EventShareIcon from './icons/EventShareIcon.vue';

defineProps<{
  count: number;
  drafts: readonly string[];
  pending: boolean;
  canTrack: boolean;
  canHide: boolean;
  canFavorite: boolean;
}>();
const emit = defineEmits<{ clear: []; hide: []; favorite: [] }>();
const { t } = useUiLocale();
</script>

<template>
  <Card
    radius="2xl"
    class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[32px] p-2.5 sm:px-4"
    v-bind="{ 'aria-label': t('Selected event actions'), 'aria-busy': pending }"
    data-test="event-bulk-actions"
  >
    <div class="flex min-w-0 flex-1 items-center gap-1">
      <Button
        variant="ghost"
        shape="circle"
        class="size-10 shrink-0 p-0 phone:size-11 pointer-coarse:size-11"
        :aria-label="t('Clear selection')"
        :is-disabled="pending"
        data-test="clear-event-selection"
        @click="emit('clear')"
      >
        <X :size="16" aria-hidden="true" />
      </Button>
      <span role="status" aria-atomic="true" class="whitespace-nowrap text-sm font-medium tabular-nums">
        {{ t('{count} selected', { count }) }}
      </span>
    </div>
    <div class="flex flex-wrap items-center gap-1.5">
      <Button
        v-if="drafts.length === 1"
        as-child
        variant="outline"
        class="min-h-10 rounded-full phone:min-h-11 pointer-coarse:min-h-11"
      >
        <a
          :href="drafts[0]"
          target="_blank"
          rel="noopener noreferrer"
          :aria-label="t('Forward to Telegram')"
          data-test="forward-selected-events"
        >
          <EventShareIcon />
          {{ t('Forward') }}
        </a>
      </Button>
      <Modal v-else-if="drafts.length > 1">
        <ModalTrigger as-child>
          <Button
            variant="outline"
            class="min-h-10 rounded-full phone:min-h-11 pointer-coarse:min-h-11"
            data-test="forward-selected-events"
          >
            <EventShareIcon />
            {{ t('Forward') }}
          </Button>
        </ModalTrigger>
        <ModalContent phone-layout="sheet">
          <ModalClose />
          <ModalHeader>
            <ModalTitle>{{ t('Forward to Telegram') }}</ModalTitle>
          </ModalHeader>
          <ModalBody class="flex flex-col gap-2">
            <Button v-for="(draft, index) in drafts" :key="draft" as-child variant="outline">
              <a :href="draft" target="_blank" rel="noopener noreferrer">
                {{ t('Open message {number} of {total}', { number: index + 1, total: drafts.length }) }}
              </a>
            </Button>
          </ModalBody>
        </ModalContent>
      </Modal>
      <Button
        v-if="canTrack"
        variant="outline"
        class="min-h-10 rounded-full phone:min-h-11 pointer-coarse:min-h-11"
        :is-disabled="pending || !canHide"
        :title="t('Move selected events to Skipped')"
        data-test="hide-selected-events"
        @click="emit('hide')"
      >
        <EyeOff :size="16" aria-hidden="true" />
        {{ t('Hide') }}
      </Button>
      <Button
        v-if="canTrack"
        variant="outline"
        class="min-h-10 rounded-full phone:min-h-11 pointer-coarse:min-h-11"
        :is-disabled="pending || !canFavorite"
        data-test="favorite-selected-events"
        @click="emit('favorite')"
      >
        <Star :size="16" aria-hidden="true" />
        {{ t('Favorite') }}
      </Button>
    </div>
  </Card>
</template>
