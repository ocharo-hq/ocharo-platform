<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { BottomNavMenu, BottomNavMenuItem } from '@wod-sdk-beta/fe/presentation/nav';

import { useEventsSections } from '@/application/events/hooks/UseEventsSections';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { EventsSection } from '@/domain/common/EventsSections';
import { SectionIcons } from './ShellIcons';

/** The phone's bottom bar: every section the session is offered, none behind a menu. */
defineOptions({ name: 'PhoneNav' });
const props = defineProps<{ current: EventsSection | null }>();
const { t } = useUiLocale();
const { links } = useEventsSections();
</script>

<template>
  <BottomNavMenu :is-fixed="false" v-bind="{ 'aria-label': t('Events sections') }" variant="glass">
    <BottomNavMenuItem v-for="section in links" :key="section.id" as-child :is-active="props.current === section.id">
      <template #icon><component :is="SectionIcons[section.id]" :size="20" /></template>
      <RouterLink :to="section.href">{{ t(section.shortLabel ?? section.label) }}</RouterLink>
    </BottomNavMenuItem>
  </BottomNavMenu>
</template>
