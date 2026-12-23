<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, RouterView, useRoute } from 'vue-router';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { AppFrame, type AppFrameAccount } from '@wod-sdk-beta/fe/presentation/layout';
import { AppErrorBoundary } from '@wod-sdk-beta/fe/router';

import { useReviewSession } from '../application/trends';

/** The frame around every Trends place: the bar, the account and the page column with its error boundary. */
defineOptions({ name: 'AppLayout' });
const route = useRoute();
const { person, signedIn, signOut } = useReviewSession();
const version = __APP_VERSION__;
/** The place itself, named by its route metadata (`label`): the top bar says where you are, the page body does not. */
const crumbs = computed(() => (typeof route.meta.label === 'string' ? [route.meta.label] : []));
const account = computed<AppFrameAccount>(() => ({
  name: person.value?.name ?? person.value?.email ?? undefined,
  description: person.value?.name ? (person.value.email ?? undefined) : undefined,
  versions: [{ label: 'Trends', version }],
  onSignOut: signedIn.value ? signOut : undefined,
}));
</script>

<template>
  <AppFrame
    :version="version"
    :account="account"
    :crumbs="crumbs"
    trail-label="You are here"
    content-max-width="1200px"
  >
    <template #brand>
      <RouterLink to="/" class="trends-brand">
        <span class="trends-mark" aria-hidden="true">o</span>
        <span>Ocharo Trends</span>
      </RouterLink>
    </template>
    <template #bar-end>
      <nav aria-label="Trends navigation" class="trends-nav">
        <RouterLink to="/" :class="{ current: route.name === 'guides' || route.name === 'guide' }">Browse</RouterLink>
        <RouterLink to="/review" :class="{ current: route.name === 'review' }">Review</RouterLink>
      </nav>
    </template>
    <AppErrorBoundary>
      <RouterView />
      <template #fallback="{ reset }">
        <Card
          v-bind="{ role: 'region', 'aria-labelledby': 'page-error-heading' }"
          radius="2xl"
          padding="2xl"
          class="text-center"
        >
          <h1 id="page-error-heading" class="font-editorial text-2xl">Could not open this page</h1>
          <Button tone="primary" class="mt-5" @click="reset">Retry</Button>
        </Card>
      </template>
    </AppErrorBoundary>
  </AppFrame>
</template>
