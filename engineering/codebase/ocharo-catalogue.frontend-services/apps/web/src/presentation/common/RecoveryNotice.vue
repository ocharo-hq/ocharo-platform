<script setup lang="ts">
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { useUiLocale } from '../../application/shared/UseUiLocale';

interface RecoveryNoticeProps {
  /** What the tab kept. */
  readonly message: string;
  /** What restoring it means now. */
  readonly note?: string;
}

/** Renders the offer of edits this tab kept; the page waits for the answer. */
defineOptions({ name: 'RecoveryNotice' });
const props = defineProps<RecoveryNoticeProps>();
const emit = defineEmits<{ restore: []; discard: [] }>();
const { t } = useUiLocale();
</script>

<template>
  <div role="alert" class="border-warning/30 bg-warning-soft px-5 py-4 text-sm text-warning-soft-foreground">
    <p class="font-semibold">{{ props.message }}</p>
    <p v-if="props.note" class="mt-1">{{ props.note }}</p>
    <div class="mt-3 flex flex-wrap gap-3">
      <Button @click="emit('restore')">{{ t('Restore changes') }}</Button>
      <Button variant="outline" tone="neutral" @click="emit('discard')">{{ t('Discard changes') }}</Button>
    </div>
  </div>
</template>
