<script setup lang="ts">
import { computed } from 'vue';
import { SkeletonStateSlot } from '@wod-sdk-beta/fe/presentation/feedback';

import type { WebEdition, WebEditionPage, WebEditionProduct } from '../../application/common/WebEdition';

/** Renders a catalogue's web edition, for its readers and for the designer's draft preview alike. */
defineOptions({ name: 'WebEditionView' });
const props = withDefaults(
  defineProps<{
    edition: WebEdition;
    /** Whether another page shows the edition and keeps the main heading for itself. */
    isEmbedded?: boolean;
  }>(),
  { isEmbedded: false },
);
defineSlots<{
  /** Ends the introduction. */
  intro?(): unknown;
  /** Follows a page's title. */
  'page-actions'?(scope: { page: WebEditionPage }): unknown;
  /** Stands in for the images of a product without one. */
  'image-empty'?(scope: { product: WebEditionProduct }): unknown;
  /** Precedes a product's name. */
  'product-badge'?(scope: { product: WebEditionProduct }): unknown;
  /** Ends a product's copy. */
  'product-actions'?(scope: { product: WebEditionProduct }): unknown;
}>();

/** The image that shows first, which loads ahead of the rest. */
const leadImage = computed(
  () => props.edition.pages.flatMap((page) => page.products).flatMap((product) => product.images)[0],
);
</script>

<template>
  <component
    :is="isEmbedded ? 'div' : 'article'"
    class="web-edition"
    :class="`theme-${edition.theme}`"
    :lang="edition.locale"
    :dir="edition.direction"
  >
    <header class="collection-intro">
      <p class="collection-kicker">
        {{ edition.header }}<span v-if="edition.collection"> · {{ edition.collection }}</span>
      </p>
      <component :is="isEmbedded ? 'p' : 'h1'" class="collection-title">{{ edition.title }}</component>
      <p v-if="edition.description" class="collection-description">{{ edition.description }}</p>
      <p v-if="edition.coverNote" class="cover-note">{{ edition.coverNote }}</p>
      <slot name="intro" />
    </header>
    <section
      v-for="page in edition.pages"
      :id="`section-${page.id}`"
      :key="page.id"
      class="web-page"
      :class="page.layout"
    >
      <div class="page-heading">
        <h2>{{ page.title }}</h2>
        <slot name="page-actions" :page="page" />
      </div>
      <div class="products">
        <article
          v-for="product in page.products"
          :id="`product-${page.id}-${product.id}`"
          :key="product.id"
          class="product"
          :class="{ 'product-placeholder': product.isPlaceholder }"
          :lang="product.lang"
        >
          <SkeletonStateSlot class="catalogue-value" :is-block="true">
            <div class="photographs">
              <figure v-for="image in product.images" :key="image.id">
                <img
                  :src="image.url"
                  :alt="image.alt"
                  :loading="image === leadImage ? 'eager' : 'lazy'"
                  :fetchpriority="image === leadImage ? 'high' : undefined"
                />
              </figure>
              <slot v-if="!product.images.length" name="image-empty" :product="product">
                <div class="image-empty" role="img" :aria-label="product.name" />
              </slot>
            </div>
          </SkeletonStateSlot>
          <div class="product-copy">
            <slot name="product-badge" :product="product" />
            <h3>{{ product.name }}</h3>
            <p v-if="product.description" class="description">{{ product.description }}</p>
            <SkeletonStateSlot
              v-if="product.details.length || product.prices.length || product.priceNote"
              class="catalogue-value"
              :is-block="true"
            >
              <dl v-if="product.details.length">
                <div v-for="detail in product.details" :key="detail.label">
                  <dt>{{ detail.label }}</dt>
                  <dd>{{ detail.value }}</dd>
                </div>
              </dl>
              <div v-if="product.prices.length || product.priceNote" class="prices">
                <p v-for="(price, index) in product.prices" :key="index">
                  <b>{{ price.amount }}</b
                  ><span v-if="price.quantity"> · {{ price.quantity }}</span>
                </p>
                <p v-if="product.priceNote">{{ product.priceNote }}</p>
              </div>
            </SkeletonStateSlot>
            <slot name="product-actions" :product="product" />
          </div>
        </article>
      </div>
    </section>
    <footer v-if="edition.footer" class="collection-footer">{{ edition.footer }}</footer>
  </component>
</template>

