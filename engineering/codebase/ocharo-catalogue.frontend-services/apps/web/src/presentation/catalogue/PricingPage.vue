<script setup lang="ts">
import { useIdentitySession } from '../../application/common/UseIdentitySession';
const { canEdit: sessionCanEdit } = useIdentitySession();
import { useRefresh } from '@wod-sdk-beta/fe/query';
import { SkeletonStateGroup, SkeletonStateSlot } from '@wod-sdk-beta/fe/presentation/feedback';
import RefreshButton from '../common/RefreshButton.vue';
import TableSkeletonRows from '../common/TableSkeletonRows.vue';
import ResultEmpty from '../common/ResultEmpty.vue';
import { computed, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import { InertPill, Card } from '@wod-sdk-beta/fe/presentation/display';
import { NumberInput } from '@wod-sdk-beta/fe/presentation/forms';
import { useCatalogueSettings, usePriceSheet, useProductList } from '../../application/catalogue';
import { formatUzs } from '../../domain/catalogue/CatalogueRules';
import StatusBadge from './components/StatusBadge.vue';
import { useUiLocale } from '../../application/shared/UseUiLocale';

/** Every price on one sheet; edits save per cell with revision checks. */
defineOptions({ name: 'PricingPage' });
const settings = useCatalogueSettings();
const list = useProductList();
const sheet = usePriceSheet();
const { t } = useUiLocale();
const { refresh, refreshing } = useRefresh(() => list.load());
const resultBusy = computed(() => list.loading.value || refreshing.value);
async function commit(id: string, tier: 'retail' | 'wholesale', event: Event, previous: number | null) {
  if (resultBusy.value || sheet.saving.value !== null) return;
  const raw = (event.target as HTMLInputElement).value.replace(/\s/g, '');
  if (raw === '' || Number(raw) === previous) return;
  if (await sheet.setPrice(id, tier, Number(raw))) await list.load();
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
      <RefreshButton :busy="resultBusy" :disabled="sheet.saving.value !== null" @refresh="refresh" />
    </div>
    <div class="catalogue-result-region">
      <SkeletonStateGroup :is-loading="resultBusy" :label="t('Loading prices')">
        <ResultEmpty
          v-if="!list.products.value.length && (list.loaded.value || !resultBusy)"
          :label="list.loaded.value ? t('No products found.') : t('Content unavailable')"
        />
        <Card v-else radius="2xl" class="overflow-x-auto">
          <table class="w-full min-w-[760px] text-sm">
            <thead class="bg-muted/60 text-left text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
              <tr>
                <th class="px-4 py-3 font-semibold">{{ t('Product') }}</th>
                <th class="px-4 py-3 font-semibold">{{ t('Type') }}</th>
                <th class="px-4 py-3 font-semibold">{{ t('Status') }}</th>
                <th class="px-4 py-3 font-semibold">{{ t('1 piece') }}</th>
                <th class="px-4 py-3 font-semibold">{{ t('Wholesale (10+)') }}</th>
                <th class="px-4 py-3 font-semibold">{{ t('Price status') }}</th>
              </tr>
            </thead>
            <tbody>
              <TableSkeletonRows v-if="resultBusy && !list.loaded.value" :columns="6" />
              <tr v-for="p in list.products.value" :key="p.id" class="border-t border-border hover:bg-background">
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
                      ><span class="font-semibold">{{ p.nameUz ?? p.id }}</span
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
                <td class="px-4 py-2">
                  <SkeletonStateSlot class="catalogue-value" :is-block="true">
                    <NumberInput
                      :model-value="p.retailPrice"
                      min="0"
                      :step="1000"
                      class="w-36"
                      :aria-label="t('Retail price for {product}', { product: p.id })"
                      :is-disabled="!sessionCanEdit || sheet.saving.value !== null || resultBusy"
                      @change="commit(p.id, 'retail', $event, p.retailPrice)"
                    />
                  </SkeletonStateSlot>
                </td>
                <td class="px-4 py-2">
                  <SkeletonStateSlot class="catalogue-value" :is-block="true">
                    <NumberInput
                      :model-value="p.wholesalePrice !== p.retailPrice ? p.wholesalePrice : null"
                      min="0"
                      :step="1000"
                      class="w-36"
                      :aria-label="t('Wholesale price for {product}', { product: p.id })"
                      :is-disabled="!sessionCanEdit || sheet.saving.value !== null || resultBusy"
                      @change="commit(p.id, 'wholesale', $event, p.wholesalePrice)"
                    />
                  </SkeletonStateSlot>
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
