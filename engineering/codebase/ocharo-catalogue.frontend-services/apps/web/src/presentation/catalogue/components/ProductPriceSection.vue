<script setup lang="ts">
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import type { ProductPricing } from '../../../domain/catalogue/CatalogueModels';
import PriceTiersEditor from './PriceTiersEditor.vue';

interface ProductPriceSectionProps {
  readonly pricing: ProductPricing | null;
}

/** Renders the product's price bands. */
defineOptions({ name: 'ProductPriceSection' });
const props = defineProps<ProductPriceSectionProps>();
const emit = defineEmits<{ update: [pricing: ProductPricing | null] }>();
const { t } = useUiLocale();
</script>

<template>
  <Card v-bind="{ role: 'region', 'aria-labelledby': 'price-heading' }" radius="2xl" padding="xl">
    <h2 id="price-heading" class="mb-4 font-editorial text-2xl">{{ t('Price') }}</h2>
    <PriceTiersEditor :model-value="props.pricing" @update:model-value="emit('update', $event)" />
  </Card>
</template>
