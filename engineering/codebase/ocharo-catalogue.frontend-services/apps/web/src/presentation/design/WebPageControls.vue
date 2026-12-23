<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { CheckboxField, SearchInput } from '@wod-sdk-beta/fe/presentation/forms';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import type { CatalogueLanguage } from '../../domain/catalogue/CatalogueLanguages';
import type { ProductDetail } from '../../domain/catalogue/CatalogueModels';
import { productEligible, productName } from '../../domain/design/CatalogueDesign';
import { DesignLimits } from '../../domain/design/DesignBounds';
import type { CatalogueWebPage } from '../../domain/design/EditorModels';
import ReorderButtonGroup from './ReorderButtonGroup.vue';
import RequiredTextField from './RequiredTextField.vue';

/** Defines props for the open web page's settings. */
interface WebPageControlsProps {
  readonly page: CatalogueWebPage;
  readonly products: ReadonlyArray<ProductDetail>;
  readonly locale: CatalogueLanguage;
  readonly isBusy: boolean;
  readonly canDuplicate: boolean;
  readonly canRemove: boolean;
}

/** Renders the open web page's title, state and commands, and the products on it in order. */
defineOptions({ name: 'WebPageControls' });
const props = defineProps<WebPageControlsProps>();
const emit = defineEmits<{ edit: [patch: Partial<CatalogueWebPage>]; duplicate: []; remove: [] }>();
const { t } = useUiLocale();
const search = shallowRef('');
const matches = computed(() =>
  props.products.filter(
    (product) =>
      product.document.status !== 'archived' &&
      `${productName(product, props.locale)} ${product.document.id}`.toLowerCase().includes(search.value.toLowerCase()),
  ),
);
/** The name of each product, for the page's order. */
const names = computed(
  () => new Map(props.products.map((product) => [product.document.id, productName(product, props.locale)])),
);

function toggle(id: string, isOnPage: boolean): void {
  const { productIds } = props.page;
  emit('edit', { productIds: isOnPage ? [...productIds, id] : productIds.filter((value) => value !== id) });
}
function reorder(index: number, delta: number): void {
  const productIds = [...props.page.productIds];
  productIds.splice(index + delta, 0, ...productIds.splice(index, 1));
  emit('edit', { productIds });
}
</script>

<template>
  <fieldset :disabled="props.isBusy" class="grid min-w-0 gap-3">
    <RequiredTextField
      :key="props.page.id"
      :label="t('Page title')"
      :model-value="props.page.title"
      :maxlength="DesignLimits.TitleLength"
      @update:model-value="(title) => emit('edit', { title })"
    />
    <CheckboxField
      :model-value="props.page.isActive"
      :label="t('Active page')"
      @update:model-value="(isActive) => emit('edit', { isActive })"
    />
    <div class="flex flex-wrap gap-2 pointer-coarse:gap-3">
      <Button variant="outline" tone="neutral" size="sm" :is-disabled="!props.canDuplicate" @click="emit('duplicate')">
        {{ t('Duplicate page') }}
      </Button>
      <Button variant="ghost" tone="danger" size="sm" :is-disabled="!props.canRemove" @click="emit('remove')">
        {{ t('Remove page') }}
      </Button>
    </div>
    <h3>{{ t('Products on this page') }}</h3>
    <p class="text-xs leading-relaxed text-muted-foreground">
      {{ t('Selected products stay visible while you design. Review is required before publication.') }}
    </p>
    <SearchInput v-model="search" :placeholder="t('Find a product')" :aria-label="t('Find a product')" />
    <div class="grid max-h-[310px] gap-3 overflow-auto">
      <CheckboxField
        v-for="product in matches"
        :key="product.document.id"
        :model-value="props.page.productIds.includes(product.document.id)"
        :label="productName(product, props.locale)"
        :description="productEligible(product, props.locale) ? undefined : t('Needs review')"
        @update:model-value="(isOnPage) => toggle(product.document.id, isOnPage)"
      />
    </div>
    <ol class="product-order">
      <li v-for="(id, index) in props.page.productIds" :key="id" class="flex items-center gap-2.5 py-1.5 text-xs">
        <span class="flex-1 wrap-anywhere">
          {{ names.get(id) ?? id }}
          <span v-if="(names.get(id) ?? id) !== id" class="block text-muted-foreground">{{ id }}</span>
        </span>
        <ReorderButtonGroup
          :index="index"
          :count="props.page.productIds.length"
          :up-label="t('Move product up')"
          :down-label="t('Move product down')"
          @move="(delta) => reorder(index, delta)"
        />
      </li>
    </ol>
  </fieldset>
</template>
