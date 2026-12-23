<script setup lang="ts">
import { computed } from 'vue';
import { EyeOff, Image as ImageIcon, ImageOff, TriangleAlert } from 'lucide-vue-next';
import { toDraftWebEdition } from '../../application/design/DraftWebEdition';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import type { ProductDetail } from '../../domain/catalogue/CatalogueModels';
import { productEligible } from '../../domain/design/CatalogueDesign';
import type { DesignSnapshot } from '../../domain/design/EditorModels';
import WebEditionView from '../common/WebEditionView.vue';

/** Renders a catalogue draft as its published web edition, marking what is not ready while it is edited. */
defineOptions({ name: 'CatalogueWebPreview' });
const props = withDefaults(
  defineProps<{
    snapshot: DesignSnapshot;
    products: ProductDetail[];
    title: string;
    brandName?: string;
    pageId?: string;
    /** Keeps draft pages and unapproved products visible only inside the editor. */
    editing?: boolean;
  }>(),
  { editing: false, brandName: '', pageId: '' },
);
const { t, uiLocale } = useUiLocale();
const edition = computed(() => toDraftWebEdition(props, { locale: uiLocale.value, translate: t }));
/** The IDs of the pages readers will not see. */
const inactivePages = computed(
  () => new Set(props.snapshot.catalogue!.web.pages.filter((page) => !page.isActive).map((page) => page.id)),
);
/** The IDs of the products the catalogue leaves out until they are reviewed. */
const unreadyProducts = computed(
  () =>
    new Set(
      props.products
        .filter((product) => !productEligible(product, props.snapshot.locale))
        .map((product) => product.document.id),
    ),
);
</script>

<template>
  <WebEditionView class="web-catalogue" :edition="edition" is-embedded>
    <template #page-actions="{ page }">
      <span v-if="inactivePages.has(page.id)" class="draft-badge" :lang="uiLocale">
        <EyeOff :size="14" aria-hidden="true" />{{ t('Inactive page') }}
      </span>
    </template>
    <template #image-empty="{ product }">
      <div v-if="product.isPlaceholder" class="image-empty placeholder-image" aria-hidden="true">
        <ImageIcon :size="36" />
      </div>
      <div v-else class="image-empty" role="img" :aria-label="t('No active image')" :lang="uiLocale">
        <ImageOff :size="28" aria-hidden="true" />
        <span>{{ t('No active image') }}</span>
      </div>
    </template>
    <template #product-badge="{ product }">
      <span v-if="unreadyProducts.has(product.id)" class="draft-badge needs-review" :lang="uiLocale">
        <TriangleAlert :size="14" aria-hidden="true" />{{ t('Needs review') }}
      </span>
    </template>
  </WebEditionView>
</template>

<style scoped>
.web-catalogue {
  min-height: 600px;
}
.draft-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 1px solid #b99b62;
  border-radius: 999px;
  padding: 4px 10px;
  background: #f5e8cc;
  color: #725119;
  font:
    600 12px/1.5 'DM Sans',
    system-ui,
    sans-serif;
  letter-spacing: normal;
}
.needs-review {
  margin-bottom: 16px;
}
.image-empty {
  grid-column: 1/-1;
  min-height: 220px;
  aspect-ratio: 3/4;
  border: 1px dashed var(--catalogue-line);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  background: rgb(132 117 98 / 5%);
  color: var(--catalogue-muted);
  font-size: 14px;
}
.placeholder-image {
  max-height: 520px;
}
</style>
