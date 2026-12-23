<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import { Save } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button, RefreshButton } from '@wod-sdk-beta/fe/presentation/actions';
import { Card, InertPill, type InertPillVariant } from '@wod-sdk-beta/fe/presentation/display';
import { SkeletonStateGroup, SkeletonStateSlot } from '@wod-sdk-beta/fe/presentation/feedback';
import { CheckboxInput, InputState, NumberInput } from '@wod-sdk-beta/fe/presentation/forms';
import { useRefresh } from '@wod-sdk-beta/fe/query';
import { useCatalogueSettings, useStockSheet } from '../../application/catalogue';
import type { StockSheetItem } from '../../application/catalogue/UseStockSheet';
import { requestConfirmation } from '../../application/common/UseFeedback';
import { useIdentitySession } from '../../application/common/UseIdentitySession';
import { useUnsavedGuard } from '../../application/common/UseUnsavedGuard';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { CatalogueLimits } from '../../domain/catalogue/CatalogueLimits';
import { ProductNameExtensions } from '../../domain/catalogue/ProductNameExtensions';
import { orderProductSizes } from '../../domain/catalogue/ProductSizes';
import { StockRowExtensions, type StockDifference } from '../../domain/catalogue/StockRowExtensions';
import RecoveryNotice from '../common/RecoveryNotice.vue';
import ResultEmpty from '../common/ResultEmpty.vue';
import TableSkeletonRows from '../common/TableSkeletonRows.vue';
import UnpublishedSign from '../releases/components/UnpublishedSign.vue';
import RevisionConflict, { type ConflictField } from './RevisionConflict.vue';

/** Renders the pieces on hand per size, which decide what the public feed calls available. */
defineOptions({ name: 'StockPage' });
const sheet = useStockSheet();
const settings = useCatalogueSettings();
const { t } = useUiLocale();
const { canEdit: sessionCanEdit } = useIdentitySession();
const { offered: keptEdits, restore: restoreKept, discard: discardKept } = sheet.recovery;
/** Editing waits for the answer about kept edits, so typing cannot replace them. */
const canEdit = computed(() => sessionCanEdit.value && !keptEdits.value);
useUnsavedGuard(() => sheet.dirtyCount.value > 0);
const { refresh: refreshRows, refreshing } = useRefresh(() => sheet.load());
const resultBusy = computed(() => sheet.loading.value || refreshing.value);
async function refresh() {
  if (resultBusy.value || sheet.busy.value || sheet.rows.value.some((item) => item.saving)) return;
  if (
    sheet.dirtyCount.value &&
    !(await requestConfirmation(t('Discard unsaved changes?'), { confirmLabel: t('Discard changes') }))
  )
    return;
  await refreshRows();
}
const availabilityLabels = computed<Record<string, string>>(() => ({
  'in-stock': t('In stock'),
  'sold-out': t('Sold out'),
  'made-to-order': t('Made to order'),
  unknown: t('Stock not tracked'),
}));
const allSizes = computed(() =>
  orderProductSizes(
    sheet.rows.value.flatMap((item) => item.row.sizes),
    settings.settings.value?.sizePreset,
  ),
);
const stockColumns = computed(() => (allSizes.value.length ? allSizes.value : ['S', 'M', 'L']));
const tone: Record<string, InertPillVariant> = {
  'in-stock': 'success',
  'sold-out': 'danger',
  'made-to-order': 'brand',
  unknown: 'neutral',
};
const isOverLimit = (item: StockSheetItem, size: string) =>
  (item.row.stock?.[size] ?? 0) > CatalogueLimits.StockPerSize;
/** The facts of a refused row as the panel shows them: those in dispute, then the edits that found no place. */
function conflictFields(item: StockSheetItem): ConflictField[] {
  if (!item.conflict) return [];
  const describe = (difference: StockDifference, suffix = ''): ConflictField => {
    const text = (value: number | boolean | null) => {
      if (typeof value !== 'boolean') return value === null ? '' : String(value);
      if (difference.field === 'tracked') return value ? t('Tracked') : t('Not tracked');
      return value ? t('Yes') : t('No');
    };
    const labels = {
      size: t('Size {size}', { size: difference.size ?? '' }),
      tracked: t('Tracking'),
      madeToOrder: t('Made to order'),
    };
    return {
      key: `${difference.key}${suffix}`,
      label: `${labels[difference.field]}${suffix}`,
      mine: text(difference.mine),
      theirs: text(difference.theirs),
    };
  };
  return [
    ...StockRowExtensions.differences(item.row, item.conflict.theirs).map((difference) => describe(difference)),
    ...item.conflict.lost.map((difference) => describe(difference, ` (${t('not kept')})`)),
  ];
}
onMounted(() => sheet.load());
</script>

