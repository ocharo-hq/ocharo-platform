<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import { RefreshButton } from '@wod-sdk-beta/fe/presentation/actions';
import { Card, InertPill } from '@wod-sdk-beta/fe/presentation/display';
import { SkeletonStateGroup, SkeletonStateSlot } from '@wod-sdk-beta/fe/presentation/feedback';
import { InputState, NumberInput } from '@wod-sdk-beta/fe/presentation/forms';
import { useRefresh } from '@wod-sdk-beta/fe/query';
import { useCatalogueSettings, usePriceSheet, useProductList } from '../../application/catalogue';
import { usePriceRecovery } from '../../application/catalogue/UsePriceRecovery';
import { useIdentitySession } from '../../application/common/UseIdentitySession';
import { useUnsavedGuard } from '../../application/common/UseUnsavedGuard';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { CatalogueLimits } from '../../domain/catalogue/CatalogueLimits';
import type { ProductSummary } from '../../domain/catalogue/CatalogueModels';
import { formatUzs } from '../../domain/catalogue/CatalogueRules';
import { QuantityBand } from '../../domain/catalogue/PricingExtensions';
import { ProductNameExtensions } from '../../domain/catalogue/ProductNameExtensions';
import RecoveryNotice from '../common/RecoveryNotice.vue';
import ResultEmpty from '../common/ResultEmpty.vue';
import TableSkeletonRows from '../common/TableSkeletonRows.vue';
import StatusBadge from './components/StatusBadge.vue';

/** Renders every price on one sheet, each cell saved on its own. */
defineOptions({ name: 'PricingPage' });
const settings = useCatalogueSettings();
const list = useProductList();
const sheet = usePriceSheet();
const { t } = useUiLocale();
const { canEdit: sessionCanEdit } = useIdentitySession();
const { offered: keptPrices, restore: restoreKept, discard: discardKept } = usePriceRecovery(sheet, list);
/** Editing waits for the answer about kept prices, so typing cannot replace them. */
const canEdit = computed(() => sessionCanEdit.value && !keptPrices.value);
// Leaving for a place in the app saves the prices, all but one out of range; closing or reloading the tab asks first.
useUnsavedGuard(() => sheet.unsettled.value, { allow: () => !sheet.isRefused.value });
const { refresh, refreshing } = useRefresh(() => list.load());
const resultBusy = computed(() => list.loading.value || refreshing.value);
const products = computed(() => sheet.rows(list.products.value));
/** The two price cells of a row and what each is called. */
const bands: ReadonlyArray<{ readonly band: QuantityBand; readonly label: string; readonly column: string }> = [
  { band: QuantityBand.Retail, label: 'Retail price for {product}', column: '1 piece' },
  { band: QuantityBand.Wholesale, label: 'Wholesale price for {product}', column: 'Wholesale (10+)' },
];
/** What restoring saves: each kept price with its product and column. */
const keptNote = computed(() => {
  const names = new Map(products.value.map((row) => [row.id, ProductNameExtensions.resolveListed(row)]));
  const prices = (keptPrices.value ?? []).map(({ productId, band, value }) =>
    [names.get(productId) ?? productId, t(bands.find((item) => item.band === band)!.column), formatUzs(value)].join(
      ' · ',
    ),
  );
  return t('Restoring saves them as draft prices: {prices}', { prices: prices.join('; ') });
});
/** Saves a changed cell shortly; an emptied or unchanged one shows the stored price again. */
function commit(row: ProductSummary, band: QuantityBand, event: Event) {
  const input = event.target as HTMLInputElement;
  const raw = input.value.replace(/\s/g, '');
  const price = raw === '' ? null : Number(raw);
  if (resultBusy.value || !sheet.commit(row, band, price)) input.value = String(sheet.shown(row, band) ?? '');
}
onMounted(() => list.load());
</script>

