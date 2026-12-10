<script setup lang="ts">
defineOptions({ name: 'EventLiveIcon' });

withDefaults(defineProps<{ size?: number }>(), { size: 20 });
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    focusable="false"
    data-glyph="live"
  >
    <circle cx="12" cy="12" r="11" stroke="currentColor" stroke-width="1.4" opacity="0.28" />
    <circle cx="12" cy="12" r="7.3" stroke="currentColor" stroke-width="1.4" />
    <circle cx="12" cy="12" r="3.5" fill="currentColor" />
  </svg>
</template>
