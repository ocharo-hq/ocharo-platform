<script setup lang="ts">
import { useServedOrganization } from '@/application/common/hooks/UseServedOrganization';
import CalendarPage from './CalendarPage.vue';
import NotFoundPage from '@/presentation/common/pages/NotFoundPage.vue';

/** Opens the Calendar for the session's own organization; any other address reads as not found. */
defineOptions({ name: 'CalendarRoute' });
const { served, organizationId, canRead } = useServedOrganization();
</script>

<template>
  <CalendarPage
    v-if="served && organizationId"
    :key="organizationId"
    :organization-id="organizationId"
    :can-read="canRead"
  />
  <NotFoundPage v-else />
</template>
