<script setup lang="ts">
import { computed } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { CheckboxField, Field, NumberInput, TextInput } from '@wod-sdk-beta/fe/presentation/forms';
import { CatalogueLimits } from '../../../domain/catalogue/CatalogueLimits';
import type { ProductPricing } from '../../../domain/catalogue/CatalogueModels';
import { formatUzs } from '../../../domain/catalogue/CatalogueRules';
import { PricingExtensions, QuantityBand } from '../../../domain/catalogue/PricingExtensions';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
defineOptions({ name: 'PriceTiersEditor' });
const pricing = defineModel<ProductPricing | null>({ required: true });
const { t } = useUiLocale();
const priceOf = (band: QuantityBand) => PricingExtensions.priceOf(pricing.value, band) ?? 0;
const bands = computed(() => [
  { band: QuantityBand.Retail, label: t('1–9 pieces · UZS per piece'), price: priceOf(QuantityBand.Retail) },
  { band: QuantityBand.Wholesale, label: t('10+ pieces · UZS per piece'), price: priceOf(QuantityBand.Wholesale) },
]);
const legacy = computed(() => !!pricing.value && !PricingExtensions.isStandard(pricing.value));
function setPrice(band: QuantityBand, value: number | null) {
  if (pricing.value) pricing.value = PricingExtensions.withPrices(pricing.value, { [band]: value ?? 0 });
}
function enable() {
  pricing.value = PricingExtensions.withPrices(null);
}
function confirm(value: boolean) {
  if (!pricing.value) return;
  if (legacy.value) pricing.value = PricingExtensions.withPrices(pricing.value);
  pricing.value.status = value ? 'confirmed' : 'draft';
}
</script>
<template>
  <div v-if="!pricing" class="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">
    {{ t('No price entered.') }}
    <Button variant="outline" tone="neutral" class="ml-3" @click="enable">{{ t('Add prices') }}</Button>
  </div>
  <div v-else class="space-y-4">
    <div class="grid gap-4 sm:grid-cols-2">
      <Field v-for="{ band, label, price } in bands" :key="band" :label="label" :helper="formatUzs(price)">
        <NumberInput
          :model-value="price"
          min="0"
          :max="CatalogueLimits.UnitPrice"
          @update:model-value="setPrice(band, $event)"
        />
      </Field>
    </div>
    <p v-if="legacy" class="text-sm text-warning">
      {{ t('Editing or confirming prices applies the 1–9 and 10+ quantity bands.') }}
    </p>
    <div class="flex flex-wrap items-center gap-3">
      <CheckboxField
        :model-value="pricing.status === 'confirmed'"
        :label="t('Prices confirmed by the owner')"
        @update:model-value="confirm"
      />
      <Button variant="ghost" tone="danger" class="ml-auto" @click="pricing = null">
        {{ t('Remove prices') }}
      </Button>
    </div>
    <p class="text-xs text-muted-foreground">
      {{ t('Changing a price resets its confirmation. Only confirmed prices appear publicly.') }}
    </p>
    <Field :label="t('Price note')">
      <TextInput
        :model-value="pricing.wording ?? ''"
        :maxlength="CatalogueLimits.TextLength"
        @update:model-value="pricing.wording = $event"
      />
    </Field>
  </div>
</template>
