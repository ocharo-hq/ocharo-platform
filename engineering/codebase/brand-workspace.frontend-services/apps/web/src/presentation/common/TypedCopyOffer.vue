<script setup lang="ts">
import { Button } from '@wod-sdk-beta/fe/presentation/actions';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';

const { t } = useUiLocale();

/** Offers the text this tab kept when its page was replaced, and says when the record was saved again since. */
defineOptions({ name: 'TypedCopyOffer' });
defineProps<{ copyRevision: number | null; savedRevision: number | null; disabled: boolean }>();
const emit = defineEmits<{ restore: []; discard: [] }>();
</script>

<template>
  <section role="status" class="mb-6 space-y-3 rounded-xl border border-border bg-muted p-4 text-sm">
    <p>
      {{ t('This tab kept text you had not saved when your session or organization changed.') }}
      <template v-if="copyRevision !== savedRevision">{{
        t('The record was saved again since, so compare before you save.')
      }}</template>
    </p>
    <div class="flex flex-wrap gap-3">
      <Button size="sm" :is-disabled="disabled" @click="emit('restore')">{{ t('Restore the text') }}</Button>
      <Button size="sm" variant="outline" :is-disabled="disabled" @click="emit('discard')">{{
        t('Discard the text')
      }}</Button>
    </div>
  </section>
</template>
