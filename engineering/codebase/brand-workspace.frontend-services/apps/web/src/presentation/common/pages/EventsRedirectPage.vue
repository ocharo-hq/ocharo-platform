<script setup lang="ts">
import { onMounted } from 'vue';

import { useOcharoApps } from '@/application/common/hooks/UseOcharoApps';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { eventsLink } from '@/domain/common/EventsLinks';

import NotFoundPage from './NotFoundPage.vue';

/** Opens the page an old Desk address names in the Events app, or shows not found while that app has no address. */
defineOptions({ name: 'EventsRedirectPage' });
const { t } = useUiLocale();
const { pathname: path, search, hash } = window.location;
const base = useOcharoApps().find((app) => app.key === 'events')?.url;
const target = base ? eventsLink(base, { path, search, hash }) : null;

onMounted(() => {
  if (target) window.location.replace(target);
});
</script>

<template>
  <p v-if="target" role="status" class="query-label">{{ t('Opening Events…') }}</p>
  <NotFoundPage v-else />
</template>
