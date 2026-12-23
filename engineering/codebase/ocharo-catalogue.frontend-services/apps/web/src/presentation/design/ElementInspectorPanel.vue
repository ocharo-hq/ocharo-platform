<script setup lang="ts">
import { useId } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { CheckboxField, ColorPicker, Field } from '@wod-sdk-beta/fe/presentation/forms';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import type { ProductDetail, ProductMedia } from '../../domain/catalogue/CatalogueModels';
import { DesignLimits, ElementBounds } from '../../domain/design/DesignBounds';
import type { CatalogueBinding, DesignElement } from '../../domain/design/EditorModels';
import BoundedNumberField from './BoundedNumberField.vue';
import BoundedSliderField from './BoundedSliderField.vue';
import ImageElementControls from './ImageElementControls.vue';
import ProductBindingControls from './ProductBindingControls.vue';
import RequiredTextField from './RequiredTextField.vue';
import TextElementControls from './TextElementControls.vue';

/** Defines props for the selected element's inspector. */
interface ElementInspectorPanelProps {
  readonly element?: DesignElement;
  readonly products: ReadonlyArray<ProductDetail>;
  readonly productOptions: ReadonlyArray<{ value: string; label: string }>;
  /** The photos an image element can show. */
  readonly images: ReadonlyArray<ProductMedia>;
  readonly isBusy: boolean;
}

/** Renders the selected element's name, frame and type settings, and its commands. */
defineOptions({ name: 'ElementInspectorPanel' });
const FrameFields = ['x', 'y', 'width', 'height'] as const;
/** The turn the slider offers, in degrees; the model takes a whole turn either way. @internal */
const RotationSliderBounds = { min: -180, max: 180 };
/** The step of the opacity slider. @internal */
const OpacityStep = 0.05;
const props = withDefaults(defineProps<ElementInspectorPanelProps>(), { element: undefined });
const emit = defineEmits<{
  /** Quick edits of one element sharing a `field` belong to one undo step. */
  edit: [id: string, patch: Partial<DesignElement>, field?: string];
  bind: [id: string, binding: CatalogueBinding];
  unlink: [id: string];
  replace: [id: string, sha256: string];
  duplicate: [];
  remove: [id: string];
  reorder: [id: string, delta: number];
}>();
const { t } = useUiLocale();
const headingId = useId();

/** Edits the element the controls were drawn for, also when the selection has just moved on. */
function edit(patch: Partial<DesignElement>, field?: string): void {
  if (props.element) emit('edit', props.element.id, patch, field);
}
</script>

<template>
  <Card
    v-bind="{ role: 'complementary', 'aria-labelledby': headingId }"
    radius="2xl"
    class="inspector @container min-w-0 p-3.5"
  >
    <h2 :id="headingId" class="mb-3 font-editorial text-[21px] leading-normal font-normal">
      {{ t('Selected element') }}
    </h2>
    <p v-if="!props.element" class="text-xs leading-relaxed text-muted-foreground">
      {{ t('Select text or an image on the page to edit it.') }}
    </p>
    <fieldset
      v-else
      :disabled="props.isBusy"
      class="grid min-w-0 content-start gap-3 @lg:grid-cols-[repeat(auto-fit,minmax(180px,1fr))]"
    >
      <RequiredTextField
        :key="props.element.id"
        :label="t('Label')"
        :model-value="props.element.label"
        :maxlength="DesignLimits.LabelLength"
        @update:model-value="(label) => edit({ label })"
      />
      <CheckboxField
        :model-value="!!props.element.locked"
        :label="t('Lock element')"
        @update:model-value="(locked) => edit({ locked })"
      />
      <div class="grid grid-cols-2 gap-2">
        <BoundedNumberField
          v-for="field in FrameFields"
          :key="`${props.element.id}:${field}`"
          :label="`${t(field)} (mm)`"
          :model-value="props.element[field]"
          :bounds="ElementBounds[field]"
          @update:model-value="(value) => edit({ [field]: value }, field)"
        />
      </div>
      <BoundedSliderField
        :label="t('Rotation')"
        :model-value="props.element.rotation ?? 0"
        :bounds="RotationSliderBounds"
        @update:model-value="(rotation) => edit({ rotation }, 'rotation')"
      />
      <BoundedSliderField
        :label="t('Opacity')"
        :model-value="props.element.opacity ?? 1"
        :bounds="ElementBounds.opacity"
        :step="OpacityStep"
        @update:model-value="(opacity) => edit({ opacity }, 'opacity')"
      />
      <template v-if="props.element.type === 'text'">
        <TextElementControls :element="props.element" @edit="edit" />
        <ProductBindingControls
          :binding="props.element.binding"
          :products="props.products"
          :product-options="props.productOptions"
          @bind="(binding) => props.element && emit('bind', props.element.id, binding)"
          @unlink="props.element && emit('unlink', props.element.id)"
        />
      </template>
      <ImageElementControls
        v-else-if="props.element.type === 'image'"
        :element="props.element"
        :images="props.images"
        :product-options="props.productOptions"
        @edit="edit"
        @replace="(sha256) => props.element && emit('replace', props.element.id, sha256)"
      />
      <Field v-else :label="t('Fill color')">
        <ColorPicker
          :model-value="props.element.background ?? '#d1c3af'"
          trigger-variant="swatch"
          @update:model-value="(background) => background && edit({ background }, 'background')"
        />
      </Field>
      <div class="flex flex-wrap gap-2 pointer-coarse:gap-3">
        <Button variant="outline" tone="neutral" size="sm" @click="emit('duplicate')">{{ t('Duplicate') }}</Button>
        <Button variant="ghost" tone="danger" size="sm" @click="emit('remove', props.element.id)">
          {{ t('Remove') }}
        </Button>
        <Button variant="ghost" tone="neutral" size="sm" @click="emit('reorder', props.element.id, 1)">
          {{ t('Bring forward') }}
        </Button>
        <Button variant="ghost" tone="neutral" size="sm" @click="emit('reorder', props.element.id, -1)">
          {{ t('Send backward') }}
        </Button>
      </div>
    </fieldset>
  </Card>
</template>
