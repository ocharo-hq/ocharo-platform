<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import type { ProductDetail } from '../../domain/catalogue/CatalogueModels';
import type { CatalogueBinding } from '../../domain/design/EditorModels';
import CatalogueSelect from '../common/CatalogueSelect.vue';

type ProductBinding = Extract<CatalogueBinding, { kind: 'product' }>;

/** Defines props for the controls that connect a text to a product. */
interface ProductBindingControlsProps {
  readonly binding?: CatalogueBinding;
  readonly products: ReadonlyArray<ProductDetail>;
  readonly productOptions: ReadonlyArray<{ value: string; label: string }>;
}

/** Renders the choice of the product field a text shows; the chosen product stays for the next text. */
defineOptions({ name: 'ProductBindingControls' });
/** The product fields a text can show. @internal */
const FieldLabels: Readonly<Record<Exclude<ProductBinding['field'], 'notes'>, string>> = {
  name: 'Product name',
  fabric: 'Fabric',
  decoration: 'Embellishment',
  description: 'Description',
  details: 'Product details',
  sizes: 'Sizes',
  price: 'Price',
  'price-label': 'Price label',
  currency: 'Currency',
};
/** The fields that belong to one price tier. @internal */
const TieredFields: ReadonlyArray<string> = ['price', 'price-label'];
/** The fields that never turn into independent text. @internal */
const PriceFields: ReadonlyArray<string> = [...TieredFields, 'currency'];
const props = withDefaults(defineProps<ProductBindingControlsProps>(), { binding: undefined });
const emit = defineEmits<{ bind: [binding: ProductBinding]; unlink: [] }>();
const { t } = useUiLocale();
const productId = shallowRef('');
const field = shallowRef('name');
const tierIndex = shallowRef('0');
const fields = computed(() => Object.entries(FieldLabels).map(([value, label]) => ({ value, label: t(label) })));
const tiers = computed(() =>
  (props.products.find((product) => product.document.id === productId.value)?.document.pricing?.tiers ?? []).map(
    (tier, index) => ({ value: String(index), label: `${tier.minimumQuantity}–${tier.maximumQuantity ?? '∞'}` }),
  ),
);
const canUnlink = computed(
  () => !!props.binding && !(props.binding.kind === 'product' && PriceFields.includes(props.binding.field)),
);

function chooseProduct(id: string): void {
  productId.value = id;
  tierIndex.value = '0';
}
function bind(): void {
  emit('bind', {
    kind: 'product',
    field: field.value as ProductBinding['field'],
    productId: productId.value,
    ...(TieredFields.includes(field.value) ? { index: Number(tierIndex.value) } : {}),
  });
}
</script>

<template>
  <details class="text-xs">
    <summary class="cursor-pointer pointer-coarse:py-3.5">{{ t('Connect product field') }}</summary>
    <div class="mt-2 grid gap-2">
      <CatalogueSelect
        :model-value="productId"
        :options="props.productOptions"
        :label="t('Choose a product')"
        @update:model-value="chooseProduct"
      />
      <CatalogueSelect v-model="field" :options="fields" :label="t('Product field')" />
      <CatalogueSelect
        v-if="TieredFields.includes(field)"
        v-model="tierIndex"
        :options="tiers"
        :label="t('Price tier')"
      />
      <Button variant="outline" tone="neutral" :is-disabled="!productId" @click="bind">
        {{ t('Connect field') }}
      </Button>
      <Button v-if="canUnlink" variant="ghost" tone="neutral" @click="emit('unlink')">
        {{ t('Use independent text') }}
      </Button>
    </div>
  </details>
</template>
