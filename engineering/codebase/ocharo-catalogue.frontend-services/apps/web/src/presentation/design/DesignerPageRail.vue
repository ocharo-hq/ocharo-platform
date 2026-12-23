<script setup lang="ts">
import { useId } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import ReorderButtonGroup from './ReorderButtonGroup.vue';

/** Represents one page as the rail lists it. */
interface DesignerPageItem {
  readonly id: string;
  readonly title: string;
  /** Short notes under the title, such as a product count. */
  readonly notes: ReadonlyArray<string>;
}

/** Defines props for a designer's page rail. */
interface DesignerPageRailProps {
  readonly heading: string;
  readonly items: ReadonlyArray<DesignerPageItem>;
  /** The open page. */
  readonly selectedId?: string;
  readonly isBusy: boolean;
}

/** Renders a designer's pages in order, with the open page's settings below them. */
defineOptions({ name: 'DesignerPageRail' });
const props = withDefaults(defineProps<DesignerPageRailProps>(), { selectedId: undefined });
const emit = defineEmits<{ select: [id: string]; move: [index: number, delta: number] }>();
defineSlots<{
  /** The controls that add a page. */
  add?: () => unknown;
  /** The open page's settings. */
  default?: () => unknown;
}>();
const { t } = useUiLocale();
const headingId = useId();
</script>

<template>
  <Card v-bind="{ role: 'complementary', 'aria-labelledby': headingId }" radius="2xl" class="@container min-w-0 p-3.5">
    <div class="grid content-start gap-3">
      <h2 :id="headingId" class="font-editorial text-[21px] leading-normal font-normal">{{ props.heading }}</h2>
      <ol class="pages grid max-h-[440px] gap-2 overflow-auto @lg:grid-cols-[repeat(auto-fit,minmax(180px,1fr))]">
        <li
          v-for="(item, index) in props.items"
          :key="item.id"
          class="flex gap-1.5 rounded-md border border-border p-2"
          :class="{ 'selected border-primary ring-1 ring-primary ring-inset': item.id === props.selectedId }"
        >
          <Button
            variant="ghost"
            tone="neutral"
            size="sm"
            is-multiline
            class="page-name h-auto min-w-0 flex-1 flex-col items-start gap-0 py-1 text-start text-xs font-normal wrap-anywhere pointer-coarse:min-h-11"
            :aria-current="item.id === props.selectedId ? 'true' : undefined"
            @click="emit('select', item.id)"
          >
            {{ index + 1 }} · {{ item.title }}
            <small v-for="note in item.notes" :key="note" class="block text-muted-foreground">{{ note }}</small>
          </Button>
          <ReorderButtonGroup
            :index="index"
            :count="props.items.length"
            :up-label="t('Move page up')"
            :down-label="t('Move page down')"
            :is-disabled="props.isBusy"
            @move="(delta) => emit('move', index, delta)"
          />
        </li>
      </ol>
      <slot name="add" />
      <slot />
    </div>
  </Card>
</template>
