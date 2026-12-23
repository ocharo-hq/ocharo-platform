<script setup lang="ts">
import { nextTick, onMounted, useTemplateRef, watch } from 'vue';

/** A field that hands its text over once it is left; the words being typed outlast every redraw around it. */
defineOptions({ name: 'CommitField' });
const props = withDefaults(defineProps<{ value: string | number; as?: 'input' | 'textarea' }>(), { as: 'input' });
const emit = defineEmits<{ commit: [text: string] }>();
const field = useTemplateRef<HTMLInputElement | HTMLTextAreaElement>('field');
/** Writes the value by hand: a bound one is written on every redraw, over the words not handed over yet. */
function show(): void {
  if (field.value && field.value.value !== String(props.value)) field.value.value = String(props.value);
}
onMounted(show);
watch(() => props.value, show, { flush: 'post' });
async function commit(event: Event): Promise<void> {
  emit('commit', (event.target as HTMLInputElement | HTMLTextAreaElement).value);
  // A refused text gives way to the value that stayed.
  await nextTick();
  show();
}
</script>

<template>
  <component :is="as" ref="field" @change="commit" />
</template>
