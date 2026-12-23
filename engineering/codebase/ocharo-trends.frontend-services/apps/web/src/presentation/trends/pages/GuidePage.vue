<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { ArrowLeft, ArrowUpRight } from 'lucide-vue-next';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card, EmptyState, InertPill } from '@wod-sdk-beta/fe/presentation/display';

import { useGuides } from '../../../application/trends';
import { GuideExtensions } from '../../../domain/trends/extensions/GuideExtensions';

/** Renders one guide: its storyboard, its movement and its examples. */
defineOptions({ name: 'GuidePage' });

const props = defineProps<{ slug: string }>();
const route = useRoute();
const { guides, loading, unavailable, refreshing, refresh, storyboardImageUrl } = useGuides();
const guide = computed(() => guides.value.find(({ slug }) => slug === props.slug));
</script>

<template>
  <article class="flex max-w-3xl flex-col gap-3 sm:gap-6 xl:gap-8">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <Button as-child variant="link" tone="neutral">
        <RouterLink :to="{ name: 'guides', query: route.query }">
          <ArrowLeft aria-hidden="true" :size="16" /> All guides
        </RouterLink>
      </Button>
      <Button variant="outline" tone="neutral" :is-loading="refreshing" @click="refresh">Refresh</Button>
    </div>
    <p v-if="loading" role="status" class="py-10 text-center text-sm text-muted-foreground">Loading guide…</p>
    <EmptyState v-else-if="unavailable" title="This guide is not available." />
    <EmptyState v-else-if="!guide" title="Guide unavailable" />
    <template v-else>
      <header class="flex flex-col items-start gap-2">
        <InertPill variant="brand" size="sm" class="capitalize">{{ guide.kind }}</InertPill>
        <h1 class="font-editorial text-4xl font-normal tracking-tight sm:text-5xl">{{ guide.title }}</h1>
        <p class="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">{{ guide.summary }}</p>
      </header>
      <Card v-if="guide.storyboard.length" radius="2xl" padding="xl">
        <h2 class="text-lg font-semibold">Storyboard</h2>
        <ol class="mt-3 grid list-none grid-cols-2 gap-3 sm:grid-cols-4">
          <li v-for="(frame, index) in guide.storyboard" :key="frame.image" class="flex flex-col gap-1.5">
            <img
              :src="storyboardImageUrl(frame)"
              :alt="frame.caption"
              loading="lazy"
              width="270"
              height="480"
              class="block aspect-[9/16] h-auto w-full rounded-lg border border-border bg-artwork-paper object-contain"
            />
            <span class="text-xs leading-snug text-muted-foreground">{{ index + 1 }} · {{ frame.caption }}</span>
          </li>
        </ol>
      </Card>
      <Card v-if="guide.steps.length" radius="2xl" padding="xl">
        <h2 class="text-lg font-semibold">How it moves</h2>
        <ol class="mt-3 list-decimal space-y-3 pl-6 leading-relaxed">
          <li v-for="(step, index) in guide.steps" :key="index">{{ step }}</li>
        </ol>
      </Card>
      <Card v-if="guide.examples.length" radius="2xl" padding="xl">
        <h2 class="text-lg font-semibold">Examples</h2>
        <ul class="mt-3 list-none space-y-3">
          <li v-for="(example, index) in guide.examples" :key="index">
            <a
              :href="GuideExtensions.exampleLink(example)"
              class="inline-flex items-baseline gap-1.5 font-medium underline-offset-4 hover:text-primary hover:underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              {{ example.title }}
              <span v-if="example.startSeconds != null">at {{ GuideExtensions.timeLabel(example.startSeconds) }}</span>
              <ArrowUpRight aria-hidden="true" :size="16" class="shrink-0" />
            </a>
          </li>
        </ul>
      </Card>
    </template>
  </article>
</template>
