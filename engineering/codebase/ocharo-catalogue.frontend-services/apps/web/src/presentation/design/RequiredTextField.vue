<script setup lang="ts">
import { nextTick, shallowRef } from 'vue';
import { Field, TextInput } from '@wod-sdk-beta/fe/presentation/forms';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { DeferredCommitAttributes } from './UseDeferredCommit';

/** Defines props for a name or title that is never empty. */
interface RequiredTextFieldProps {
  readonly label: string;
  readonly modelValue: string;
  readonly maxlength: number;
  readonly isDisabled?: boolean;
  /** Whether each key reaches the draft; otherwise the finished text does. */
  readonly isLive?: boolean;
}

/** Renders a text field that keeps its last value when it is left empty. */
defineOptions({ name: 'RequiredTextField' });
const props = defineProps<RequiredTextFieldProps>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();
const { t } = useUiLocale();
const isMissing = shallowRef(false);
let initial = props.modelValue;

function begin(): void {
  initial = props.modelValue;
}

function type(value: string): void {
  isMissing.value = false;
  if (props.isLive && value.trim()) emit('update:modelValue', value);
}

/** Emits the finished text; an empty or refused one gives way to the value the draft holds. */
async function commit(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  isMissing.value = !input.value.trim();
  // Clearing a live field letter by letter leaves its first letter in the draft, so it returns to where it began.
  const value = isMissing.value ? (props.isLive ? initial : props.modelValue) : input.value;
  if (value !== props.modelValue) emit('update:modelValue', value);
  await nextTick();
  input.value = props.modelValue;
}
</script>

<template>
  <Field
    :label="props.label"
    :is-disabled="props.isDisabled"
    :error="isMissing ? t('This field cannot be empty. Its last value was kept.') : undefined"
  >
    <TextInput
      v-bind="props.isLive ? {} : DeferredCommitAttributes"
      :model-value="props.modelValue"
      :maxlength="props.maxlength"
      @focus="begin"
      @update:model-value="type"
      @change="commit"
    />
  </Field>
</template>
