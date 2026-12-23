<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { useCatalogueSource } from '@/application/design/hooks/UseCatalogueSource';
import type { CatalogueLocale } from '@/domain/common/models/Commerce';
import type { CatalogueMediaGroup, DesignPage } from '@/domain/common/models/EditorModels';
import {
  catalogueLayouts,
  composeCataloguePages,
  productName,
  type CataloguePageLayout,
} from '@/domain/design/catalogue/CatalogueComposer';
import { catalogueMedia, catalogueMediaGroups } from '@/domain/design/catalogue/CatalogueEditing';
import ContentSkeleton from '@/presentation/common/ContentSkeleton.vue';
import DeskSelect from '@/presentation/common/DeskSelect.vue';
import ThumbnailImage from '@/presentation/common/ThumbnailImage.vue';

defineOptions({ name: 'CatalogueBuilder' });
const { t } = useUiLocale();
const mediaGroup = ref<CatalogueMediaGroup>('all');
const props = defineProps<{
  access: AccessControls;
  workspace: WorkspaceControls;
  locale: CatalogueLocale;
  disabled: boolean;
  hasDocument: boolean;
  initialBrandId?: string;
}>();
const emit = defineEmits<{ pages: [pages: DesignPage[], brandName: string]; close: [] }>();
const organizationId = props.workspace.organization.value!.id;
const brandId = ref(props.initialBrandId ?? ''),
  releaseId = ref('draft'),
  query = ref(''),
  layout = ref<CataloguePageLayout>('product');
const images = ref<Record<string, string[]>>({}),
  validation = ref('');
const {
  draft,
  source,
  isWithdrawn,
  releases,
  hasOlderReleases,
  showOlderReleases,
  isLoaded,
  loading,
  failure,
  refresh,
  imageOf,
} = useCatalogueSource(
  props.access,
  organizationId,
  () => brandId.value,
  () => (releaseId.value === 'draft' ? null : releaseId.value),
);
const products = computed(
  () => source.value?.snapshot.products.filter((item) => item.document.status !== 'archived') ?? [],
);
const visible = computed(() =>
  products.value.filter((item) =>
    `${productName(item, props.locale)} ${item.document.id}`.toLowerCase().includes(query.value.toLowerCase()),
  ),
);
const selected = computed(() => products.value.filter((item) => Object.hasOwn(images.value, item.document.id)));
const capacity = computed(() => (layout.value === 'collage' ? 6 : 2));
const warnings = computed(() =>
  selected.value.reduce(
    (sum, item) =>
      sum +
      (images.value[item.document.id] ?? []).filter(
        (hash) => !source.value?.snapshot.mediaApprovals[hash]?.approvedForPublication,
      ).length,
    0,
  ),
);
watch(
  () => props.workspace.brands.value,
  (brands) => {
    if (!brandId.value && brands?.length) brandId.value = brands[0]!.id;
  },
  { immediate: true },
);
// A release is read under its own brand, so none stays picked for the next one.
watch(brandId, () => (releaseId.value = 'draft'), { flush: 'sync' });
// Another brand or release sells other photographs, so nothing stays picked.
watch([brandId, releaseId], () => (images.value = {}));
watch(mediaGroup, () => {
  images.value = Object.fromEntries(
    selected.value.map((product) => [
      product.document.id,
      catalogueMedia(product, mediaGroup.value)
        .slice(0, capacity.value)
        .map((image) => image.sha256),
    ]),
  );
});
watch(layout, () => {
  images.value = Object.fromEntries(
    Object.entries(images.value).map(([id, hashes]) => [id, hashes.slice(0, capacity.value)]),
  );
});
function toggleProduct(id: string): void {
  if (Object.hasOwn(images.value, id)) {
    const next = { ...images.value };
    delete next[id];
    images.value = next;
  } else {
    const product = products.value.find((item) => item.document.id === id);
    const first = product ? catalogueMedia(product, mediaGroup.value)[0] : undefined;
    images.value = { ...images.value, [id]: first ? [first.sha256] : [] };
  }
}
function toggleImage(id: string, hash: string): void {
  const current = images.value[id] ?? [];
  if (current.includes(hash)) images.value = { ...images.value, [id]: current.filter((item) => item !== hash) };
  else if (current.length < capacity.value) images.value = { ...images.value, [id]: [...current, hash] };
}
function add(): void {
  if (!source.value || props.disabled || loading.value) return;
  validation.value = '';
  try {
    const pages = composeCataloguePages(
      organizationId,
      source.value,
      selected.value.map((item) => ({
        productId: item.document.id,
        imageHashes: images.value[item.document.id] ?? [],
        mediaGroup: mediaGroup.value,
      })),
      layout.value,
      props.locale,
    );
    emit('pages', pages, source.value.snapshot.identity.name);
  } catch (cause) {
    validation.value = cause instanceof Error ? cause.message : 'Unable to compose pages.';
  }
}
</script>

