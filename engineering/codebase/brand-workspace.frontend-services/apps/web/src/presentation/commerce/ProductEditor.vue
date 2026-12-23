<script setup lang="ts">
import { computed, ref } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { Field, TextAreaInput, TextInput } from '@wod-sdk-beta/fe/presentation/forms';

import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import {
  canConfirmProductPrices,
  hasFixedSomPricing,
  productBandPrice,
  updateProductBandPrice,
} from '@/domain/commerce/ProductReview';
import { commerceField } from '@/domain/common/CommerceChecks';
import {
  catalogueLocales,
  hasProductTranslation,
  productCopy,
  updateProductCopy,
  type CatalogueLocale,
  type Copy,
  type Product,
  type ProductMediaCategory,
} from '@/domain/common/models/Commerce';
import type { StoredImage } from '@/domain/common/StoredImages';
import DeskSelect from '@/presentation/common/DeskSelect.vue';
import ThumbnailImage from '@/presentation/common/ThumbnailImage.vue';

const { t } = useUiLocale();

/** Edits one product; each change leaves as a new product, and the prop is never mutated. */
defineOptions({ name: 'ProductEditor' });
const props = withDefaults(
  defineProps<{
    product: Product;
    canApprove: boolean;
    imageOf: (sha: string) => StoredImage;
    disabled?: boolean;
    /** The problem shown at a field, as `commerceField` names it. */
    problemAt?: (field: string) => string;
  }>(),
  { disabled: false, problemAt: () => '' },
);
const emit = defineEmits<{ 'update:product': [value: Product] }>();
/** Products are JSON documents; a parse also unwraps nested Vue proxies. */
function edit(change: (product: Product) => void): void {
  const next = JSON.parse(JSON.stringify(props.product)) as Product;
  change(next);
  emit('update:product', next);
}
const id = computed(() => props.product.document.id);
const locale = ref<CatalogueLocale>('en');
const copy = computed(() => productCopy(props.product, locale.value));
const direction = computed(() => catalogueLocales.find((item) => item.code === locale.value)?.dir ?? 'ltr');
const categories: { value: ProductMediaCategory; label: string }[] = [
  { value: 'model', label: 'Model photos' },
  { value: 'product', label: 'Product views' },
  { value: 'detail', label: 'Details' },
  { value: 'fabric', label: 'Fabric photos' },
];
const bands = [
  { quantity: 1, label: '1–9 pieces · UZS per piece' },
  { quantity: 10, label: '10+ pieces · UZS per piece' },
] as const;
const groupImages = computed(() => props.product.document.media.filter((item) => item.role !== 'reference'));

function editCopy(field: keyof Copy, value: string | null): void {
  edit((product) =>
    updateProductCopy(product, locale.value, {
      ...productCopy(product, locale.value),
      status: field === 'status' ? (value as Copy['status']) : 'draft',
      [field]: value,
    }),
  );
}
const checkedIn = (event: Event) => (event.target as HTMLInputElement).checked;
/** Reads a comma-separated field once the operator leaves it; each label counts once. */
function setLabels(field: 'sizes' | 'fabricCodes', event: Event): void {
  const typed = (event.target as HTMLInputElement).value.split(',').map((value) => value.trim());
  const labels = [...new Set(typed.filter(Boolean))];
  // A field left as it was is no edit.
  if (JSON.stringify(labels) === JSON.stringify(props.product.document[field])) return;
  edit((product) => {
    const { document } = product;
    document[field] = labels;
    // The server refuses the stock count of a size the product no longer has.
    if (field === 'sizes' && document.stock)
      document.stock = Object.fromEntries(
        Object.entries(document.stock).filter(([size]) => document.sizes.includes(size)),
      );
  });
}
function addGroup(): void {
  edit((product) =>
    (product.mediaGroups ??= []).push({
      id: `group-${crypto.randomUUID().slice(0, 8)}`,
      label: t('New image group'),
      category: 'model',
      mediaIds: [],
    }),
  );
}
/** Takes an image out of every group of the product. */
function ungroup(product: Product, imageId: string): void {
  for (const group of product.mediaGroups ?? []) group.mediaIds = group.mediaIds.filter((value) => value !== imageId);
}
function detach(imageId: string): void {
  edit((product) => {
    product.document.media = product.document.media.filter((image) => image.id !== imageId);
    ungroup(product, imageId);
  });
}
function setRole(index: number, role: string): void {
  edit((product) => {
    const image = product.document.media[index]!;
    image.role = role;
    if (role === 'reference') ungroup(product, image.id);
  });
}
function toggleGrouped(index: number, imageId: string, included: boolean): void {
  edit((product) => {
    const group = product.mediaGroups![index]!;
    group.mediaIds = included ? [...group.mediaIds, imageId] : group.mediaIds.filter((value) => value !== imageId);
  });
}
</script>

