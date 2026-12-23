<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { SidebarMenu, SidebarMenuItem, SidebarMenuSection } from '@wod-sdk-beta/fe/presentation/nav';

import { useEventsSections } from '@/application/events/hooks/UseEventsSections';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { EventsSection } from '@/domain/common/EventsSections';
import { SectionIcons } from './ShellIcons';

/** Events' sidebar: its sections by group; as an icon rail their labels show as tooltips. */
defineOptions({ name: 'EventsNav' });
const props = defineProps<{ current: EventsSection | null; collapsed: boolean }>();
const { t } = useUiLocale();
const { groups } = useEventsSections();
</script>

<template>
  <SidebarMenu
    v-bind="{ 'aria-label': t('Events sections') }"
    :is-collapsed="props.collapsed"
    class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden py-3 [scrollbar-width:thin] pointer-coarse:[&_a]:h-11"
  >
    <template v-for="entry in groups" :key="entry.group">
      <template v-if="!entry.label">
        <SidebarMenuItem
          v-for="section in entry.sections"
          :key="section.id"
          as-child
          :is-active="props.current === section.id"
          :tooltip="t(section.label)"
        >
          <template #icon><component :is="SectionIcons[section.id]" :size="17" /></template>
          <RouterLink :to="section.href"
            ><span data-sidebar-menu-label>{{ t(section.label) }}</span></RouterLink
          >
        </SidebarMenuItem>
      </template>
      <SidebarMenuSection v-else :label="t(entry.label)" class="mt-3">
        <SidebarMenuItem
          v-for="section in entry.sections"
          :key="section.id"
          as-child
          :is-active="props.current === section.id"
          :tooltip="t(section.label)"
        >
          <template #icon><component :is="SectionIcons[section.id]" :size="17" /></template>
          <RouterLink :to="section.href"
            ><span data-sidebar-menu-label>{{ t(section.label) }}</span></RouterLink
          >
        </SidebarMenuItem>
      </SidebarMenuSection>
    </template>
  </SidebarMenu>
</template>
