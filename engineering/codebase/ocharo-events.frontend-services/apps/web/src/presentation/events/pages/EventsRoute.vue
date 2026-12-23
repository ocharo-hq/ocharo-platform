<script setup lang="ts">
import { useRoute } from 'vue-router';

import { useEventsAccess, type EventsWorkspace } from '@/application/events/hooks/UseEventsAccess';
import { useServedOrganization } from '@/application/common/hooks/UseServedOrganization';
import { readEventsAddress } from '@/domain/common/EventsAddresses';
import EventsPage from './EventsPage.vue';
import NotFoundPage from '@/presentation/common/pages/NotFoundPage.vue';

/** Opens the Feed for the session's own organization; any other address reads as not found. */
defineOptions({ name: 'EventsRoute' });
const route = useRoute();
const { served, organization, canRead, canEdit, isEnded } = useServedOrganization();
const access = useEventsAccess();
const workspace: EventsWorkspace = { organization, canRead, canEdit, isEnded };
// The page keeps its own view across the feed and one event, so only the first address seeds it.
const initialLocation = readEventsAddress(route.path) ?? undefined;
</script>

<template>
  <EventsPage v-if="served" :access="access" :workspace="workspace" :initial-location="initialLocation" />
  <NotFoundPage v-else />
</template>
