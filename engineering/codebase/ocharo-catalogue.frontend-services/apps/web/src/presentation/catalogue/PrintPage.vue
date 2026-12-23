<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { Printer } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { Button, RefreshButton } from '@wod-sdk-beta/fe/presentation/actions';
import { SkeletonStateGroup, SkeletonStateSlot } from '@wod-sdk-beta/fe/presentation/feedback';
import { CheckboxField, ToggleGroup, ToggleInput } from '@wod-sdk-beta/fe/presentation/forms';
import { useRefresh } from '@wod-sdk-beta/fe/query';
import { useBrandKit, useCatalogueSettings, usePublicCatalogue } from '../../application/catalogue';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import type { LocaleCode, PublicProduct } from '../../domain/catalogue/CatalogueModels';
import { formatUzs, locales } from '../../domain/catalogue/CatalogueRules';
import { orderProductSizes } from '../../domain/catalogue/ProductSizes';
import CatalogueSelect from '../common/CatalogueSelect.vue';
import ContentSkeleton from '../common/ContentSkeleton.vue';
import ResultEmpty from '../common/ResultEmpty.vue';
import TableSkeletonRows from '../common/TableSkeletonRows.vue';
import UnpublishedSign from '../releases/components/UnpublishedSign.vue';

/** Renders a lookbook or an order sheet to print, built from the public feed. */
defineOptions({ name: 'PrintPage' });
/** @internal The longest a print waits for the sheet's images (ms). */
const ImageWaitLimitMs = 10_000;
const settings = useCatalogueSettings();
const feed = usePublicCatalogue();
const brand = useBrandKit();
const { t } = useUiLocale();
const languageNames = computed(() => ({ uz: t('Uzbek'), ru: t('Russian'), en: t('English') }));
const contactLines = computed(() => brand.contactLines(settings.settings.value?.contactLines ?? []));
const locale = ref<LocaleCode>('uz');
const { refresh, refreshing } = useRefresh(() => feed.load(locale.value));
const resultBusy = computed(() => feed.loading.value || refreshing.value);
const collection = ref('');
const showPrices = ref(true);
const mode = ref<'lookbook' | 'order'>('lookbook');
const sheetRegion = useTemplateRef<HTMLElement>('sheet');
const printing = ref(false);
let isLeft = false;
const orderSizes = computed(() =>
  orderProductSizes(
    products.value.flatMap((p) => p.sizes),
    settings.settings.value?.sizePreset,
  ),
);
const labels = {
  uz: {
    title: 'Katalog',
    sizes: 'O‘lchamlar',
    piece: '1 dona',
    bulk: 'dan ortiq',
    order: 'Buyurtma varag‘i',
    product: 'Mahsulot',
    wholesale: 'Ulgurji narx',
    qty: 'Soni',
    total: 'Jami',
    customer: 'Buyurtmachi',
    phone: 'Telefon',
    date: 'Sana',
    note: 'Narxlar bir dona uchun; ulgurji narx ko‘rsatilgan miqdordan boshlab.',
  },
  ru: {
    title: 'Каталог',
    sizes: 'Размеры',
    piece: '1 шт.',
    bulk: 'и более',
    order: 'Бланк заказа',
    product: 'Изделие',
    wholesale: 'Оптовая цена',
    qty: 'Кол-во',
    total: 'Итого',
    customer: 'Заказчик',
    phone: 'Телефон',
    date: 'Дата',
    note: 'Цены за единицу; оптовая цена — от указанного количества.',
  },
  en: {
    title: 'Catalogue',
    sizes: 'Sizes',
    piece: '1 piece',
    bulk: 'and more',
    order: 'Order sheet',
    product: 'Product',
    wholesale: 'Wholesale price',
    qty: 'Qty',
    total: 'Total',
    customer: 'Customer',
    phone: 'Phone',
    date: 'Date',
    note: 'Prices per piece; the wholesale price applies from the stated quantity.',
  },
} as const;
const text = computed(() => labels[locale.value]);
const products = computed<PublicProduct[]>(() => {
  const all = feed.catalogue.value?.products ?? [];
  if (!collection.value) return all;
  const ids = feed.catalogue.value?.collections.find((c) => c.id === collection.value)?.productIds ?? [];
  return ids.map((id) => all.find((p) => p.id === id)).filter((p): p is PublicProduct => p !== undefined);
});
/** Why there is nothing to print in any collection; empty while the public feed lists products. */
const nothingPublic = computed(() => {
  if (feed.isUnpublished.value) return t('Nothing is published yet. The sheet prints what a release made public.');
  if (!feed.catalogue.value || feed.catalogue.value.products.length) return '';
  return feed.catalogue.value.release.isWithdrawn
    ? t('No product is public now. The sheet prints what a release made public.')
    : t('The live release has no product in {language}.', { language: languageNames.value[locale.value] });
});
function price(value: number | null) {
  if (value === null) return '—';
  const formatted = formatUzs(value);
  return formatted.replace('UZS', { uz: 'so‘m', ru: 'сум', en: 'UZS' }[locale.value]);
}
/** A size cell is open when offered and not known to be sold out. */
function sizeOpen(p: PublicProduct, size: string) {
  if (!p.sizes.includes(size)) return false;
  return p.availability === 'unknown' || p.availability === 'made-to-order' || (p.availableSizes ?? []).includes(size);
}
/** Switches between the lookbook and the order sheet; the pressed segment stays selected. */
function chooseMode(value: string | readonly string[] | null) {
  if (value === 'lookbook' || value === 'order') mode.value = value;
}
/** Settles once every image of the sheet is decoded or has failed, or the wait runs out. */
async function imagesReady() {
  const images = [...(sheetRegion.value?.querySelectorAll('img') ?? [])];
  let limit: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(images.map((image) => image.decode().catch(() => undefined))),
    new Promise((resolve) => {
      limit = setTimeout(resolve, ImageWaitLimitMs);
    }),
  ]);
  clearTimeout(limit);
}
/** Prints the sheet with its images in place; a language change or a leave during the wait cancels the print. */
async function printSheet() {
  if (printing.value) return;
  const clicked = feed.catalogue.value;
  printing.value = true;
  await imagesReady();
  printing.value = false;
  if (!isLeft && feed.catalogue.value === clicked) window.print();
}
watch(locale, (value) => feed.load(value));
onMounted(() => feed.load(locale.value));
onBeforeUnmount(() => {
  isLeft = true;
});
</script>

