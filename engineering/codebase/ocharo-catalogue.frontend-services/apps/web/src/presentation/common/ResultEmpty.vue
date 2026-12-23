<script setup lang="ts">
import { EmptyState } from '@wod-sdk-beta/fe/presentation/display';
defineProps<{ label: string }>();
defineSlots<{
  /** Leads to where the missing content is made. */
  default?(): unknown;
}>();
</script>
<template>
  <EmptyState :title="label" class="catalogue-empty-state">
    <template #title
      ><span class="text-sm font-normal text-muted-foreground">{{ label }}</span></template
    >
    <template v-if="$slots.default" #actions><slot /></template>
  </EmptyState>
</template>
