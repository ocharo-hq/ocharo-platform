<script setup lang="ts">
import { nextTick, useTemplateRef } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';

/** Defines props for the buttons that move one item of a list. */
interface ReorderButtonGroupProps {
  readonly index: number;
  readonly count: number;
  readonly upLabel: string;
  readonly downLabel: string;
  readonly isDisabled?: boolean;
}

/** Renders the up and down buttons of a list item, which keep the focus as the item moves. */
defineOptions({ name: 'ReorderButtonGroup' });
const props = defineProps<ReorderButtonGroupProps>();
const emit = defineEmits<{ move: [delta: number] }>();
const up = useTemplateRef<InstanceType<typeof Button>>('up');
const down = useTemplateRef<InstanceType<typeof Button>>('down');

/** Moves the item, then focuses the pressed button, or the other one at the list's end. */
async function move(delta: number): Promise<void> {
  emit('move', delta);
  await nextTick();
  const buttons = delta < 0 ? [up.value, down.value] : [down.value, up.value];
  buttons.find((button) => button?.el && !button.el.hasAttribute('disabled'))?.el?.focus();
}
</script>

<template>
  <div class="flex shrink-0 gap-1.5 pointer-coarse:gap-3">
    <Button
      ref="up"
      variant="ghost"
      tone="neutral"
      shape="square"
      size="sm"
      :is-disabled="props.isDisabled || props.index === 0"
      :aria-label="props.upLabel"
      @click="move(-1)"
    >
      ↑
    </Button>
    <Button
      ref="down"
      variant="ghost"
      tone="neutral"
      shape="square"
      size="sm"
      :is-disabled="props.isDisabled || props.index === props.count - 1"
      :aria-label="props.downLabel"
      @click="move(1)"
    >
      ↓
    </Button>
  </div>
</template>