<template>
  <section>
    <!-- The top bar names the page (developer, 2026-11-21): the heading stays for screen readers only. -->
    <div class="no-print flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 class="sr-only">{{ t('Catalogue sheet') }}</h1>
        <p class="text-sm text-muted-foreground">
          {{ t('The sheet prints the live release. Choose “Save as PDF” in the print dialog.') }}
        </p>
        <p v-if="!brand.isConnected" role="status" class="mt-1 text-sm text-muted-foreground">
          {{ t('Brand is not connected here, so the sheet prints without its logo and links.') }}
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <UnpublishedSign />
        <CatalogueSelect
          :model-value="locale"
          :label="t('Content language')"
          width="9rem"
          :options="locales.map((code) => ({ value: code, label: languageNames[code] }))"
          @update:model-value="locale = $event as LocaleCode"
        />
        <CatalogueSelect
          v-model="collection"
          :label="t('Collection')"
          width="12rem"
          :options="[
            { value: '', label: t('All products') },
            ...(feed.catalogue.value?.collections ?? []).map((item) => ({ value: item.id, label: item.name })),
          ]"
        />
        <ToggleGroup
          variant="segmented"
          :model-value="mode"
          :aria-label="t('Catalogue sheet')"
          @update:model-value="chooseMode"
        >
          <ToggleInput value="lookbook">{{ t('Lookbook') }}</ToggleInput>
          <ToggleInput value="order">{{ t('Order sheet') }}</ToggleInput>
        </ToggleGroup>
        <CheckboxField v-if="mode === 'lookbook'" v-model="showPrices" :label="t('Prices')" />
        <RefreshButton size="md" :is-refreshing="resultBusy" @click="refresh" /><Button
          :is-disabled="resultBusy || !feed.loaded.value || !!nothingPublic"
          :is-loading="printing"
          @click="printSheet"
        >
          <template #leading><Icon :icon="Printer" :size="15" /></template>
          {{ t('Print') }}
        </Button>
      </div>
    </div>

    <div ref="sheet" class="catalogue-result-region">
      <ContentSkeleton
        v-if="resultBusy && !feed.loaded.value && mode === 'lookbook'"
        :cards="6"
        variant="product"
        :label="t('Loading products')"
      />
      <ResultEmpty v-else-if="nothingPublic" :label="nothingPublic">
        <Button as-child class="min-h-11">
          <RouterLink to="/releases">{{ t('Open releases') }}</RouterLink>
        </Button>
      </ResultEmpty>
      <ResultEmpty
        v-else-if="!products.length && (feed.loaded.value || !resultBusy)"
        :label="feed.loaded.value ? t('No products found.') : t('Content unavailable')"
      />
      <SkeletonStateGroup v-else :is-loading="resultBusy" :label="t('Loading products')">
        <article
          v-if="mode === 'order'"
          class="mx-auto mt-6 max-w-[1100px] bg-card p-8 shadow-[var(--shadow-paper)] print:mt-0 print:max-w-none print:p-0 print:shadow-none"
        >
          <header class="flex items-end justify-between border-b border-foreground/80 pb-4">
            <div>
              <img
                v-if="brand.logoUrl.value"
                :src="brand.logoUrl.value"
                :alt="feed.catalogue.value?.brand ?? 'Ocharo'"
                class="h-12 w-[130px] object-cover"
              />
              <p v-else class="font-editorial text-4xl tracking-tight">{{ feed.catalogue.value?.brand ?? 'Ocharo' }}</p>
              <p class="mt-1 text-xs uppercase tracking-[0.3em] text-muted-foreground">{{ text.order }}</p>
            </div>
            <div class="text-right text-xs leading-5 text-muted-foreground">
              <p v-for="line in contactLines" :key="line">{{ line }}</p>
            </div>
          </header>
          <div class="mt-4 grid grid-cols-3 gap-4 text-xs">
            <p class="border-b border-border pb-5">{{ text.customer }}:</p>
            <p class="border-b border-border pb-5">{{ text.phone }}:</p>
            <p class="border-b border-border pb-5">{{ text.date }}:</p>
          </div>
          <div class="mt-4 overflow-x-auto print:overflow-visible">
            <table class="w-full min-w-[760px] border-collapse text-xs">
              <thead>
                <tr class="border-b border-foreground/60 text-left">
                  <th class="py-2 pr-2 font-semibold">{{ text.product }}</th>
                  <th class="py-2 pr-2 text-right font-semibold">{{ text.piece }}</th>
                  <th class="py-2 pr-2 text-right font-semibold">{{ text.wholesale }}</th>
                  <th v-for="size in orderSizes" :key="size" class="w-12 py-2 text-center font-semibold">{{ size }}</th>
                  <th class="w-16 py-2 text-center font-semibold">{{ text.total }}</th>
                </tr>
              </thead>
              <tbody>
                <TableSkeletonRows v-if="resultBusy && !feed.loaded.value" :columns="orderSizes.length + 4" />
                <tr v-for="p in products" :key="p.id" class="break-inside-avoid border-b border-border">
                  <td class="py-1.5 pr-2">
                    <div class="flex items-center gap-2">
                      <img
                        v-if="p.images[0]"
                        :src="p.images[0].previewUrl ?? p.images[0].url"
                        alt=""
                        class="h-10 w-8 object-contain"
                      />
                      <span
                        ><span class="font-semibold">{{ p.name }}</span
                        >{{ ' ' }}<span class="text-muted-foreground">{{ p.id }}</span></span
                      >
                    </div>
                  </td>
                  <td class="py-1.5 pr-2 text-right">{{ price(p.pricing?.retail ?? null) }}</td>
                  <td class="py-1.5 pr-2 text-right">
                    <template v-if="p.pricing && p.pricing.wholesale !== null">
                      {{ price(p.pricing.wholesale) }}
                      <span class="block text-[10px] text-muted-foreground">10+</span>
                    </template>
                    <template v-else>—</template>
                  </td>
                  <td
                    v-for="size in orderSizes"
                    :key="size"
                    :class="['border-l border-border text-center', sizeOpen(p, size) ? '' : 'bg-muted/60']"
                  ></td>
                  <td class="border-l border-border"></td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="mt-4 text-[11px] text-muted-foreground">{{ text.note }} {{ feed.catalogue.value?.priceNote }}</p>
        </article>

        <article
          v-else
          class="mx-auto mt-6 max-w-[1100px] bg-card p-10 shadow-[var(--shadow-paper)] print:mt-0 print:max-w-none print:p-0 print:shadow-none"
        >
          <header class="flex items-end justify-between border-b border-foreground/80 pb-5">
            <div>
              <img
                v-if="brand.logoUrl.value"
                :src="brand.logoUrl.value"
                :alt="feed.catalogue.value?.brand ?? 'Ocharo'"
                class="h-16 w-[173px] object-cover"
              />
              <p v-else class="font-editorial text-5xl tracking-tight">{{ feed.catalogue.value?.brand ?? 'Ocharo' }}</p>
              <p class="mt-2 text-xs uppercase tracking-[0.3em] text-muted-foreground">
                {{ text.title
                }}<span v-if="collection">
                  · {{ feed.catalogue.value?.collections.find((c) => c.id === collection)?.name }}</span
                >
              </p>
            </div>
            <div class="text-right text-xs leading-5 text-muted-foreground">
              <p v-for="line in contactLines" :key="line">{{ line }}</p>
            </div>
          </header>
          <div class="mt-8 grid grid-cols-2 gap-x-8 gap-y-10 md:grid-cols-3 print:grid-cols-3">
            <figure v-for="p in products" :key="p.id" class="break-inside-avoid">
              <SkeletonStateSlot class="catalogue-value" :is-block="true"
                ><div class="flex aspect-[3/4] items-center justify-center bg-[#f3efe6]">
                  <img
                    v-if="p.images[0]"
                    :src="p.images[0].previewUrl ?? p.images[0].url"
                    :alt="p.images[0].alt ?? p.name ?? ''"
                    class="h-full w-full object-contain p-3"
                  />
                </div>
              </SkeletonStateSlot>
              <figcaption class="mt-3">
                <p class="font-editorial text-xl leading-tight">{{ p.name }}</p>
                <p class="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                  {{ p.garmentName }} · {{ p.variantCode }}
                </p>
                <SkeletonStateSlot class="catalogue-value" :is-block="true"
                  ><p v-if="p.fabric" class="mt-1 text-xs text-muted-foreground">{{ p.fabric }}</p>
                  <p v-if="p.sizes.length" class="mt-1 text-xs">{{ text.sizes }}: {{ p.sizes.join(' · ') }}</p>
                  <div v-if="showPrices && p.pricing" class="mt-2 text-sm">
                    <p v-for="tier in p.pricing.tiers" :key="tier.minimumQuantity">
                      <span class="text-muted-foreground">
                        {{
                          tier.minimumQuantity === 1 && tier.maximumQuantity === 1
                            ? text.piece
                            : tier.maximumQuantity === null
                              ? `${tier.minimumQuantity} ${text.bulk}`
                              : `${tier.minimumQuantity}–${tier.maximumQuantity}`
                        }}:
                      </span>
                      <span class="font-semibold">{{ price(tier.unitPrice) }}</span>
                    </p>
                  </div>
                </SkeletonStateSlot>
              </figcaption>
            </figure>
          </div>
          <footer
            v-if="showPrices && feed.catalogue.value?.priceNote"
            class="mt-10 border-t border-border pt-4 text-xs text-muted-foreground"
          >
            {{ feed.catalogue.value.priceNote }}
          </footer>
        </article>
      </SkeletonStateGroup>
    </div>
  </section>
</template>
