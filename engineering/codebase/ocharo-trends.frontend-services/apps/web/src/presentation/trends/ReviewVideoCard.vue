<script setup lang="ts">
import { computed } from 'vue';
import { ArrowUpRight } from 'lucide-vue-next';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card, InertPill } from '@wod-sdk-beta/fe/presentation/display';
import {
  SelectPicker,
  SelectPickerContent,
  SelectPickerItem,
  SelectPickerTrigger,
  SelectPickerValue,
  TextAreaInput,
} from '@wod-sdk-beta/fe/presentation/forms';

import { ReviewExtensions } from '../../domain/trends/extensions/ReviewExtensions';
import { VideoExtensions } from '../../domain/trends/extensions/VideoExtensions';
import {
  NoteMaxLength,
  ReviewStatus,
  ReviewStatusLabels,
  type ReviewDraft,
  type TrendVideo,
  type VideoReview,
} from '../../domain/trends/Trends';

/** Renders one video of the review board with its review form. */
defineOptions({ name: 'ReviewVideoCard' });

const props = defineProps<{
  video: TrendVideo;
  draft?: ReviewDraft;
  canEdit: boolean;
  isSaving: boolean;
  /** Keeps the form and its text but refuses a save, as while signed out. */
  isSaveBlocked: boolean;
}>();
const emit = defineEmits<{
  edit: [patch: Partial<VideoReview>];
  save: [];
  takeSavedNote: [];
}>();

const review = computed(() => ReviewExtensions.merge(props.video, props.draft));
const changed = computed(() => ReviewExtensions.isChanged(props.video, props.draft));
const hasNewerNote = computed(() => !!props.draft && ReviewExtensions.overwritesNote(props.video, props.draft));
const byline = computed(() => VideoExtensions.byline(props.video));
const savedNoteLabel = computed(() =>
  props.video.reviewer?.name ? `Saved note from ${props.video.reviewer.name}` : 'Saved note',
);

function submit() {
  if (changed.value && !props.isSaving && !props.isSaveBlocked) emit('save');
}
</script>

<template>
  <li class="min-w-0" v-bind="{ 'data-video-id': video.id }">
    <Card radius="2xl" padding="xl" class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,0.9fr)]">
      <div class="flex min-w-0 flex-col gap-2">
        <p class="text-xs text-muted-foreground">{{ byline }}</p>
        <h2 class="text-base font-semibold leading-snug">
          <a
            :href="video.url"
            class="inline-flex items-baseline gap-1.5 underline-offset-4 hover:text-primary hover:underline"
            target="_blank"
            rel="noopener noreferrer"
          >
            {{ video.title }} <ArrowUpRight aria-hidden="true" :size="16" class="shrink-0" />
          </a>
        </h2>
        <ul v-if="video.tags?.length" class="flex list-none flex-wrap gap-1.5" aria-label="Tags">
          <li v-for="tag in video.tags" :key="tag">
            <InertPill size="sm">{{ tag }}</InertPill>
          </li>
        </ul>
        <InertPill v-if="changed" variant="warning" size="sm" class="w-fit">Unsaved</InertPill>
      </div>
      <form
        v-if="canEdit"
        class="grid items-end gap-2 sm:grid-cols-[10rem_minmax(0,1fr)_auto]"
        @submit.prevent="submit"
      >
        <div class="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
          <span aria-hidden="true">Status</span>
          <SelectPicker
            :model-value="review.status"
            :is-disabled="isSaving"
            @update:model-value="(status) => status && emit('edit', { status })"
          >
            <SelectPickerTrigger v-bind="{ 'aria-label': `Status for ${video.title}`, 'data-review-status': '' }">
              <SelectPickerValue />
            </SelectPickerTrigger>
            <SelectPickerContent>
              <SelectPickerItem
                v-for="status in ReviewStatus"
                :key="status"
                :item-key="status"
                :label="ReviewStatusLabels[status]"
              />
            </SelectPickerContent>
          </SelectPicker>
        </div>
        <label class="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
          Note
          <TextAreaInput
            :model-value="review.note"
            :rows="2"
            :maxlength="NoteMaxLength"
            :is-disabled="isSaving"
            :aria-label="`Note for ${video.title}`"
            @update:model-value="(note) => emit('edit', { note })"
            @keydown.ctrl.enter.prevent="submit"
            @keydown.meta.enter.prevent="submit"
          />
        </label>
        <Button type="submit" tone="primary" :is-loading="isSaving" :is-disabled="!changed || isSaveBlocked">
          Save
        </Button>
        <div v-if="hasNewerNote" class="flex flex-wrap items-center gap-2 text-sm sm:col-span-3">
          <p class="min-w-0 break-words text-muted-foreground">{{ savedNoteLabel }}: {{ video.note || 'empty' }}</p>
          <Button variant="outline" tone="neutral" size="sm" :is-disabled="isSaving" @click="emit('takeSavedNote')">
            Use saved note
          </Button>
        </div>
      </form>
      <div v-else class="flex min-w-0 flex-col items-start gap-2">
        <InertPill variant="brand" size="sm">{{ ReviewStatusLabels[video.status] }}</InertPill>
        <p v-if="video.note" class="break-words text-sm">{{ video.note }}</p>
      </div>
    </Card>
  </li>
</template>
