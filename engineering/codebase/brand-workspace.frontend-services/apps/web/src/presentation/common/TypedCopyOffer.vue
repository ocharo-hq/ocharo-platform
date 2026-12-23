<script setup lang="ts">
import { useId } from 'vue';

import { Button } from '@wod-sdk-beta/fe/presentation/actions';

import type { TypedCopy } from '@/application/common/hooks/UseTypedCopy';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { formatDeskDate } from '@/domain/common/DeskDates';

const { t, uiLocale } = useUiLocale();

/** Offers every version this tab kept of a record's unsaved text, and says which one the record moved on from. */
defineOptions({ name: 'TypedCopyOffer' });
defineProps<{
  copies: readonly Omit<TypedCopy<unknown>, 'value'>[];
  savedRevision: number | null;
  /** Unsaved text is on screen; restoring a version keeps it here in turn. */
  typing: boolean;
  disabled: boolean;
}>();
const emit = defineEmits<{ restore: [token: string]; discard: [token: string] }>();
const id = useId();
</script>

<template>
  <section role="status" class="mb-6 space-y-3 rounded-xl border border-border bg-muted p-4 text-sm">
    <p>
      {{ t('This tab kept text you had not saved.') }}
      <!-- Keeps its place while clean, so the first edit moves no button under the press that hands it over. -->
      <span :class="{ invisible: !typing }">{{
        t('Restore a text to swap it with the one on screen, which waits here then.')
      }}</span>
    </p>
    <ul class="space-y-3">
      <li v-for="copy in copies" :key="copy.token" class="flex flex-wrap items-center justify-between gap-3">
        <p :id="`${id}-${copy.token}`" class="min-w-0">
          {{ t('Kept {time}', { time: formatDeskDate(copy.keptAt, uiLocale) }) }} ·
          {{
            copy.revision === null
              ? t('typed before the first save')
              : t('typed over revision {revision}', { revision: copy.revision })
          }}
          <span v-if="copy.revision !== savedRevision" class="block text-muted-foreground">{{
            t('The record was saved again since. Saving this text asks before it replaces that.')
          }}</span>
        </p>
        <div class="flex flex-wrap gap-3">
          <Button
            size="sm"
            :is-disabled="disabled"
            :aria-describedby="`${id}-${copy.token}`"
            @click="emit('restore', copy.token)"
            >{{ t('Restore the text') }}</Button
          >
          <Button
            size="sm"
            variant="outline"
            :is-disabled="disabled"
            :aria-describedby="`${id}-${copy.token}`"
            @click="emit('discard', copy.token)"
            >{{ t('Discard the text') }}</Button
          >
        </div>
      </li>
    </ul>
  </section>
</template>
