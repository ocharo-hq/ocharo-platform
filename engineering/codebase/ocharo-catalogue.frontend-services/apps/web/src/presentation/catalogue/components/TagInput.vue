<script setup lang="ts">
import { computed } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Field, TagsInput } from '@wod-sdk-beta/fe/presentation/forms';
import { orderProductSizes } from '../../../domain/catalogue/ProductSizes';
import { useUiLocale } from '../../../application/shared/UseUiLocale';

interface TagInputProps {
  readonly label: string;
  readonly placeholder?: string;
  /** The entries offered as one click while they are not chosen. */
  readonly suggestions?: string[];
  /** Whether the entries keep the catalogue's size order instead of the order they were added in. */
  readonly orderedSizes?: boolean;
  /** The most characters one entry takes. */
  readonly maxLength?: number;
  /** The most entries the list takes. */
  readonly max?: number;
}

/** Renders an editable list of short texts: sizes, tags, codes or contact lines. */
defineOptions({ name: 'TagInput' });
const props = defineProps<TagInputProps>();
const model = defineModel<string[]>({ required: true });
const { t } = useUiLocale();
/** The selected sizes in catalogue order, or tags in their authored order. */
const displayed = computed(() =>
  props.orderedSizes ? orderProductSizes(model.value, props.suggestions) : model.value,
);
const isFull = computed(() => props.max !== undefined && model.value.length >= props.max);
const remaining = computed(() =>
  isFull.value ? [] : (props.suggestions?.filter((s) => !model.value.includes(s)) ?? []),
);
function commit(tags: readonly string[]) {
  const values = [...new Set(tags.map((tag) => tag.trim()).filter((tag) => tag.length > 0))];
  model.value = props.orderedSizes ? orderProductSizes(values, props.suggestions) : values;
}
</script>

<template>
  <Field
    :label="props.label"
    :helper="isFull ? t('No more than {count} entries.', { count: props.max ?? 0 }) : undefined"
  >
    <TagsInput
      :model-value="displayed"
      :placeholder="props.placeholder ?? t('Add…')"
      :max="props.max"
      v-bind="{ 'aria-label': props.label, maxlength: props.maxLength }"
      @update:model-value="commit"
    />
    <div v-if="remaining.length" class="mt-1.5 flex flex-wrap gap-1">
      <Button
        v-for="s in remaining"
        :key="s"
        variant="outline"
        tone="neutral"
        size="xs"
        class="border-dashed text-[11px] font-normal text-muted-foreground"
        @click="commit([...model, s])"
      >
        + {{ s }}
      </Button>
    </div>
  </Field>
</template>