<style scoped>
/* The edition answers its own width, so the designer's preview reflows exactly as a reader's screen does. */
.web-edition {
  container-type: inline-size;
  overflow-wrap: anywhere;
  background: #f6f0e5;
  color: #302b25;
  --catalogue-line: #d1c3af;
  --catalogue-muted: #6f6150;
  font:
    16px/1.7 'DM Sans',
    system-ui,
    sans-serif;
}
.web-edition * {
  box-sizing: border-box;
}
.collection-intro,
.web-page,
.collection-footer {
  padding: 65px 6%;
  margin: 0 auto;
}
.collection-kicker {
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.12em;
}
.collection-title,
.web-page h2,
.product h3 {
  font-family: Georgia, 'Times New Roman', serif;
  font-weight: 400;
  letter-spacing: -0.05em;
  line-height: 1.06;
  margin: 0;
}
.collection-title {
  font-size: clamp(48px, 6.8cqw, 100px);
  margin-top: 24px;
}
.collection-description {
  max-width: 650px;
  font-size: 18px;
  color: var(--catalogue-muted);
  margin: 24px 0;
}
.cover-note {
  max-width: 650px;
  margin-top: 20px;
}
.web-page {
  border-top: 1px solid var(--catalogue-line);
}
.page-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 35px;
}
.web-page h2 {
  font-size: clamp(34px, 4cqw, 55px);
}
.products {
  display: grid;
  grid-template-columns: 1fr;
  gap: 38px;
}
.product {
  display: grid;
  gap: 28px;
  min-width: 0;
}
.product + .product {
  border-top: 1px solid var(--catalogue-line);
  padding-top: 38px;
}
.photographs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  align-content: start;
  min-width: 0;
}
.photographs figure {
  margin: 0;
  min-width: 0;
}
.photographs figure:first-child {
  grid-column: 1/-1;
}
.photographs img {
  display: block;
  width: 100%;
  aspect-ratio: 3/4;
  max-height: 700px;
  object-fit: contain;
}
.image-empty {
  grid-column: 1/-1;
  min-height: 200px;
  border: 1px solid var(--catalogue-line);
}
.collage .photographs figure:first-child {
  grid-column: auto;
}
.collage .photographs figure:nth-child(3n) {
  grid-column: 1/-1;
}
.product-copy {
  min-width: 0;
  align-self: center;
}
.product-placeholder .product-copy {
  color: var(--catalogue-muted);
}
.product h3 {
  font-size: clamp(36px, 5cqw, 64px);
}
.description {
  color: var(--catalogue-muted);
  font-size: 18px;
  margin: 20px 0 28px;
}
.prices {
  font-size: 22px;
}
.prices p {
  margin: 12px 0;
}
.product-copy dl {
  display: grid;
  grid-template-columns: 1fr 1fr;
  border-top: 1px solid var(--catalogue-line);
  margin: 25px 0;
}
.product-copy dl > div {
  padding: 16px 15px 16px 0;
  border-bottom: 1px solid var(--catalogue-line);
}
dt {
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.09em;
  color: var(--catalogue-muted);
}
dd {
  margin: 8px 0 0;
  font-size: 13px;
}
.web-page.grid .products {
  gap: 40px 30px;
}
.web-page.grid .product {
  display: block;
  border: 0;
  padding: 0;
}
.web-page.grid .product-copy {
  padding-top: 24px;
}
.web-page.grid h3 {
  font-size: 30px;
}
.web-page.grid .prices {
  font-size: 16px;
}
.web-page.grid .photographs {
  display: block;
}
.collection-footer {
  border-top: 1px solid var(--catalogue-line);
  padding-top: 28px;
  padding-bottom: 28px;
}
@container (min-width:768px) {
  .product {
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    gap: 32px;
  }
  .product h3 {
    font-size: 42px;
  }
  .web-page.grid .products {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@container (min-width:1024px) {
  .product {
    grid-template-columns: minmax(0, 1.5fr) minmax(280px, 1fr);
    gap: 6cqw;
  }
  .photographs figure:first-child {
    grid-row: span 2;
    grid-column: 1;
  }
  .photographs figure:first-child img {
    height: 100%;
  }
  .photographs figure:not(:first-child) img {
    max-height: 360px;
    aspect-ratio: 4/3;
  }
  .collage .photographs figure:first-child {
    grid-row: auto;
  }
  .collage .photographs figure:nth-child(3n) {
    grid-column: auto;
  }
  .collage .photographs img {
    aspect-ratio: 3/4;
    max-height: 450px;
    height: auto;
  }
  .product h3 {
    font-size: clamp(44px, 4.5cqw, 64px);
  }
  .web-page.grid .products {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .theme-grid .product {
    grid-template-columns: 1fr 1fr;
    gap: 45px;
  }
  .theme-grid .web-page {
    padding-top: 45px;
    padding-bottom: 45px;
  }
}
@container (max-width:767px) {
  .collection-intro,
  .web-page,
  .collection-footer {
    padding: 40px 5%;
  }
  .page-heading {
    align-items: start;
    flex-direction: column;
  }
}
</style>
