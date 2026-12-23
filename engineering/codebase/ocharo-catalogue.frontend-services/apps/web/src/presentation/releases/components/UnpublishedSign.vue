<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { useReleaseChanges } from '../../../application/releases/UseReleaseChanges';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import { ReleaseChangesExtensions } from '../../../domain/releases/ProductReleases';

/** Renders how much of what is saved the public sites do not show yet, as a link to the releases; else nothing. */
defineOptions({ name: 'UnpublishedSign' });
const { t } = useUiLocale();
const { changes } = useReleaseChanges();
const message = computed(() => {
  const waiting = changes.value;
  if (!waiting?.hasChanges) return '';
  const count = ReleaseChangesExtensions.count(waiting);
  return waiting.liveRelease
    ? t('Changes not public yet: {count}', { count })
    : t('Nothing is public now. Changes waiting: {count}', { count });
});
</script>

<template>
  <RouterLink
    v-if="message"
    to="/releases"
    class="unpublished-sign no-print inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm max-sm:-ms-2 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    <span class="size-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />{{ message }}
  </RouterLink>
</template>
