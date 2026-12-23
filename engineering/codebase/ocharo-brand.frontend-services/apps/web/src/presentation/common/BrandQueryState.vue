<script setup lang="ts">
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { SkeletonState } from '@wod-sdk-beta/fe/presentation/feedback';
import { slotLabels, slots } from '../../domain/brand/BrandModels';
import IdentityFormSkeleton from './IdentityFormSkeleton.vue';

/** First-read outcomes shaped like the selected brand route's actual content. */
defineOptions({ name: 'BrandQueryState' });
defineProps<{
  state: 'loading' | 'success' | 'unavailable';
  kind: 'overview' | 'identity' | 'logos' | 'appearances' | 'connect';
}>();
const titles = {
  overview: 'Brand hub',
  identity: 'Identity',
  logos: 'Logos',
  appearances: 'Event appearances',
  connect: 'Connect',
} as const;
</script>

<template>
  <section class="space-y-6">
    <div>
      <h1 class="sr-only">{{ titles[kind] }}</h1>
      <SkeletonState v-if="state === 'loading'" class="h-10 w-full max-w-3xl" />
    </div>
    <IdentityFormSkeleton v-if="state === 'loading' && kind === 'identity'" />
    <div v-else-if="state === 'loading'" aria-busy="true" class="space-y-6">
      <span class="sr-only" role="status">Brand data is loading.</span>
      <template v-if="kind === 'logos'">
        <Card
          v-for="slot in slots"
          :key="slot"
          v-bind="{ role: 'region', 'aria-labelledby': `loading-slot-${slot}` }"
          radius="2xl"
          padding="xl"
        >
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 :id="`loading-slot-${slot}`" class="font-editorial text-2xl">{{ slotLabels[slot]!.label }}</h2>
              <p class="text-sm text-muted-foreground">{{ slotLabels[slot]!.hint }}</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <SkeletonState class="h-10 w-56" /><SkeletonState class="h-10 w-24" />
            </div>
          </div>
          <div class="mt-4 grid grid-cols-3 gap-2">
            <SkeletonState v-for="surface in 3" :key="surface" class="aspect-[4/3] w-full" />
          </div>
          <ul class="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <li v-for="version in 3" :key="version" class="flex gap-3 rounded-xl border border-border p-3">
              <SkeletonState class="h-16 w-20 shrink-0" />
              <div class="min-w-0 flex-1 space-y-2">
                <SkeletonState class="h-4 w-3/4" /><SkeletonState class="h-3 w-full" /><SkeletonState
                  class="h-5 w-2/3"
                />
              </div>
            </li>
          </ul>
        </Card>
      </template>
      <template v-else-if="kind === 'appearances'">
        <ul class="space-y-3">
          <li v-for="appearance in 3" :key="appearance">
            <Card radius="2xl" padding="xl" class="flex flex-wrap items-center justify-between gap-3">
              <div class="min-w-0 flex-1 space-y-2">
                <SkeletonState class="h-7 w-64 max-w-full" /><SkeletonState class="h-5 w-96 max-w-full" />
              </div>
              <div class="flex gap-2"><SkeletonState class="h-10 w-24" /><SkeletonState class="h-10 w-28" /></div>
            </Card>
          </li>
        </ul>
      </template>
      <template v-else-if="kind === 'connect'">
        <Card v-bind="{ role: 'region', 'aria-labelledby': 'loading-connect-urls' }" radius="2xl" padding="xl">
          <h2 id="loading-connect-urls" class="font-editorial text-2xl">Stable logo addresses</h2>
          <table class="mt-3 w-full text-sm">
            <tbody>
              <tr v-for="slot in slots" :key="slot" class="border-t border-border">
                <td class="py-2 pr-3 font-semibold">{{ slotLabels[slot]!.label }}</td>
                <td class="py-2"><SkeletonState class="h-4 w-full" /></td>
              </tr>
            </tbody>
          </table>
        </Card>
        <Card
          v-bind="{ role: 'region', 'aria-labelledby': 'loading-connect-kit' }"
          radius="2xl"
          padding="xl"
          class="space-y-3 text-sm"
        >
          <h2 id="loading-connect-kit" class="font-editorial text-2xl">Data and style</h2>
          <SkeletonState v-for="line in 4" :key="line" class="h-5 w-full" />
        </Card>
        <Card
          v-bind="{ role: 'region', 'aria-labelledby': 'loading-connect-code' }"
          radius="2xl"
          padding="xl"
          class="space-y-3"
        >
          <h2 id="loading-connect-code" class="font-editorial text-2xl">Sample code</h2>
          <SkeletonState v-for="snippet in 2" :key="snippet" class="h-10 w-full" />
        </Card>
      </template>
      <template v-else>
        <Card v-bind="{ role: 'region', 'aria-labelledby': 'loading-pending' }" radius="2xl" padding="xl">
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 id="loading-pending" class="font-editorial text-2xl">Changes ready to publish</h2>
              <SkeletonState class="mt-1 h-5 w-56" />
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <SkeletonState class="h-10 w-64" /><SkeletonState class="h-10 w-32" />
            </div>
          </div>
          <div class="mt-4 flex flex-wrap gap-2">
            <SkeletonState v-for="change in 3" :key="change" class="h-5 w-28" />
          </div>
        </Card>
        <Card v-bind="{ role: 'region', 'aria-label': 'Apps reading the brand' }" radius="2xl" padding="xl">
          <h2 class="font-editorial text-2xl">Apps reading the brand</h2>
          <ul class="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <li v-for="consumer in 3" :key="consumer" class="rounded-xl border border-border p-3 text-sm">
              <SkeletonState class="h-5 w-2/3" /><SkeletonState class="mt-1 h-4 w-full" /><SkeletonState
                class="mt-1 h-5 w-24"
              />
            </li>
          </ul>
        </Card>
        <Card
          v-for="title in ['Release history', 'Draft history']"
          :key="title"
          v-bind="{ role: 'region', 'aria-label': title }"
          radius="2xl"
          padding="xl"
        >
          <h2 class="font-editorial text-2xl">{{ title }}</h2>
          <ol class="mt-3 space-y-2 text-sm">
            <li v-for="release in 2" :key="release" class="rounded-lg border border-border px-3 py-2">
              <SkeletonState class="h-5 w-64 max-w-full" /><SkeletonState class="mt-1 h-4 w-2/3" /><SkeletonState
                class="mt-1 h-4 w-full"
              />
            </li>
          </ol>
        </Card>
      </template>
    </div>
    <div v-else class="brand-query-region text-sm text-muted-foreground">
      <p v-if="state !== 'unavailable'">No brand data yet.</p>
      <p v-else>{{ kind === 'identity' ? 'Identity' : 'Brand' }} data is not available right now.</p>
    </div>
  </section>
</template>
