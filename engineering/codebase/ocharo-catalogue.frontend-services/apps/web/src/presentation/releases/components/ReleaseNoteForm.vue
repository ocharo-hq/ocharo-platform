<script setup lang="ts">
import { useTemplateRef } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Field, TextAreaInput } from '@wod-sdk-beta/fe/presentation/forms';
import { MaximumReleaseTextLength } from '../../../domain/releases/ProductReleases';

/** Defines props for a write that has to say why it is made. */
interface ReleaseNoteFormProps {
  /** The question the note answers. */
  readonly label: string;
  readonly submitLabel: string;
  readonly tone?: 'primary' | 'danger';
  readonly isSending: boolean;
  /** Whether another write or a read holds the page. */
  readonly isDisabled: boolean;
  /** Whether this session cannot send it now; the note stays readable. */
  readonly isBlocked: boolean;
  /** Sends the note and answers whether the write happened. */
  readonly send: (note: string) => Promise<boolean>;
}

/** Renders the note a release or its withdrawal is kept with, and the button that sends it. */
defineOptions({ name: 'ReleaseNoteForm' });
const props = withDefaults(defineProps<ReleaseNoteFormProps>(), { tone: 'primary' });
/** The note, which its owner keeps while the form is not on screen. */
const note = defineModel<string>({ required: true });
defineSlots<{
  /** Follows the button that sends. */
  default?(): unknown;
}>();
const field = useTemplateRef<InstanceType<typeof TextAreaInput>>('field');

/** Sends the note; a write that did not happen keeps it. */
async function submit(): Promise<void> {
  if (props.isDisabled || props.isBlocked || !note.value.trim()) return;
  if (await props.send(note.value)) note.value = '';
}
defineExpose({
  /** Moves the focus to the note. */
  focus: () => field.value?.el?.focus(),
});
</script>

<template>
  <form class="grid max-w-2xl gap-4" @submit.prevent="submit">
    <Field :label="props.label" :is-disabled="props.isSending" :is-read-only="props.isBlocked">
      <TextAreaInput ref="field" v-model="note" :rows="2" :maxlength="MaximumReleaseTextLength" />
    </Field>
    <div class="flex flex-wrap gap-3">
      <Button
        type="submit"
        class="min-h-11"
        :tone="props.tone"
        :is-loading="props.isSending"
        :is-disabled="!note.trim() || props.isDisabled || props.isBlocked"
      >
        {{ props.submitLabel }}
      </Button>
      <slot />
    </div>
  </form>
</template>
