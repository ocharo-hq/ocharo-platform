<script setup lang="ts">
import { computed } from 'vue';
import { useUiLocale } from '../../../application/shared/UseUiLocale';
import type { ReleaseChanges } from '../../../domain/releases/ProductReleases';
import ReleaseChangeList from './ReleaseChangeList.vue';

/** Renders what a publish would add, change and remove on the public sites, by name. */
defineOptions({ name: 'ReleaseChangesView' });
/** What the changed parts of a product are called. @internal */
const ProductFields: Readonly<Record<string, string>> = {
  garmentType: 'Type',
  variantCode: 'Variant code',
  copy: 'Texts',
  sizes: 'Sizes',
  pricing: 'Price',
  images: 'Images',
  tags: 'Tags',
  availability: 'Availability',
};
/** What the changed parts of a collection are called. @internal */
const CollectionFields: Readonly<Record<string, string>> = {
  names: 'Name',
  description: 'Description',
  productIds: 'Products',
};
/** What the parts of the whole feed are called. @internal */
const FeedFields: Readonly<Record<string, string>> = {
  brand: 'Brand name',
  currency: 'Currency',
  priceNote: 'Price note',
  garmentTypes: 'Garment types',
  order: 'Product order',
};
const props = defineProps<{ readonly changes: ReleaseChanges }>();
const { t } = useUiLocale();
const groups = computed(() => {
  const { products, collections } = props.changes;
  return [
    { title: t('Products added'), changes: products.added, fields: ProductFields },
    { title: t('Products changed'), changes: products.changed, fields: ProductFields },
    { title: t('Products removed'), changes: products.removed, fields: ProductFields },
    { title: t('Collections added'), changes: collections.added, fields: CollectionFields },
    { title: t('Collections changed'), changes: collections.changed, fields: CollectionFields },
    { title: t('Collections removed'), changes: collections.removed, fields: CollectionFields },
  ].filter(({ changes }) => changes.length);
});
const feed = computed(() =>
  props.changes.feed.map((field) => (FeedFields[field] ? t(FeedFields[field]) : field)).join(', '),
);
</script>

<template>
  <div class="grid gap-5">
    <ReleaseChangeList
      v-for="{ title, changes: items, fields } in groups"
      :key="title"
      :title="title"
      :changes="items"
      :field-labels="fields"
    />
    <p v-if="feed" class="text-sm">
      <span class="font-semibold">{{ t('For the whole catalogue') }}:</span> {{ feed }}
    </p>
  </div>
</template>
