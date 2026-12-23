<script setup lang="ts">
import { useTemplateRef } from 'vue';
import { Save } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { TextInput } from '@wod-sdk-beta/fe/presentation/forms';
import { useUiLocale } from '../../../application/shared/UseUiLocale';

interface ProductEditorFooterProps {
  /** The change note of the next save. */
  readonly summary: string;
  readonly dirty: boolean;
  readonly isNew: boolean;
  readonly saving: boolean;
  readonly uploading: boolean;
  readonly canEdit: boolean;
  /** Whether a conflict waits for its answer, so saving again cannot succeed. */
  readonly conflicted: boolean;
}

/** Renders the save state, the change note, and the Cancel and Save commands. */
defineOptions({ name: 'ProductEditorFooter' });
const props = defineProps<ProductEditorFooterProps>();
const emit = defineEmits<{ 'update:summary': [summary: string]; cancel: []; save: [] }>();
const { t } = useUiLocale();
const status = useTemplateRef('status');
defineExpose({ /** The save state, which takes the focus a finished save leaves behind. */ status });
</script>

<template>
  <footer class="catalogue-product-footer no-print shrink-0 border-t border-border bg-card">
    <div class="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-5 py-4 sm:flex sm:flex-wrap sm:px-6">
      <span
        ref="status"
        tabindex="-1"
        :class="[
          'rounded text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
          props.dirty ? 'font-semibold text-warning' : 'text-muted-foreground',
        ]"
      >
        {{ props.dirty ? t('Unsaved changes') : t('All changes saved') }}
      </span>
      <TextInput
        :model-value="props.summary"
        class="col-span-3 row-start-1 min-w-0 sm:col-auto sm:row-auto sm:max-w-xs sm:flex-1"
        :placeholder="t('Change note (optional)')"
        :aria-label="t('Change note')"
        @update:model-value="emit('update:summary', $event)"
      />
      <Button
        variant="ghost"
        tone="neutral"
        class="ml-auto"
        :is-disabled="!props.dirty || props.isNew || props.saving || props.uploading"
        @click="emit('cancel')"
      >
        {{ t('Cancel') }}
      </Button>
      <Button
        :is-disabled="!props.canEdit || (!props.dirty && !props.isNew) || props.uploading || props.conflicted"
        :is-loading="props.saving"
        @click="emit('save')"
      >
        <template #leading><Icon :icon="Save" :size="15" /></template>
        {{ props.saving ? t('Saving…') : t('Save') }}
      </Button>
    </div>
  </footer>
</template>
