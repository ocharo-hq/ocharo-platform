<script setup lang="ts">
import { useServedOrganization } from '@/application/common/hooks/UseServedOrganization';
import NotFoundPage from '@/presentation/common/pages/NotFoundPage.vue';
import RemindersPage from './RemindersPage.vue';

/** Opens the reminder settings for the session's own organization; any other address reads as not found. */
defineOptions({ name: 'RemindersRoute' });
const { served } = useServedOrganization();
</script>

<template>
  <RemindersPage v-if="served" />
  <NotFoundPage v-else />
</template>