<template>
  <section>
    <!-- The top bar names the page (developer, 2026-11-21): the heading stays for screen readers only. -->
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 class="sr-only">{{ t('Stock') }}</h1>
        <p class="max-w-2xl text-sm text-muted-foreground">
          {{ t('Pieces by size') }}:
          <SkeletonStateSlot class="catalogue-value" :is-loading="!sheet.loaded.value && resultBusy">{{
            sheet.loaded.value ? sheet.total.value : '—'
          }}</SkeletonStateSlot>
          · {{ t('Only availability is public; exact quantities stay private.') }}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <UnpublishedSign />
        <RefreshButton
          size="md"
          :is-refreshing="resultBusy"
          :is-disabled="sheet.busy.value || sheet.rows.value.some((item) => item.saving)"
          @click="refresh"
        />
        <Button
          :is-disabled="!canEdit || sheet.dirtyCount.value === 0 || resultBusy"
          :is-loading="sheet.busy.value"
          @click="sheet.saveAll()"
        >
          <template #leading><Icon :icon="Save" :size="15" /></template>
          {{ t('Save changes ({count})', { count: sheet.dirtyCount.value }) }}
        </Button>
      </div>
    </div>
    <RecoveryNotice
      v-if="keptEdits"
      class="mt-6 rounded-xl border"
      :message="t('This tab kept stock changes that were not saved.')"
      @restore="restoreKept"
      @discard="discardKept"
    />
    <div class="catalogue-result-region">
      <SkeletonStateGroup :is-loading="resultBusy" :label="t('Loading stock')">
        <ResultEmpty
          v-if="!sheet.rows.value.length && (sheet.loaded.value || !resultBusy)"
          :label="sheet.loaded.value ? t('No products found.') : t('Content unavailable')"
        />
        <Card v-else radius="2xl" class="@container overflow-x-auto">
          <table class="w-full min-w-[900px] text-sm">
            <thead class="bg-muted/60 text-left text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
              <tr>
                <th class="px-4 py-3 font-semibold">{{ t('Product') }}</th>
                <th class="px-2 py-3 font-semibold">{{ t('Tracking') }}</th>
                <th v-for="size in stockColumns" :key="size" class="w-28 px-1 py-3 text-center font-semibold">
                  {{ size }}
                </th>
                <th class="px-4 py-3 font-semibold">{{ t('Status') }}</th>
                <th class="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody>
              <TableSkeletonRows v-if="resultBusy && !sheet.loaded.value" :columns="stockColumns.length + 4" />
              <template v-for="item in sheet.rows.value" :key="item.row.id">
                <tr :class="['border-t border-border', sheet.isDirty(item) ? 'bg-warning-soft/40' : '']">
                  <td class="px-4 py-2">
                    <RouterLink
                      :to="`/products/${item.row.id}`"
                      class="flex items-center gap-3 hover:text-primary-soft-foreground"
                    >
                      <img
                        v-if="item.row.previewUrl"
                        :src="item.row.previewUrl"
                        alt=""
                        class="h-12 w-9 max-w-none object-contain"
                        loading="lazy"
                      />
                      <span>
                        <span class="block font-semibold">{{
                          ProductNameExtensions.resolveListed(item.row) ?? item.row.id
                        }}</span>
                        <span class="block text-xs text-muted-foreground">{{ item.row.id }}</span>
                      </span>
                    </RouterLink>
                  </td>
                  <td class="px-2 py-2 text-xs">
                    <label class="flex items-center gap-1.5"
                      ><SkeletonStateSlot class="catalogue-value"
                        ><CheckboxInput
                          size="sm"
                          :model-value="item.row.stock !== null"
                          :is-disabled="!canEdit || item.saving || resultBusy"
                          @update:model-value="sheet.track(item, $event)" /></SkeletonStateSlot
                      >{{ t('Track quantities') }}</label
                    >
                    <label class="mt-1 flex items-center gap-1.5"
                      ><SkeletonStateSlot class="catalogue-value"
                        ><CheckboxInput
                          v-model="item.row.madeToOrder"
                          size="sm"
                          :is-disabled="!canEdit || item.saving || resultBusy" /></SkeletonStateSlot
                      >{{ t('Made to order') }}</label
                    >
                  </td>
                  <td v-for="size in stockColumns" :key="size" class="px-1 py-2 text-center">
                    <SkeletonStateSlot class="catalogue-value" :is-block="true">
                      <NumberInput
                        v-if="item.row.sizes.includes(size)"
                        :model-value="item.row.stock?.[size] ?? null"
                        min="0"
                        :max="CatalogueLimits.StockPerSize"
                        :state="isOverLimit(item, size) ? InputState.Invalid : InputState.Default"
                        size="sm"
                        class="mx-auto w-24"
                        :is-disabled="!canEdit || item.row.stock === null || item.saving || resultBusy"
                        :aria-label="t('Quantity for {product}, size {size}', { product: item.row.id, size })"
                        @update:model-value="sheet.setQuantity(item, size, $event ?? 0)"
                      />
                      <span v-else class="text-muted-foreground">—</span>
                    </SkeletonStateSlot>
                  </td>
                  <td class="px-4 py-2">
                    <SkeletonStateSlot class="catalogue-value" :is-block="true">
                      <InertPill :variant="tone[item.row.availability]" size="sm" class="whitespace-nowrap">{{
                        availabilityLabels[item.row.availability]
                      }}</InertPill>
                    </SkeletonStateSlot>
                  </td>
                  <td class="px-4 py-2 text-right">
                    <Button
                      variant="outline"
                      tone="neutral"
                      :is-disabled="!canEdit || !sheet.isDirty(item) || !!item.conflict || resultBusy"
                      :is-loading="item.saving"
                      @click="sheet.save(item)"
                    >
                      {{ item.saving ? t('Saving…') : t('Save') }}
                    </Button>
                    <p v-if="item.error && !item.conflict" role="alert" class="mt-1 text-xs text-destructive">
                      {{ item.error }}
                    </p>
                  </td>
                </tr>
                <tr v-if="item.conflict" class="bg-warning-soft/40">
                  <td :colspan="stockColumns.length + 4" class="px-4 pb-3">
                    <RevisionConflict
                      class="sticky left-4 w-fit max-w-[calc(100cqw-2rem)]"
                      :message="item.error ?? ''"
                      :fields="conflictFields(item)"
                      :is-disabled="!canEdit || item.saving || resultBusy"
                      @keep="sheet.keepMine(item)"
                      @take="sheet.takeTheirs(item)"
                    />
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </Card>
      </SkeletonStateGroup>
    </div>
  </section>
</template>
