<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { ArrowUpRight, Film } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card, EmptyState, InertPill } from '@wod-sdk-beta/fe/presentation/display';
import {
  SearchInput,
  SelectPicker,
  SelectPickerContent,
  SelectPickerItem,
  SelectPickerTrigger,
  SelectPickerValue,
} from '@wod-sdk-beta/fe/presentation/forms';

import { useGuideFilters, useGuides } from '../../../application/trends';
import { GuideExtensions } from '../../../domain/trends/extensions/GuideExtensions';
import { GuideKind, GuideKindLabels } from '../../../domain/trends/Trends';

/** Renders the published guides with their search. */
defineOptions({ name: 'GuidesPage' });

const route = useRoute();
const { guides, loading, unavailable, refreshing, refresh, storyboardImageUrl } = useGuides();
const { query, kind } = useGuideFilters();
const filtered = computed(() => GuideExtensions.filter(guides.value, query.value, kind.value));
</script>

<template>
  <section class="flex flex-col gap-3 sm:gap-6 xl:gap-8">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="sr-only">Trends</h1>
      <p class="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
        Explore video formats, camera moves and transitions with original examples.
      </p>
      <Button variant="outline" tone="neutral" :is-loading="refreshing" @click="refresh">Refresh</Button>
    </header>
    <p v-if="loading" role="status" class="py-10 text-center text-sm text-muted-foreground">Loading guides…</p>
    <EmptyState v-else-if="unavailable" title="The guides are not available." />
    <EmptyState v-else-if="!guides.length" title="No published guides yet">
      <template #icon><Icon :icon="Film" :size="28" /></template>
    </EmptyState>
    <template v-else>
      <Card radius="2xl" padding="xl" class="grid gap-3 md:grid-cols-[minmax(0,1fr)_12rem]">
        <label class="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
          Search guides
          <SearchInput v-model="query" aria-label="Search guides" placeholder="Search by title or technique" />
        </label>
        <div class="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
          <span aria-hidden="true">Type</span>
          <SelectPicker :model-value="kind" @update:model-value="(value) => (kind = value ?? '')">
            <SelectPickerTrigger v-bind="{ 'aria-label': 'Type' }"><SelectPickerValue /></SelectPickerTrigger>
            <SelectPickerContent>
              <SelectPickerItem item-key="" label="All guides" />
              <SelectPickerItem
                v-for="option in GuideKind"
                :key="option"
                :item-key="option"
                :label="GuideKindLabels[option]"
              />
            </SelectPickerContent>
          </SelectPicker>
        </div>
      </Card>
      <ul v-if="filtered.length" class="grid list-none gap-3 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3 xl:gap-8">
        <li v-for="guide in filtered" :key="guide.slug">
          <Card radius="2xl" padding="xl" class="flex h-full flex-col items-start gap-3">
            <InertPill variant="brand" size="sm" class="capitalize">{{ guide.kind }}</InertPill>
            <RouterLink
              :to="{ name: 'guide', params: { slug: guide.slug }, query: route.query }"
              class="flex w-full items-start justify-between gap-2 hover:text-primary"
            >
              <h2 class="text-lg font-semibold">{{ guide.title }}</h2>
              <ArrowUpRight aria-hidden="true" :size="19" class="shrink-0" />
            </RouterLink>
            <p class="text-sm leading-relaxed text-muted-foreground">{{ guide.summary }}</p>
            <ul
              v-if="guide.storyboard.length"
              class="mt-auto grid w-full list-none grid-cols-4 gap-1.5"
              aria-label="Storyboard preview"
            >
              <li v-for="frame in guide.storyboard.slice(0, 4)" :key="frame.image">
                <img
                  :src="storyboardImageUrl(frame)"
                  :alt="frame.caption"
                  loading="lazy"
                  width="270"
                  height="480"
                  class="block aspect-[9/16] h-auto w-full rounded-lg border border-border bg-artwork-paper object-contain"
                />
              </li>
            </ul>
          </Card>
        </li>
      </ul>
      <EmptyState v-else title="No guides match those filters." />
    </template>
  </section>
</template>
