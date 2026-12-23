<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { CheckboxField, ColorPicker, Field, TextAreaInput } from '@wod-sdk-beta/fe/presentation/forms';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { DesignLimits, ElementBounds } from '../../domain/design/DesignBounds';
import type { DesignElement } from '../../domain/design/EditorModels';
import CatalogueSelect from '../common/CatalogueSelect.vue';
import BoundedNumberField from './BoundedNumberField.vue';
import { DeferredCommitAttributes } from './UseDeferredCommit';

/** Defines props for the controls of a text element. */
interface TextElementControlsProps {
  readonly element: DesignElement;
}

/** Renders a text element's copy, font, alignment, size and colour. */
defineOptions({ name: 'TextElementControls' });
const props = defineProps<TextElementControlsProps>();
const emit = defineEmits<{
  /** Quick edits sharing a `field` belong to one undo step. */
  edit: [patch: Partial<DesignElement>, field?: string];
}>();
const { t } = useUiLocale();
const fonts = computed(() => [
  { value: 'serif', label: t('Serif') },
  { value: 'sans', label: t('Sans serif') },
]);
const alignments = computed(() => [
  { value: 'left', label: t('Align left') },
  { value: 'center', label: t('Align center') },
  { value: 'right', label: t('Align right') },
]);
</script>

<template>
  <Field :label="t('Text')">
    <TextAreaInput
      :key="props.element.id"
      v-bind="DeferredCommitAttributes"
      :model-value="props.element.text ?? ''"
      :rows="5"
      :maxlength="DesignLimits.TextLength"
      :is-disabled="!!props.element.binding"
      @change="emit('edit', { text: ($event.target as HTMLTextAreaElement).value })"
    />
  </Field>
  <p v-if="props.element.binding" class="text-xs leading-relaxed text-muted-foreground">
    {{ t('This text is connected to catalogue or product fields.') }}
    <RouterLink to="/" class="underline underline-offset-4">{{ t('Edit products') }}</RouterLink>
  </p>
  <CatalogueSelect
    :model-value="props.element.fontFamily ?? 'sans'"
    :options="fonts"
    :label="t('Font')"
    @update:model-value="(value) => emit('edit', { fontFamily: value as DesignElement['fontFamily'] })"
  />
  <CatalogueSelect
    :model-value="props.element.align ?? 'left'"
    :options="alignments"
    :label="t('Text alignment')"
    @update:model-value="(value) => emit('edit', { align: value as DesignElement['align'] })"
  />
  <CheckboxField
    :model-value="props.element.fontWeight === 'bold'"
    :label="t('Bold')"
    @update:model-value="(isBold) => emit('edit', { fontWeight: isBold ? 'bold' : 'normal' })"
  />
  <BoundedNumberField
    :key="props.element.id"
    :label="`${t('Font size')} (mm)`"
    :model-value="props.element.fontSize ?? 4"
    :bounds="ElementBounds.fontSize"
    @update:model-value="(fontSize) => emit('edit', { fontSize }, 'fontSize')"
  />
  <Field :label="t('Text color')">
    <ColorPicker
      :model-value="props.element.color ?? '#302b25'"
      trigger-variant="swatch"
      @update:model-value="(color) => color && emit('edit', { color }, 'color')"
    />
  </Field>
</template>
