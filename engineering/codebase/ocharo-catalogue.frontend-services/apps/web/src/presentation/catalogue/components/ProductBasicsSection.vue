<script setup lang="ts">
import { Card, LabelText } from '@wod-sdk-beta/fe/presentation/display';
import { NumberInput, TextAreaInput, TextInput } from '@wod-sdk-beta/fe/presentation/forms';
import { useCatalogueSettings } from '../../../application/catalogue';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import { CatalogueLimits, SortOrderBounds, toSortOrder } from '../../../domain/catalogue/CatalogueLimits';
import type { ProductInput } from '../../../domain/catalogue/CatalogueModels';
import CatalogueSelect from '../../common/CatalogueSelect.vue';
import ProductStatusPicker from './ProductStatusPicker.vue';
import TagInput from './TagInput.vue';

interface ProductBasicsSectionProps {
  readonly draft: ProductInput;
  /** Whether the product is not saved yet, so its type and variant code are still open. */
  readonly isNew: boolean;
}

/** Renders the product's type, status, order, design family, codes and internal note. */
defineOptions({ name: 'ProductBasicsSection' });
const props = defineProps<ProductBasicsSectionProps>();
const emit = defineEmits<{ update: [fields: Partial<ProductInput>] }>();
const settings = useCatalogueSettings();
const { t, uiLocale } = useUiLocale();
</script>

<template>
  <Card v-bind="{ role: 'region', 'aria-labelledby': 'basics-heading' }" radius="2xl" padding="xl">
    <h2 id="basics-heading" class="font-editorial text-2xl">{{ t('Basics') }}</h2>
    <div class="mt-4 grid gap-4 sm:grid-cols-2">
      <div>
        <LabelText for="garment" class="mb-1.5 block">{{ t('Garment type') }}</LabelText>
        <CatalogueSelect
          id="garment"
          :model-value="props.draft.garmentType"
          :disabled="!props.isNew"
          :label="t('Garment type')"
          :options="settings.garmentTypes.value.map((g) => ({ value: g.key, label: g[uiLocale] }))"
          @update:model-value="emit('update', { garmentType: $event })"
        />
      </div>
      <div>
        <p class="mb-1.5 text-sm font-medium">{{ t('Status') }}</p>
        <ProductStatusPicker
          :model-value="props.draft.status"
          @update:model-value="emit('update', { status: $event })"
        />
      </div>
      <div v-if="props.isNew">
        <LabelText for="variant" class="mb-1.5 block">{{ t('Variant code (blank = automatic)') }}</LabelText>
        <TextInput
          id="variant"
          :model-value="props.draft.variantCode ?? ''"
          :maxlength="CatalogueLimits.VariantCodeLength"
          placeholder="v17"
          @update:model-value="emit('update', { variantCode: $event })"
        />
      </div>
      <div>
        <LabelText for="sort" class="mb-1.5 block">{{ t('Display order') }}</LabelText>
        <NumberInput
          id="sort"
          :model-value="props.draft.sortOrder"
          :min="SortOrderBounds.min"
          :max="SortOrderBounds.max"
          @update:model-value="emit('update', { sortOrder: toSortOrder($event) })"
        />
      </div>
      <div>
        <LabelText for="design" class="mb-1.5 block">{{ t('Design family') }}</LabelText>
        <TextInput
          id="design"
          :model-value="props.draft.designId ?? ''"
          :maxlength="CatalogueLimits.DesignFamilyLength"
          :placeholder="t('Optional')"
          @update:model-value="emit('update', { designId: $event })"
        />
      </div>
    </div>
    <div class="mt-4 grid gap-4 sm:grid-cols-2">
      <TagInput
        :model-value="props.draft.sizes"
        :label="t('Sizes')"
        :suggestions="settings.settings.value?.sizePreset"
        :ordered-sizes="true"
        :max-length="CatalogueLimits.SizeLength"
        :max="CatalogueLimits.Codes"
        @update:model-value="emit('update', { sizes: $event })"
      />
      <TagInput
        :model-value="props.draft.tags"
        :label="t('Tags')"
        :placeholder="t('spring, wedding, new…')"
        :max-length="CatalogueLimits.CodeLength"
        :max="CatalogueLimits.Codes"
        @update:model-value="emit('update', { tags: $event })"
      />
      <TagInput
        :model-value="props.draft.fabricCodes"
        :label="t('Fabric codes')"
        :max-length="CatalogueLimits.CodeLength"
        :max="CatalogueLimits.Codes"
        @update:model-value="emit('update', { fabricCodes: $event })"
      />
      <TagInput
        :model-value="props.draft.decorationCodes"
        :label="t('Decoration codes')"
        :max-length="CatalogueLimits.CodeLength"
        :max="CatalogueLimits.Codes"
        @update:model-value="emit('update', { decorationCodes: $event })"
      />
    </div>
    <div class="mt-4">
      <LabelText for="notes" class="mb-1.5 block">{{ t('Internal note (not printed)') }}</LabelText>
      <TextAreaInput
        id="notes"
        :rows="2"
        :model-value="props.draft.notes ?? ''"
        :maxlength="CatalogueLimits.DescriptionLength"
        @update:model-value="emit('update', { notes: $event })"
      />
    </div>
  </Card>
</template>
