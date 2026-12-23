<script setup lang="ts">
import { computed, useTemplateRef } from 'vue';
import { LoadMoreButton, RefreshButton } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { SkeletonStateGroup } from '@wod-sdk-beta/fe/presentation/feedback';
import { useRefresh } from '@wod-sdk-beta/fe/query';
import { ReleaseAction, useProductReleases } from '../../application/releases/UseProductReleases';
import { useReleaseAccess } from '../../application/releases/UseReleaseAccess';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import ContentSkeleton from '../common/ContentSkeleton.vue';
import ResultEmpty from '../common/ResultEmpty.vue';
import { useFocusReturn } from '../common/UseFocusReturn';
import ReleaseHistoryItem from './components/ReleaseHistoryItem.vue';
import ReleaseLiveCard from './components/ReleaseLiveCard.vue';
import ReleasePublishCard from './components/ReleasePublishCard.vue';
import ReleaseReturnModal from './components/ReleaseReturnModal.vue';

/** Renders what the public sites show, what a publish would change, and every release made. */
defineOptions({ name: 'ReleasesPage' });
const { t } = useUiLocale();
const { publishBlock, isOffered } = useReleaseAccess();
const rows = useTemplateRef<HTMLElement>('rows');
const historyHeading = useTemplateRef<HTMLHeadingElement>('historyHeading');
const {
  live,
  withdrawn,
  waiting,
  isKnown,
  loading,
  loader,
  releases,
  rowAttrs,
  historyLoaded,
  historyFailed,
  sourceRevision,
  running,
  read,
  publish,
  withdraw,
  returning,
  openReturn,
  closeReturn,
  activate,
} = useProductReleases(rows);
const { refresh, refreshing } = useRefresh(read);
const isHeld = computed(() => running.value !== null || refreshing.value);
// The dialog that put a release back closes while the button that opened it is held.
useFocusReturn(
  () => running.value === ReleaseAction.Activate,
  () => historyHeading.value,
);
</script>

<template>
  <section>
    <!-- The top bar names the page (developer, 2026-11-21): the heading stays for screen readers only. -->
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 class="sr-only">{{ t('Releases') }}</h1>
        <p class="max-w-2xl text-sm text-muted-foreground">
          {{ t('A save stays here until somebody publishes it. The Blog and Marketing read the live release.') }}
        </p>
        <p v-if="publishBlock" class="release-block mt-1 max-w-2xl text-sm font-medium">{{ publishBlock }}</p>
      </div>
      <RefreshButton
        size="md"
        class="min-h-11"
        :is-refreshing="refreshing || loading"
        :is-disabled="running !== null"
        @click="refresh"
      />
    </div>
    <div class="catalogue-result-region">
      <ContentSkeleton v-if="loading" :cards="2" :label="t('Loading releases')" />
      <ResultEmpty v-else-if="!isKnown" :label="t('Content unavailable')" />
      <SkeletonStateGroup
        v-else
        :is-loading="refreshing"
        :label="t('Loading releases')"
        class="grid gap-3 sm:gap-6 xl:gap-8"
      >
        <ReleaseLiveCard
          :release="live"
          :withdrawn="withdrawn"
          :can-withdraw="isOffered"
          :is-blocked="!!publishBlock"
          :is-withdrawing="running === ReleaseAction.Withdraw"
          :is-disabled="isHeld"
          :withdraw="withdraw"
        />
        <ReleasePublishCard
          :changes="waiting"
          :can-publish="isOffered"
          :is-blocked="!!publishBlock"
          :is-publishing="running === ReleaseAction.Publish"
          :is-disabled="isHeld"
          :publish="publish"
        />
        <Card v-bind="{ role: 'region', 'aria-labelledby': 'release-history-heading' }" radius="2xl" padding="xl">
          <h2
            id="release-history-heading"
            ref="historyHeading"
            tabindex="-1"
            class="rounded font-editorial text-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {{ t('History') }}
          </h2>
          <p v-if="historyFailed" class="mt-2 text-sm text-muted-foreground">{{ t('Content unavailable') }}</p>
          <p v-else-if="historyLoaded && !releases.length" class="mt-2 text-sm text-muted-foreground">
            {{ t('Nothing was published yet.') }}
          </p>
          <ol ref="rows" class="release-history mt-2 divide-y divide-border">
            <ReleaseHistoryItem
              v-for="(release, index) in releases"
              :key="release.id"
              v-bind="rowAttrs(index)"
              :release="release"
              :source="sourceRevision(release)"
              :can-return="isOffered"
              :is-disabled="isHeld || !!publishBlock"
              @return="openReturn(release)"
            />
          </ol>
          <LoadMoreButton v-if="releases.length" :loader="loader" :label="t('Show more')" />
        </Card>
      </SkeletonStateGroup>
    </div>
    <ReleaseReturnModal
      v-if="returning"
      :returning="returning"
      :block="publishBlock"
      :is-activating="running === ReleaseAction.Activate"
      :is-disabled="isHeld"
      :activate="activate"
      @close="closeReturn"
    />
  </section>
</template>