<template>
  <section class="design-paper catalogue-builder" :aria-label="t('Catalogue builder')">
    <header>
      <div>
        <p class="eyebrow">{{ t('Build your edition') }}</p>
        <h2>{{ t('Products, photographs, pages.') }}</h2>
        <p>{{ t('Choose your source, select garments, and give each one a layout.') }}</p>
      </div>
      <button type="button" class="quiet-button" @click="emit('close')">{{ t('Close builder') }}</button>
    </header>
    <div class="builder-controls">
      <label class="field-label"
        >{{ t('Catalogue brand')
        }}<DeskSelect
          :label="t('Catalogue brand')"
          v-model="brandId"
          :disabled="loading || disabled"
          :options="[
            { value: '' as const, label: t('Choose brand') },
            ...(workspace.brands.value ?? []).map((brand) => ({ value: brand.id, label: brand.name })),
          ]"
      /></label>
      <div class="source-field">
        <label class="field-label"
          >{{ t('Product source')
          }}<DeskSelect
            :label="t('Product source')"
            v-model="releaseId"
            :disabled="loading || disabled"
            :options="[
              {
                value: 'draft' as const,
                label: t('Current saved draft') + (draft ? ` · ${t('Revision')} ${draft.revision}` : ''),
              },
              ...releases.map((release) => ({
                value: release.id,
                label: t('Published release') + ' ' + release.revision,
              })),
            ]"
        /></label>
        <button
          v-if="hasOlderReleases"
          type="button"
          class="quiet-button"
          :disabled="loading || disabled"
          @click="showOlderReleases"
        >
          {{ t('Show older releases') }}
        </button>
      </div>
      <label class="field-label"
        >{{ t('Find products')
        }}<input :aria-label="t('Find products')" v-model="query" :placeholder="t('Name or product ID')"
      /></label>
    </div>
    <label class="field-label"
      >{{ t('Photo group for all products')
      }}<DeskSelect
        v-model="mediaGroup"
        :label="t('Photo group for all products')"
        :disabled="disabled"
        :options="[...catalogueMediaGroups.map((group) => ({ value: group, label: t(group) }))]"
    /></label>
    <fieldset class="layout-picker" :disabled="disabled">
      <legend>{{ t('Page template') }}</legend>
      <label v-for="option in catalogueLayouts" :key="option.id" :class="{ chosen: layout === option.id }"
        ><input v-model="layout" type="radio" name="catalogue-layout" :value="option.id" /><strong>{{
          t(option.title)
        }}</strong
        ><span>{{ t(option.description) }}</span></label
      >
    </fieldset>
    <Button variant="outline" :is-disabled="disabled || loading || !brandId" :is-loading="loading" @click="refresh">{{
      t('Refresh')
    }}</Button>
    <ContentSkeleton v-if="loading && !isLoaded" variant="rows" :cards="2" :label="t('Loading saved products…')" />
    <p v-else-if="failure && !isLoaded" class="query-label" role="status">{{ t('Saved products unavailable') }}</p>
    <p v-else-if="isWithdrawn" class="query-label" role="status">
      {{ t('This release was withdrawn, so no page can be built from it. Choose another product source.') }}
    </p>
    <p v-else-if="!source" class="query-label">
      {{ t('Create and save products in Products & releases to start your catalogue.') }}
    </p>
    <div v-else class="builder-products" :aria-busy="loading">
      <article
        v-for="product in visible"
        :key="product.document.id"
        :class="{ chosen: Object.hasOwn(images, product.document.id) }"
      >
        <label class="product-choice"
          ><input
            type="checkbox"
            :checked="Object.hasOwn(images, product.document.id)"
            :disabled="disabled || loading || !product.document.media.length"
            @change="toggleProduct(product.document.id)"
          /><span
            ><strong>{{ productName(product, locale) }}</strong
            ><small>{{ product.document.id }} {{ t('· product revision') }} {{ product.revision }}</small></span
          ></label
        >
        <p v-if="!product.document.media.length" class="template-help">
          {{ t('Add a product image in Products & releases.') }}
        </p>
        <div v-if="Object.hasOwn(images, product.document.id)" class="image-picker">
          <label
            v-for="image in catalogueMedia(product, mediaGroup)"
            :key="image.sha256"
            :class="{ chosen: images[product.document.id]?.includes(image.sha256) }"
            ><input
              type="checkbox"
              :checked="images[product.document.id]?.includes(image.sha256)"
              :disabled="
                disabled ||
                loading ||
                (!images[product.document.id]?.includes(image.sha256) &&
                  (images[product.document.id]?.length ?? 0) >= capacity)
              "
              @change="toggleImage(product.document.id, image.sha256)"
            /><ThumbnailImage :image="imageOf(image.sha256)" :alt="image.alt || image.fileName" /><span
              >{{ t(image.role)
              }}{{
                source.snapshot.mediaApprovals[image.sha256]?.approvedForPublication ? '' : ` · ${t('unreviewed')}`
              }}</span
            ></label
          >
        </div>
      </article>
      <p v-if="!visible.length" class="query-label">{{ t('No products match this search.') }}</p>
    </div>
    <p v-if="validation" role="alert" class="review-warning">{{ t(validation) }}</p>
    <footer>
      <div>
        <p>{{ selected.length }} {{ t('products selected · up to') }} {{ capacity }} {{ t('images per page') }}</p>
        <p v-if="warnings" class="review-warning">
          {{ warnings }}
          {{ t('chosen images need publication review. This edition remains a private working design.') }}
        </p>
        <p class="template-help">
          {{ t('Prices come from Products. Catalogue settings control which price details appear.') }}
        </p>
      </div>
      <Button :is-disabled="disabled || loading || !selected.length" @click="add">{{
        hasDocument ? t('Insert selected pages') : t('Create catalogue')
      }}</Button>
    </footer>
  </section>