<template>
  <section>
    <!-- The top bar names the page (developer, 2026-11-21): the heading stays for screen readers only. -->
    <h1 class="sr-only">{{ t('Prices') }}</h1>
    <div class="flex flex-wrap items-center justify-between gap-4">
      <p class="max-w-2xl text-sm text-muted-foreground">
        {{ t('Edit a cell and press Enter or click elsewhere to save a draft price.') }}
        {{ t('Select products on the Products page to apply a percentage adjustment.') }}
      </p>
      <RefreshButton size="md" :is-refreshing="resultBusy" :is-disabled="sheet.unsettled.value" @click="refresh" />
    </div>
    <RecoveryNotice
      v-if="keptPrices"
      class="mt-6 rounded-xl border"
      :message="t('This tab kept prices that were not saved.')"
      :note="keptNote"
      @restore="restoreKept"
      @discard="discardKept"
    />
    <div class="catalogue-result-region">
      <SkeletonStateGroup :is-loading="resultBusy" :label="t('Loading prices')">
        <ResultEmpty
          v-if="!products.length && (list.loaded.value || !resultBusy)"
          :label="list.loaded.value ? t('No products found.') : t('Content unavailable')"
        />
        <Card v-else radius="2xl" class="overflow-x-auto">
          <table class="w-full min-w-[760px] text-sm">
            <thead class="bg-muted/60 text-left text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
              <tr>
                <th class="px-4 py-3 font-semibold">{{ t('Product') }}</th>
                <th class="px-4 py-3 font-semibold">{{ t('Type') }}</th>
                <th class="px-4 py-3 font-semibold">{{ t('Status') }}</th>
                <th v-for="{ band, column } in bands" :key="band" class="px-4 py-3 font-semibold">{{ t(column) }}</th>
                <th class="px-4 py-3 font-semibold">{{ t('Price status') }}</th>
              </tr>
            </thead>
            <tbody>
              <TableSkeletonRows v-if="resultBusy && !list.loaded.value" :columns="6" />
              <tr v-for="p in products" :key="p.id" class="border-t border-border hover:bg-background">
                <td class="px-4 py-2">
                  <RouterLink
                    :to="`/products/${p.id}`"
                    class="flex items-center gap-3 hover:text-primary-soft-foreground"
                  >
                    <img
                      v-if="p.primaryPreviewUrl"
                      :src="p.primaryPreviewUrl"
                      alt=""
                      class="h-12 w-9 object-contain"
                      loading="lazy"
                    />
                    <span
                      ><span class="font-semibold">{{ ProductNameExtensions.resolveListed(p) ?? p.id }}</span
                      ><br /><span class="text-xs text-muted-foreground">{{ p.id }}</span></span
                    >
                  </RouterLink>
                </td>
                <td class="px-4 py-2">
                  <SkeletonStateSlot class="catalogue-value" :is-block="true">{{
                    settings.garmentName(p.garmentType)
                  }}</SkeletonStateSlot>
                </td>
                <td class="px-4 py-2">
                  <SkeletonStateSlot class="catalogue-value" :is-block="true"
                    ><StatusBadge :status="p.status"
                  /></SkeletonStateSlot>
                </td>
                <td v-for="{ band, label } in bands" :key="band" class="px-4 py-2 align-top">
                  <SkeletonStateSlot class="catalogue-value" :is-block="true">
                    <NumberInput
                      :model-value="sheet.shown(p, band)"
                      min="0"
                      :max="CatalogueLimits.UnitPrice"
                      :step="1000"
                      :state="sheet.problem(p, band) ? InputState.Invalid : InputState.Default"
                      class="w-36"
                      :aria-label="t(label, { product: p.id })"
                      :is-disabled="!canEdit || sheet.isSaving(p, band) || resultBusy"
                      @update:model-value="sheet.edit(p, band, $event)"
                      @change="commit(p, band, $event)"
                      @blur="sheet.release(p, band)"
                    />
                  </SkeletonStateSlot>
                  <p v-if="sheet.problem(p, band)" role="alert" class="mt-1 w-36 text-xs text-destructive">
                    {{ sheet.problem(p, band) }}
                  </p>
                  <p
                    v-else-if="sheet.isDerived(p, band)"
                    role="status"
                    class="mt-1 w-36 text-xs text-warning-soft-foreground"
                  >
                    {{ t('Saved as {price} unless you type a price.', { price: formatUzs(0) }) }}
                  </p>
                </td>
                <td class="px-4 py-2 text-xs">
                  <SkeletonStateSlot class="catalogue-value" :is-block="true">
                    <InertPill v-if="p.pricingStatus === 'confirmed'" variant="success" size="sm">{{
                      t('Confirmed')
                    }}</InertPill>
                    <InertPill v-else-if="p.pricingStatus === 'draft'" variant="warning" size="sm">{{
                      t('Draft')
                    }}</InertPill>
                    <span v-else class="text-muted-foreground">{{ t('No price') }}</span>
                    <span class="ml-2 text-muted-foreground">{{ formatUzs(p.retailPrice) }}</span>
                  </SkeletonStateSlot>
                </td>
              </tr>
            </tbody>
          </table>
        </Card>
      </SkeletonStateGroup>
    </div>
  </section>
</template>
