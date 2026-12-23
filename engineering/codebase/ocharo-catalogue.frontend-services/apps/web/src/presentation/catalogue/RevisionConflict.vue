<script lang="ts">
/** Represents one field two versions disagree on, both as text. */
export interface ConflictField {
  readonly key: string;
  readonly label: string;
  readonly mine: string;
  readonly theirs: string;
}
</script>

<script setup lang="ts">
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { useUiLocale } from '../../application/shared/UseUiLocale';

interface RevisionConflictProps {
  readonly message: string;
  readonly fields: readonly ConflictField[];
  /** What going on with the refused write is called; `Keep mine` when omitted. */
  readonly keepLabel?: string;
  readonly isDisabled?: boolean;
}

/** Renders a write refused as stale: the operator's values beside the stored ones, and the choice between them. */
defineOptions({ name: 'RevisionConflict' });
defineProps<RevisionConflictProps>();
const emit = defineEmits<{ keep: []; take: [] }>();
const { t } = useUiLocale();
</script>

<template>
  <div role="alert" class="rounded-xl border border-border bg-card p-3 text-left text-sm">
    <p class="font-semibold">{{ message }}</p>
    <dl class="mt-2 max-h-60 space-y-1 overflow-y-auto">
      <div v-for="field in fields" :key="field.key" class="flex flex-wrap gap-x-4">
        <dt class="w-44 text-muted-foreground">{{ field.label }}</dt>
        <dd class="break-words">{{ t('Yours: {value}', { value: field.mine || '—' }) }}</dd>
        <dd class="break-words">{{ t('Theirs: {value}', { value: field.theirs || '—' }) }}</dd>
      </div>
    </dl>
    <div class="mt-3 flex flex-wrap gap-2">
      <Button size="sm" :is-disabled="isDisabled" @click="emit('keep')">{{ keepLabel ?? t('Keep mine') }}</Button>
      <Button size="sm" variant="outline" tone="neutral" :is-disabled="isDisabled" @click="emit('take')">{{
        t('Take theirs')
      }}</Button>
    </div>
  </div>
</template>
