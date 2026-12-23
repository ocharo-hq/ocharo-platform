<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card, EmptyState } from '@wod-sdk-beta/fe/presentation/display';
import { Alert } from '@wod-sdk-beta/fe/presentation/feedback';
import {
  SearchInput,
  SelectPicker,
  SelectPickerContent,
  SelectPickerItem,
  SelectPickerTrigger,
  SelectPickerValue,
} from '@wod-sdk-beta/fe/presentation/forms';
import { Pagination } from '@wod-sdk-beta/fe/presentation/nav';
import { AlertModal, AlertModalContent, ModalDescription, ModalTitle } from '@wod-sdk-beta/fe/presentation/overlays';

import { BoardState, useReviewSession, useVideoReviews } from '../../../application/trends';
import { VideoExtensions } from '../../../domain/trends/extensions/VideoExtensions';
import {
  ReviewStatus,
  ReviewStatusLabels,
  VideoFormat,
  VideoFormatLabels,
  type TrendVideo,
} from '../../../domain/trends/Trends';
import ReviewVideoCard from '../ReviewVideoCard.vue';

/** Renders the review board: counts, filters, the videos and the question before a newer note is replaced. */
defineOptions({ name: 'ReviewPage' });

/** @internal The videos on one page. */
const PageSize = 24;

const { signInHref, reconnect } = useReviewSession();
const board = useVideoReviews();
const { videos, state, refreshing, drafts, saving, cleared, canEdit, needsSignIn } = board;

const list = useTemplateRef<HTMLUListElement>('list');
const query = ref('');
const status = ref<ReviewStatus | ''>('');
const format = ref<VideoFormat | ''>('');
const page = ref(1);
const conflicts = shallowRef<{ saved: TrendVideo; answer: (overwrite: boolean) => void }[]>([]);
let left = false;

const counts = computed(() => VideoExtensions.countByStatus(videos.value));
const totals = computed(() => [
  { label: 'Indexed', value: videos.value.length },
  { label: 'Unreviewed', value: counts.value.unreviewed },
  { label: 'Useful', value: counts.value.useful, of: '/ 1,000' },
  { label: 'Skipped', value: counts.value.skipped },
]);
const filtered = computed(() =>
  VideoExtensions.filter(videos.value, { query: query.value, status: status.value, format: format.value }),
);
const lastPage = computed(() => Math.max(1, Math.ceil(filtered.value.length / PageSize)));
const shown = computed(() => filtered.value.slice((page.value - 1) * PageSize, page.value * PageSize));
const conflict = computed(() => conflicts.value[0]);

watch([query, status, format], () => {
  page.value = 1;
});
watch(lastPage, (value) => {
  page.value = Math.min(page.value, value);
});
// A question shows a saved note, so it goes with the session it was asked in and with the board.
watch([needsSignIn, cleared], dropConflicts);
onBeforeUnmount(() => {
  left = true;
  dropConflicts();
});

/** Answers every question with a no, so each draft stays and no saved note is left on screen. */
function dropConflicts() {
  const open = conflicts.value;
  conflicts.value = [];
  open.forEach(({ answer }) => answer(false));
}

/** Asks whether to replace the newer note; a page already left keeps the draft. */
function confirmOverwrite(saved: TrendVideo): Promise<boolean> {
  if (left) return Promise.resolve(false);
  return new Promise((answer) => {
    conflicts.value = [...conflicts.value, { saved, answer }];
  });
}

/** Answers the open question and moves to the next one. */
function answerConflict(overwrite: boolean) {
  const [first, ...rest] = conflicts.value;
  conflicts.value = rest;
  first?.answer(overwrite);
}

function cardOf(id: string): HTMLElement | undefined {
  return [...(list.value?.querySelectorAll<HTMLElement>('[data-video-id]') ?? [])].find(
    (card) => card.dataset.videoId === id,
  );
}

/** Saves the review, then moves the keyboard to the next video unless the person has moved elsewhere. */
async function save(id: string) {
  const card = cardOf(id);
  const order = filtered.value.map((video) => video.id);
  if ((await board.save(id, confirmOverwrite)) !== 'saved' || left) return;
  const active = document.activeElement;
  if (active && active !== document.body && !card?.contains(active)) return;
  const next = order
    .slice(order.indexOf(id) + 1)
    .find((candidate) => filtered.value.some((video) => video.id === candidate));
  if (!next) return;
  page.value = Math.floor(filtered.value.findIndex((video) => video.id === next) / PageSize) + 1;
  await nextTick();
  const target = cardOf(next);
  (target?.querySelector<HTMLElement>('[data-review-status]') ?? target?.querySelector('a'))?.focus();
}
</script>

