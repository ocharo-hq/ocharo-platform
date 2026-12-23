<script setup lang="ts">
import { computed } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import type { ProductMedia } from '../../domain/catalogue/CatalogueModels';
import { mediaPreviewUrl, mediaUrl } from '../../domain/design/CatalogueDesign';
import { ElementBounds } from '../../domain/design/DesignBounds';
import type { DesignElement } from '../../domain/design/EditorModels';
import CatalogueSelect from '../common/CatalogueSelect.vue';
import BoundedSliderField from './BoundedSliderField.vue';

/** Defines props for the controls of an image element. */
interface ImageElementControlsProps {
  readonly element: DesignElement;
  /** The photos the image can show: its product's, in the catalogue's image group. */
  readonly images: ReadonlyArray<ProductMedia>;
  readonly productOptions: ReadonlyArray<{ value: string; label: string }>;
}

/** Renders an image element's fit, zoom, crop, product and photo. */
defineOptions({ name: 'ImageElementControls' });
/** The step of the zoom slider. @internal */
const ZoomStep = 0.05;
const props = defineProps<ImageElementControlsProps>();
const emit = defineEmits<{
  /** Quick edits sharing a `field` belong to one undo step. */
  edit: [patch: Partial<DesignElement>, field?: string];
  replace: [sha256: string];
}>();
const { t } = useUiLocale();
const fits = computed(() => [
  { value: 'contain', label: t('Fit image') },
  { value: 'cover', label: t('Fill frame') },
]);
const isShown = (image: ProductMedia) => props.element.src?.startsWith(mediaUrl(image)) ?? false;
</script>

<template>
  <CatalogueSelect
    :model-value="props.element.fit ?? 'contain'"
    :options="fits"
    :label="t('Image fit')"
    @update:model-value="(value) => emit('edit', { fit: value as DesignElement['fit'] })"
  />
  <BoundedSliderField
    :label="t('Image zoom')"
    :model-value="props.element.zoom ?? 1"
    :bounds="ElementBounds.zoom"
    :step="ZoomStep"
    @update:model-value="(zoom) => emit('edit', { zoom }, 'zoom')"
  />
  <BoundedSliderField
    :label="t('Horizontal crop')"
    :model-value="props.element.cropX ?? 50"
    :bounds="ElementBounds.cropX"
    @update:model-value="(cropX) => emit('edit', { cropX }, 'cropX')"
  />
  <BoundedSliderField
    :label="t('Vertical crop')"
    :model-value="props.element.cropY ?? 50"
    :bounds="ElementBounds.cropY"
    @update:model-value="(cropY) => emit('edit', { cropY }, 'cropY')"
  />
  <CatalogueSelect
    :model-value="props.element.productId ?? ''"
    :options="props.productOptions"
    :label="t('Image product')"
    @update:model-value="(value) => emit('edit', { productId: value || undefined })"
  />
  <div v-if="props.images.length" class="image-picker grid grid-cols-3 gap-1.5">
    <Button
      v-for="image in props.images"
      :key="image.id"
      variant="outline"
      tone="neutral"
      size="sm"
      :class="['h-auto p-1', { 'ring-2 ring-primary': isShown(image) }]"
      :aria-pressed="isShown(image)"
      :title="image.alt || image.fileName"
      @click="emit('replace', image.sha256)"
    >
      <img
        :src="mediaPreviewUrl(image)"
        :alt="image.alt || image.fileName"
        loading="lazy"
        decoding="async"
        class="h-[70px] w-full object-contain"
      />
    </Button>
  </div>
  <p v-else class="text-xs leading-relaxed text-muted-foreground">
    {{ t('No active images in this product group.') }}
  </p>
</template>
