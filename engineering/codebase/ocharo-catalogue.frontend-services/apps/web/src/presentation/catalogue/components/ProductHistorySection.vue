<script setup lang="ts">
import { History, RotateCcw } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { useRecordText } from '../../../application/common/UseRecordText';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import type { RevisionSummary } from '../../../domain/catalogue/CatalogueModels';

interface ProductHistorySectionProps {
  readonly entries: readonly RevisionSummary[];
  /** The revision on screen, which cannot be restored onto itself. */
  readonly revision: number | null;
  readonly canEdit: boolean;
  /** Whether there are unsaved edits a restore would drop. */
  readonly dirty: boolean;
}

/** Renders the product's saved revisions, newest first, each restorable. */
defineOptions({ name: 'ProductHistorySection' });
const props = defineProps<ProductHistorySectionProps>();
const emit = defineEmits<{ restore: [revision: number] }>();
const { t } = useUiLocale();
const text = useRecordText();
</script>

<template>
  <Card v-bind="{ role: 'region', 'aria-labelledby': 'history-heading' }" radius="2xl" padding="xl">
    <h2 id="history-heading" class="flex items-center gap-2 font-editorial text-2xl">
      <Icon :icon="History" :size="18" />{{ t('History') }}
    </h2>
    <ol class="mt-4 max-h-96 space-y-2 overflow-y-auto pr-1 text-sm">
      <li
        v-for="entry in props.entries"
        :key="entry.revision"
        class="flex items-start justify-between gap-3 rounded-lg border border-border px-3 py-2"
      >
        <div>
          <p class="font-semibold">v{{ entry.revision }} · {{ entry.summary }}</p>
          <p class="text-xs text-muted-foreground">
            {{ t('Saved {time} by {person}', { time: text.when(entry.savedAt), person: text.who(entry.savedBy) }) }}
          </p>
        </div>
        <Button
          v-if="entry.revision !== props.revision"
          variant="ghost"
          tone="neutral"
          size="sm"
          class="shrink-0 text-xs"
          :is-disabled="!props.canEdit || props.dirty"
          :title="props.dirty ? t('Save or cancel your changes first.') : t('Restore this revision')"
          @click="emit('restore', entry.revision)"
        >
          <template #leading><Icon :icon="RotateCcw" :size="13" /></template>
          {{ t('Restore') }}
        </Button>
      </li>
    </ol>
  </Card>
</template>
