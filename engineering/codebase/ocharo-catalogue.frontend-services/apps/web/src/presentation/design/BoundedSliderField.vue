<script setup lang="ts">
import { Field, SliderInput } from '@wod-sdk-beta/fe/presentation/forms';
import type { NumberBounds } from '../../domain/design/DesignBounds';

/** Defines props for a slider over a range. */
interface BoundedSliderFieldProps {
  readonly label: string;
  readonly modelValue: number;
  readonly bounds: NumberBounds;
  readonly step?: number;
}

/** Renders a labelled slider over the model's range. */
defineOptions({ name: 'BoundedSliderField' });
const props = withDefaults(defineProps<BoundedSliderFieldProps>(), { step: 1 });
const emit = defineEmits<{ 'update:modelValue': [value: number] }>();
</script>

<template>
  <Field :label="props.label">
    <SliderInput
      v-bind="{ step: props.step }"
      class="pointer-coarse:h-11"
      :model-value="props.modelValue"
      :min="props.bounds.min"
      :max="props.bounds.max"
      @update:model-value="emit('update:modelValue', $event)"
    />
  </Field>
</template>
