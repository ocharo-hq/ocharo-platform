<script setup lang="ts">
import { computed, nextTick, shallowRef } from 'vue';
import { Field, NumberInput } from '@wod-sdk-beta/fe/presentation/forms';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { readBoundedNumber, type NumberBounds } from '../../domain/design/DesignBounds';
import { DeferredCommitAttributes } from './UseDeferredCommit';

/** Defines props for a number that stays inside a range. */
interface BoundedNumberFieldProps {
  readonly label: string;
  readonly modelValue: number;
  readonly bounds: NumberBounds;
}

/** Renders a number field that keeps its last value when the typed one is empty or out of range. */
defineOptions({ name: 'BoundedNumberField' });
/** The step of the arrow keys and the stepper buttons. @internal */
const NumberStep = 0.1;
/** How many decimals the field shows. @internal */
const ShownDecimals = 2;
const props = defineProps<BoundedNumberFieldProps>();
const emit = defineEmits<{ 'update:modelValue': [value: number] }>();
const { t } = useUiLocale();
const isRefused = shallowRef(false);
const shown = computed(() => Number(props.modelValue.toFixed(ShownDecimals)));

/** Emits a number the draft accepts; a refused one gives way to the value the draft holds. */
async function commit(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const value = readBoundedNumber(input.value, props.bounds);
  isRefused.value = value === undefined;
  if (value !== undefined && value !== shown.value) emit('update:modelValue', value);
  await nextTick();
  input.value = String(shown.value);
}
</script>

<template>
  <Field
    :label="props.label"
    :error="
      isRefused
        ? t('Use a number from {min} to {max}. The last value was kept.', {
            min: props.bounds.min,
            max: props.bounds.max,
          })
        : undefined
    "
  >
    <NumberInput
      v-bind="DeferredCommitAttributes"
      :model-value="shown"
      :min="props.bounds.min"
      :max="props.bounds.max"
      :step="NumberStep"
      @change="commit"
    />
  </Field>
</template>
