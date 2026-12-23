<script setup lang="ts">
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { CheckboxField, ColorPicker, Field } from '@wod-sdk-beta/fe/presentation/forms';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { DesignLimits, PageSizeBounds } from '../../domain/design/DesignBounds';
import type { DesignPage } from '../../domain/design/EditorModels';
import BoundedNumberField from './BoundedNumberField.vue';
import RequiredTextField from './RequiredTextField.vue';

/** Defines props for the open PDF page's settings. */
interface PdfPageControlsProps {
  readonly page: DesignPage;
  readonly isBusy: boolean;
  readonly canDuplicate: boolean;
}

/** Renders the open PDF page's title, state, size, background and commands. */
defineOptions({ name: 'PdfPageControls' });
const props = defineProps<PdfPageControlsProps>();
const emit = defineEmits<{
  /** Quick edits sharing a `field` belong to one undo step. */
  edit: [patch: Partial<DesignPage>, field?: string];
  duplicate: [];
  remove: [];
  randomize: [];
}>();
const { t } = useUiLocale();
</script>

<template>
  <fieldset :disabled="props.isBusy" class="grid min-w-0 gap-3 @lg:grid-cols-2">
    <RequiredTextField
      :key="props.page.id"
      :label="t('Page title')"
      :model-value="props.page.title"
      :maxlength="DesignLimits.TitleLength"
      @update:model-value="(title) => emit('edit', { title })"
    />
    <CheckboxField
      :model-value="props.page.isActive !== false"
      :label="t('Active page')"
      @update:model-value="(isActive) => emit('edit', { isActive })"
    />
    <div class="flex flex-wrap gap-2 pointer-coarse:gap-3">
      <Button variant="outline" tone="neutral" size="sm" :is-disabled="!props.canDuplicate" @click="emit('duplicate')">
        {{ t('Duplicate page') }}
      </Button>
      <Button variant="ghost" tone="danger" size="sm" @click="emit('remove')">{{ t('Remove page') }}</Button>
    </div>
    <Button
      variant="outline"
      tone="neutral"
      is-multiline
      class="h-auto min-h-10 self-start py-2 text-center"
      @click="emit('randomize')"
    >
      {{ t('Randomize page images') }}
    </Button>
    <p class="hint text-xs leading-relaxed text-muted-foreground">
      {{ t('Page dimensions') }}: {{ props.page.width.toFixed(1) }} × {{ props.page.height.toFixed(1) }} mm
    </p>
    <div class="grid grid-cols-2 gap-2">
      <BoundedNumberField
        :key="`${props.page.id}:width`"
        :label="t('Width')"
        :model-value="props.page.width"
        :bounds="PageSizeBounds"
        @update:model-value="(width) => emit('edit', { width }, 'width')"
      />
      <BoundedNumberField
        :key="`${props.page.id}:height`"
        :label="t('Height')"
        :model-value="props.page.height"
        :bounds="PageSizeBounds"
        @update:model-value="(height) => emit('edit', { height }, 'height')"
      />
    </div>
    <Field :label="t('Page background')">
      <ColorPicker
        :model-value="props.page.background"
        trigger-variant="swatch"
        @update:model-value="(background) => background && emit('edit', { background }, 'background')"
      />
    </Field>
  </fieldset>
</template>
