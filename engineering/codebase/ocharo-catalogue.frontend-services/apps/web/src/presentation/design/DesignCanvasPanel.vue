<script setup lang="ts">
import { computed, shallowRef, useId, useTemplateRef } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { SkeletonStateSlot } from '@wod-sdk-beta/fe/presentation/feedback';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import type { DesignElement, DesignPage } from '../../domain/design/EditorModels';
import CatalogueSelect from '../common/CatalogueSelect.vue';
import ResultEmpty from '../common/ResultEmpty.vue';
import DesignCanvas from './DesignCanvas.vue';
import type { ElementFrame } from './ElementFrame';

/** Defines props for the open page's canvas and its toolbar. */
interface DesignCanvasPanelProps {
  readonly page?: DesignPage;
  /** The language the page's copy is written in. */
  readonly locale: string;
  readonly selectedId: string | null;
  readonly isBusy: boolean;
  /** Whether a product is chosen, whose photos a new image shows. */
  readonly canAddImage: boolean;
}

/** Renders the open page's canvas with its zoom and the buttons that add elements. */
defineOptions({ name: 'DesignCanvasPanel' });
const zooms = ['75', '100', '125', '150'].map((value) => ({ value, label: `${value}%` }));
const props = withDefaults(defineProps<DesignCanvasPanelProps>(), { page: undefined });
const emit = defineEmits<{
  add: [type: DesignElement['type']];
  select: [id: string | null];
  change: [id: string, frame: ElementFrame, field?: string];
  remove: [id: string];
  reorder: [id: string, delta: number];
}>();
const { t } = useUiLocale();
const hintId = useId();
const canvas = useTemplateRef<InstanceType<typeof DesignCanvas>>('canvas');
const zoom = shallowRef('100');
const canAdd = computed(() => !!props.page && !props.isBusy);
defineExpose({
  /** Focuses an element, which also selects it. */
  focusElement: (id: string) => canvas.value?.focusElement(id),
});
</script>

<template>
  <div class="canvas-panel min-w-0">
    <div class="mb-3 flex flex-wrap gap-2">
      <CatalogueSelect v-model="zoom" :options="zooms" :label="t('Zoom')" />
      <Button variant="outline" tone="neutral" :is-disabled="!canAdd" @click="emit('add', 'text')">
        + {{ t('Text') }}
      </Button>
      <Button variant="outline" tone="neutral" :is-disabled="!canAdd" @click="emit('add', 'shape')">
        + {{ t('Shape') }}
      </Button>
      <Button
        variant="outline"
        tone="neutral"
        :is-disabled="!canAdd || !props.canAddImage"
        @click="emit('add', 'image')"
      >
        + {{ t('Image') }}
      </Button>
    </div>
    <div
      class="canvas-scroll max-h-[1100px] overflow-auto rounded-lg border border-border bg-muted p-4 min-[800px]:p-[25px]"
    >
      <div
        v-if="props.page"
        class="canvas-sheet m-auto max-w-none min-w-[300px]"
        :style="{ width: Math.round((720 * Number(zoom)) / 100) + 'px' }"
        :lang="props.locale"
      >
        <SkeletonStateSlot class="catalogue-value" :is-block="true">
          <DesignCanvas
            ref="canvas"
            v-bind="{ 'aria-describedby': hintId }"
            :page="props.page"
            :selected-id="props.selectedId"
            :editable="!props.isBusy"
            @select="emit('select', $event)"
            @change="(id, frame, field) => emit('change', id, frame, field)"
            @remove="emit('remove', $event)"
            @reorder="(id, delta) => emit('reorder', id, delta)"
          />
        </SkeletonStateSlot>
      </div>
      <template v-else>
        <ResultEmpty :label="t('No pages yet. Add a page to start designing.')" />
        <Card radius="2xl" padding="xl">
          <p>{{ t('Add a page to begin designing your PDF.') }}</p>
        </Card>
      </template>
    </div>
    <p :id="hintId" class="mt-2 text-xs leading-relaxed text-muted-foreground">
      {{
        t(
          'Drag to move, or drag the corner to resize. Keys: Page Up and Page Down choose an element, arrows move it 0.5 mm, Alt with an arrow resizes it, Shift makes either 5 mm, [ and ] change its layer, Delete removes it.',
        )
      }}
    </p>
  </div>
</template>