<template>
  <div class="space-y-6">
    <fieldset :disabled="disabled" class="grid min-w-0 gap-4 sm:grid-cols-3">
      <Field :label="t('Category')" is-required :error="t(problemAt(commerceField.garmentType(id)))">
        <TextInput
          :model-value="product.document.garmentType"
          :maxlength="100"
          @update:model-value="(value) => edit((next) => (next.document.garmentType = value))"
        />
      </Field>
      <Field :label="t('Variant code')" is-required :error="t(problemAt(commerceField.variantCode(id)))">
        <TextInput
          :model-value="product.document.variantCode"
          :maxlength="100"
          @update:model-value="(value) => edit((next) => (next.document.variantCode = value))"
        />
      </Field>
      <Field :label="t('Status')">
        <DeskSelect
          :model-value="product.document.status"
          :label="t('Status')"
          :disabled="disabled"
          :options="[
            { value: 'draft' as const, label: t('Draft') },
            { value: 'active' as const, label: t('Active') },
            { value: 'archived' as const, label: t('Archived') },
          ]"
          @update:model-value="(value) => edit((next) => (next.document.status = value))"
        />
      </Field>
    </fieldset>
    <section class="space-y-4" aria-labelledby="product-copy-title">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h3 id="product-copy-title" class="font-semibold">{{ t('Product translations') }}</h3>
          <p class="text-sm text-muted-foreground">
            {{ t('Product wording appears in every catalogue using this product.') }}
          </p>
        </div>
        <Field :label="t('Content language')" class="min-w-56">
          <DeskSelect
            v-model="locale"
            :label="t('Product content language')"
            :options="
              catalogueLocales.map((language) => ({
                value: language.code,
                label:
                  language.name +
                  ' · ' +
                  t(productCopy(product, language.code).status === 'approved' ? 'Confirmed' : 'Unconfirmed'),
              }))
            "
          />
        </Field>
      </div>
      <fieldset :disabled="disabled" class="min-w-0 space-y-4">
        <div class="rounded-lg border border-border bg-muted/40 p-3">
          <label v-if="canApprove" class="flex items-center gap-2"
            ><input
              type="checkbox"
              :checked="copy.status === 'approved'"
              :disabled="!copy.name?.trim()"
              @change="editCopy('status', checkedIn($event) ? 'approved' : 'draft')"
            />{{ catalogueLocales.find((item) => item.code === locale)?.name }} ·
            {{ t('Approve this language for publication') }}</label
          >
          <p v-else class="font-medium">{{ t(copy.status === 'approved' ? 'Confirmed' : 'Unconfirmed') }}</p>
          <p class="mt-2 text-xs text-muted-foreground">
            {{
              t(
                'Unconfirmed wording excludes this product from web and PDF catalogues in this language. Editing wording resets its confirmation.',
              )
            }}
          </p>
        </div>
        <p v-if="!hasProductTranslation(product, locale)" class="rounded-lg bg-muted p-3 text-sm">
          {{ t('This translation is empty. Add wording before approving it.') }}
        </p>
        <Field :label="t('Product name')">
          <TextInput
            :model-value="copy.name ?? ''"
            :dir="direction"
            :maxlength="300"
            @update:model-value="(value) => editCopy('name', value)"
          />
        </Field>
        <div class="grid gap-4 sm:grid-cols-2">
          <Field :label="t('Material / fabric name')">
            <TextInput
              :model-value="copy.fabric ?? ''"
              :dir="direction"
              :maxlength="1000"
              @update:model-value="(value) => editCopy('fabric', value)"
            />
          </Field>
          <Field :label="t('Decoration')">
            <TextInput
              :model-value="copy.decoration ?? ''"
              :dir="direction"
              :maxlength="1000"
              @update:model-value="(value) => editCopy('decoration', value)"
            />
          </Field>
        </div>
        <Field :label="t('Description')">
          <TextAreaInput
            :model-value="copy.description ?? ''"
            :dir="direction"
            :rows="4"
            :maxlength="10000"
            @update:model-value="(value) => editCopy('description', value)"
          />
        </Field>
      </fieldset>
    </section>
    <fieldset :disabled="disabled" class="min-w-0 space-y-6">
      <div class="grid gap-4 sm:grid-cols-2">
        <Field :label="t('Material codes, separated by commas')">
          <TextInput
            :model-value="product.document.fabricCodes.join(', ')"
            @change="setLabels('fabricCodes', $event)"
          />
        </Field>
        <Field :label="t('Sizes, separated by commas')" :error="t(problemAt(commerceField.sizes(id)))">
          <TextInput
            :model-value="product.document.sizes.join(', ')"
            placeholder="S, M, L, 42–44"
            @change="setLabels('sizes', $event)"
          />
        </Field>
      </div>
      <label class="flex gap-2"
        ><input
          type="checkbox"
          :checked="product.document.madeToOrder"
          @change="edit((next) => (next.document.madeToOrder = checkedIn($event)))"
        />{{ t('Made to order') }}</label
      >
      <section class="space-y-4 rounded-lg border border-border p-4" aria-labelledby="product-prices-title">
        <div class="flex flex-wrap justify-between gap-3">
          <div class="min-w-0">
            <h3 id="product-prices-title" class="font-semibold">{{ t('Product prices') }}</h3>
            <p class="text-sm text-muted-foreground">
              {{ t('Edit amounts here. The catalogue controls which price rows appear.') }}
            </p>
          </div>
          <Button
            v-if="!product.document.pricing"
            size="sm"
            variant="outline"
            :is-disabled="disabled"
            @click="edit((next) => updateProductBandPrice(next, 1, 0))"
            >{{ t('Add price') }}</Button
          >
        </div>
        <template v-if="product.document.pricing">
          <p class="text-sm text-muted-foreground">
            {{ t('Prices are per piece in UZS for every catalogue language.') }}
          </p>
          <p v-if="!hasFixedSomPricing(product)" class="rounded-lg bg-muted p-3 text-sm">
            {{
              t(
                'Saved pricing uses older bands or currency. Enter both UZS amounts to replace it; no automatic conversion occurs.',
              )
            }}
          </p>
          <div class="grid gap-4 sm:grid-cols-2">
            <Field v-for="band in bands" :key="band.quantity" :label="t(band.label)">
              <TextInput
                type="number"
                min="0"
                step="1"
                inputmode="numeric"
                :model-value="productBandPrice(product, band.quantity) || ''"
                @update:model-value="
                  (value) => edit((next) => updateProductBandPrice(next, band.quantity, Number(value)))
                "
              />
            </Field>
          </div>
          <p v-if="!canConfirmProductPrices(product)" class="text-sm text-muted-foreground">
            {{ t('Enter both UZS amounts greater than zero before confirming prices.') }}
          </p>
          <label v-if="canApprove" class="flex gap-2"
            ><input
              type="checkbox"
              :checked="product.document.pricing.status === 'confirmed'"
              :disabled="!canConfirmProductPrices(product)"
              @change="edit((next) => (next.document.pricing!.status = checkedIn($event) ? 'confirmed' : 'draft'))"
            />{{ t('Confirm prices for publication') }}</label
          >
        </template>
      </section>
      <section class="space-y-4" aria-labelledby="product-images-title">
        <h3 id="product-images-title" class="font-semibold">{{ t('Product images') }}</h3>
        <div class="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
          <figure v-for="(image, index) in product.document.media" :key="image.id" class="space-y-2">
            <ThumbnailImage
              :image="imageOf(image.sha256)"
              :alt="image.alt ?? ''"
              width="144"
              height="144"
              class="aspect-square w-full rounded-lg bg-muted object-contain"
            /><TextInput
              :model-value="image.alt ?? ''"
              :aria-label="t('Image description')"
              :placeholder="t('Image description')"
              @update:model-value="(value) => edit((next) => (next.document.media[index]!.alt = value || null))"
            /><DeskSelect
              :model-value="image.role"
              :label="t('Image role')"
              :disabled="disabled"
              :options="[
                { value: 'photo', label: t('Photo') },
                { value: 'model', label: t('Model photos') },
                { value: 'cutout', label: t('Product views') },
                { value: 'detail', label: t('Details') },
                { value: 'fabric', label: t('Fabric photos') },
                { value: 'reference', label: t('Private reference') },
              ]"
              @update:model-value="(role) => setRole(index, role)"
            /><Button size="sm" variant="ghost" :is-disabled="disabled" @click="detach(image.id)">{{
              t('Detach')
            }}</Button>
          </figure>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="min-w-0">
            <h3 class="font-semibold">{{ t('Image groups') }}</h3>
            <p class="text-sm text-muted-foreground">
              {{ t('Group model photos or product views to switch the whole catalogue together.') }}
            </p>
          </div>
          <Button size="sm" variant="outline" class="shrink-0" :is-disabled="disabled" @click="addGroup">{{
            t('Add image group')
          }}</Button>
        </div>
        <p v-if="!product.mediaGroups?.length" class="text-sm text-muted-foreground">
          {{ t('Images currently use their roles. Add groups for explicit photo selections.') }}
        </p>
        <article
          v-for="(group, index) in product.mediaGroups"
          :key="group.id"
          class="space-y-3 rounded-lg border border-border p-4"
        >
          <div class="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field :label="t('Group name')" is-required :error="t(problemAt(commerceField.groupLabel(id, group.id)))">
              <TextInput
                :model-value="group.label"
                :maxlength="120"
                @update:model-value="(value) => edit((next) => (next.mediaGroups![index]!.label = value))"
              />
            </Field>
            <Field :label="t('Image category')">
              <DeskSelect
                :model-value="group.category"
                :label="t('Image category')"
                :disabled="disabled"
                :options="categories.map((category) => ({ value: category.value, label: t(category.label) }))"
                @update:model-value="(value) => edit((next) => (next.mediaGroups![index]!.category = value))"
              />
            </Field>
            <Button
              size="sm"
              variant="ghost"
              :is-disabled="disabled"
              @click="edit((next) => next.mediaGroups!.splice(index, 1))"
              >{{ t('Remove group') }}</Button
            >
          </div>
          <div class="flex flex-wrap gap-3">
            <label v-for="image in groupImages" :key="image.id" class="w-28 space-y-2"
              ><ThumbnailImage
                :image="imageOf(image.sha256)"
                :alt="image.alt ?? ''"
                width="112"
                height="96"
                class="h-24 w-28 rounded-md bg-muted object-contain"
              /><span class="flex items-start gap-2 text-xs"
                ><input
                  type="checkbox"
                  :value="image.id"
                  :checked="group.mediaIds.includes(image.id)"
                  @change="toggleGrouped(index, image.id, checkedIn($event))"
                /><span class="break-all">{{ image.alt || image.fileName }}</span></span
              ></label
            >
          </div>
        </article>
      </section>
    </fieldset>
  </div>
</template>