</template>

<style scoped>
.catalogue-builder {
  padding: 24px;
  background: #fbf9f3;
  border: 1px solid #d8d0c2;
  border-radius: 12px;
  margin: 20px 0;
  display: grid;
  gap: 22px;
}
header,
footer {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  align-items: center;
  justify-content: space-between;
}
h2 {
  font-size: 25px;
  font-family: Georgia, serif;
  margin: 6px 0;
}
p {
  margin: 4px 0;
  font-size: 13px;
  line-height: 1.6;
}
.builder-controls {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.source-field {
  display: grid;
  gap: 8px;
  align-content: start;
}
.source-field button {
  justify-self: start;
}
.layout-picker {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  border: 0;
  padding: 0;
}
legend {
  margin-bottom: 10px;
  font-size: 13px;
}
.layout-picker label {
  display: grid;
  grid-template-columns: 18px 1fr;
  gap: 8px;
  padding: 15px;
  border: 1px solid #d8d0c2;
  border-radius: 8px;
  cursor: pointer;
}
.layout-picker span {
  grid-column: 2;
  font-size: 12px;
  line-height: 1.5;
}
.chosen {
  background: #f1ebdd;
  border-color: #8a7451 !important;
}
.builder-products {
  max-height: 430px;
  overflow: auto;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
article {
  min-width: 0;
  padding: 15px;
  border: 1px solid #d8d0c2;
  border-radius: 8px;
}
.product-choice {
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
}
strong,
small {
  display: block;
}
small {
  color: #6b655b;
  font-size: 11px;
  margin-top: 4px;
}
.image-picker {
  display: flex;
  gap: 10px;
  overflow-x: auto;
  padding-top: 14px;
}
.image-picker label {
  width: 95px;
  flex-shrink: 0;
  padding: 5px;
  border: 1px solid #d8d0c2;
  border-radius: 6px;
  cursor: pointer;
}
.image-picker img {
  width: 83px;
  height: 96px;
  object-fit: cover;
}
.image-picker span {
  display: block;
  font-size: 10px;
  overflow-wrap: anywhere;
}
.review-warning {
  color: #72501e;
}
.template-help {
  color: #6b655b;
  font-size: 12px;
  max-width: 700px;
}
@media (max-width: 720px) {
  .catalogue-builder {
    padding: 16px;
  }
  .builder-controls,
  .layout-picker,
  .builder-products {
    grid-template-columns: 1fr;
  }
  .builder-products {
    max-height: 480px;
  }
}
</style>
