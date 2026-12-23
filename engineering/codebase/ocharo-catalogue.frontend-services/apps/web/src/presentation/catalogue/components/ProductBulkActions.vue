<script lang="ts">
import { PriceBand } from '../../../application/catalogue/UseProductList';

/** @internal How each price band is named. */
const BandLabels: Record<PriceBand, string> = {
  [PriceBand.All]: 'All bands',
  [PriceBand.Retail]: '1–9 pieces',
  [PriceBand.Wholesale]: '10+ pieces',
};
</script>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { X } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Card } from '@wod-sdk-beta/fe/presentation/display';
import { NumberInput } from '@wod-sdk-beta/fe/presentation/forms';
import { requestConfirmation } from '../../../application/common/UseFeedback';
import { ProductSummaryExtensions } from '../../../application/catalogue/ProductSummaryExtensions';
import { BulkPriceRoundToUzs, type BulkRefusals } from '../../../application/catalogue/UseProductList';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import type { ProductStatus, ProductSummary } from '../../../domain/catalogue/CatalogueModels';
import { formatUzs } from '../../../domain/catalogue/CatalogueRules';
import CatalogueSelect from '../../common/CatalogueSelect.vue';

interface ProductBulkActionsProps {
  /** How many products are selected. */
  readonly count: number;
  /** The selected products the grid holds, in its order. */
  readonly products: readonly ProductSummary[];
  /** The command in flight, or null. */
  readonly pending: string | null;
  /** Whether the person may edit. */
  readonly canEdit: boolean;
  /** What the last command left unchanged, or null. */
  readonly refusals: BulkRefusals | null;
}

/** Renders the bulk commands of a selection; archiving and repricing ask first, and refusals stay listed. */
defineOptions({ name: 'ProductBulkActions' });
const props = defineProps<ProductBulkActionsProps>();
const emit = defineEmits<{
  status: [status: ProductStatus];
  prices: [percent: number, band: 'retail' | 'wholesale' | null];
  dismiss: [];
}>();
const { t } = useUiLocale();
const percent = ref<number | null>(null);
const band = ref<PriceBand>(PriceBand.All);
const bandOptions = computed(() => Object.entries(BandLabels).map(([value, label]) => ({ value, label: t(label) })));

/** Whether a command other than `key` holds the bar. */
function blocked(key: string) {
  return !props.canEdit || (!!props.pending && props.pending !== key);
}

async function archive() {
  const accepted = await requestConfirmation(t('Archive {count} products?', { count: props.count }), {
    title: t('Archive products'),
    confirmLabel: t('Archive'),
  });
  if (accepted) emit('status', 'archived');
}

async function reprice() {
  const value = percent.value;
  if (!value) return;
  const chosen = band.value;
  const example = ProductSummaryExtensions.priceExample(props.products, value, chosen, BulkPriceRoundToUzs);
  const question = t('Change the price of {count} products by {percent}% ({band}), rounded to {unit}?', {
    count: props.count,
    percent: value > 0 ? `+${value}` : value,
    band: t(BandLabels[chosen]),
    unit: formatUzs(BulkPriceRoundToUzs),
  });
  const worked = example
    ? ` ${t('For example, {id} goes from {before} to {after}.', {
        id: example.id,
        before: formatUzs(example.before),
        after: formatUzs(example.after),
      })}`
    : '';
  const accepted = await requestConfirmation(`${question}${worked}`, {
    title: t('Change prices'),
    confirmLabel: t('Change prices'),
  });
  if (accepted) emit('prices', value, chosen || null);
}
</script>

<template>
  <Card
    v-if="props.count"
    variant="soft"
    tone="primary"
    radius="2xl"
    padding="lg"
    class="mt-3 flex flex-wrap items-center gap-3 text-sm"
  >
    <span class="font-semibold">{{ props.count }} · {{ t('Products') }}:</span>
    <Button
      variant="outline"
      tone="neutral"
      :is-disabled="blocked('status:active')"
      :is-loading="props.pending === 'status:active'"
      @click="emit('status', 'active')"
    >
      {{ props.pending === 'status:active' ? t('Working…') : t('Activate') }}
    </Button>
    <Button
      variant="outline"
      tone="neutral"
      :is-disabled="blocked('status:draft')"
      :is-loading="props.pending === 'status:draft'"
      @click="emit('status', 'draft')"
    >
      {{ props.pending === 'status:draft' ? t('Working…') : t('Move to drafts') }}
    </Button>
    <Button
      variant="outline"
      tone="neutral"
      :is-disabled="blocked('status:archived')"
      :is-loading="props.pending === 'status:archived'"
      @click="archive"
    >
      {{ props.pending === 'status:archived' ? t('Working…') : t('Archive') }}
    </Button>
    <span class="mx-2 h-6 w-px bg-border" />
    <span class="flex items-center gap-2"
      >{{ t('Price') }}
      <NumberInput
        :model-value="percent"
        class="w-28"
        :aria-label="t('Percentage')"
        @update:model-value="percent = $event"
      />%
    </span>
    <CatalogueSelect
      :model-value="band"
      :label="t('Price')"
      width="10rem"
      :options="bandOptions"
      @update:model-value="band = $event as PriceBand"
    />
    <Button :is-disabled="blocked('prices') || !percent" :is-loading="props.pending === 'prices'" @click="reprice">
      {{ props.pending === 'prices' ? t('Working…') : t('Apply (round to 1,000)') }}
    </Button>
  </Card>

  <Card v-if="props.refusals" v-bind="{ role: 'alert' }" radius="2xl" padding="lg" class="mt-3 text-sm">
    <div class="flex items-start justify-between gap-3">
      <p class="font-semibold">
        {{
          props.refusals.changed
            ? t('{count} products updated. These were left as they were:', { count: props.refusals.changed })
            : t('No product was changed:')
        }}
      </p>
      <Button variant="ghost" tone="neutral" shape="square" size="sm" :aria-label="t('Close')" @click="emit('dismiss')">
        <Icon :icon="X" :size="14" />
      </Button>
    </div>
    <ul class="mt-2 max-h-48 space-y-1 overflow-y-auto">
      <li v-for="item in props.refusals.items" :key="item">{{ item }}</li>
    </ul>
  </Card>
</template>
