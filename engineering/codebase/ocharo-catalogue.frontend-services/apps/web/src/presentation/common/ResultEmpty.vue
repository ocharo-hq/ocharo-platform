<script setup lang="ts">
import { EmptyState } from '@wod-sdk-beta/fe/presentation/display';
defineProps<{ label: string }>();
</script>
<template>
  <EmptyState :title="label" class="catalogue-empty-state">
    <template #title
      ><span class="text-sm font-normal text-muted-foreground">{{ label }}</span></template
    >
  </EmptyState>
</template>