<template>
  <section class="flex flex-col gap-3 sm:gap-6 xl:gap-8">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="sr-only">Review</h1>
      <p class="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
        Review original videos and keep the references that can be reused.
      </p>
      <Button variant="outline" tone="neutral" :is-loading="refreshing" @click="board.load">Refresh</Button>
    </header>
    <p v-if="state === BoardState.Loading" role="status" class="py-10 text-center text-sm text-muted-foreground">
      Loading the review board…
    </p>
    <EmptyState v-else-if="state === BoardState.SignedOut" title="Sign in to review videos">
      <template #actions>
        <Button as-child tone="primary"><a :href="signInHref">Sign in</a></Button>
      </template>
    </EmptyState>
    <EmptyState
      v-else-if="state === BoardState.Forbidden"
      title="Your account does not have access to the review board."
    />
    <EmptyState v-else-if="state === BoardState.Unavailable" title="The review board is not available." />
    <template v-else>
      <Alert
        v-if="needsSignIn"
        severity="warning"
        title="Sign in again to save your review"
        description="Your unsaved changes stay in this tab."
      >
        <template #actions>
          <Button as-child variant="outline" tone="neutral">
            <a :href="signInHref" target="_blank" rel="noopener">Sign in</a>
          </Button>
          <Button variant="outline" tone="neutral" @click="reconnect">Check connection</Button>
        </template>
      </Alert>
      <dl class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card v-for="total in totals" :key="total.label" radius="2xl" padding="xl">
          <dt class="text-sm text-muted-foreground">{{ total.label }}</dt>
          <dd class="text-2xl font-semibold tabular-nums">
            {{ total.value }}
            <small v-if="total.of" class="text-xs font-normal text-muted-foreground">{{ total.of }}</small>
          </dd>
        </Card>
      </dl>
      <Card
        radius="2xl"
        padding="xl"
        class="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(9rem,12rem)_minmax(9rem,12rem)]"
      >
        <label class="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
          Search videos
          <SearchInput v-model="query" aria-label="Search videos" placeholder="Search by title, creator, tag or note" />
        </label>
        <div class="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
          <span aria-hidden="true">Status</span>
          <SelectPicker :model-value="status" @update:model-value="(value) => (status = value ?? '')">
            <SelectPickerTrigger v-bind="{ 'aria-label': 'Status' }"><SelectPickerValue /></SelectPickerTrigger>
            <SelectPickerContent>
              <SelectPickerItem item-key="" label="All statuses" />
              <SelectPickerItem
                v-for="option in ReviewStatus"
                :key="option"
                :item-key="option"
                :label="ReviewStatusLabels[option]"
              />
            </SelectPickerContent>
          </SelectPicker>
        </div>
        <div class="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
          <span aria-hidden="true">Format</span>
          <SelectPicker :model-value="format" @update:model-value="(value) => (format = value ?? '')">
            <SelectPickerTrigger v-bind="{ 'aria-label': 'Format' }"><SelectPickerValue /></SelectPickerTrigger>
            <SelectPickerContent>
              <SelectPickerItem item-key="" label="All formats" />
              <SelectPickerItem
                v-for="option in VideoFormat"
                :key="option"
                :item-key="option"
                :label="VideoFormatLabels[option]"
              />
            </SelectPickerContent>
          </SelectPicker>
        </div>
      </Card>
      <p role="status" class="text-sm text-muted-foreground">
        {{ filtered.length }} {{ filtered.length === 1 ? 'video' : 'videos' }}
      </p>
      <ul v-if="shown.length" ref="list" class="flex list-none flex-col gap-3 sm:gap-6 xl:gap-8">
        <ReviewVideoCard
          v-for="video in shown"
          :key="video.id"
          :video="video"
          :draft="drafts.get(video.id)"
          :can-edit="canEdit"
          :is-saving="saving.has(video.id)"
          :is-save-blocked="needsSignIn"
          @edit="(patch) => board.edit(video.id, patch)"
          @take-saved-note="board.takeSavedNote(video.id)"
          @save="save(video.id)"
        />
      </ul>
      <EmptyState v-else title="No videos match those filters." />
      <Pagination
        v-if="lastPage > 1"
        :total="lastPage"
        :page="page"
        v-bind="{ 'aria-label': 'Review pages' }"
        class="self-center"
        @update:page="(value) => (page = value)"
      />
    </template>
    <AlertModal :open="!!conflict" @update:open="(open) => open || answerConflict(false)">
      <AlertModalContent v-if="conflict">
        <ModalTitle class="text-lg font-semibold">Overwrite the newer note?</ModalTitle>
        <ModalDescription class="mt-3 break-words leading-7 text-muted-foreground">
          {{ conflict.saved.reviewer?.name || 'Someone' }} saved “{{ conflict.saved.title }}” while you were editing.
          Their note: {{ conflict.saved.note || 'empty' }}
        </ModalDescription>
        <div class="mt-6 flex justify-end gap-3">
          <Button variant="outline" tone="neutral" autofocus @click="answerConflict(false)">Cancel</Button>
          <Button tone="danger" @click="answerConflict(true)">Overwrite</Button>
        </div>
      </AlertModalContent>
    </AlertModal>
  </section>
</template>
