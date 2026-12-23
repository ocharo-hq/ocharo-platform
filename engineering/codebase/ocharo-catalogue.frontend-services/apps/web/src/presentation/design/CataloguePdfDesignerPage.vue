<script setup lang="ts">
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import { notifyError } from '../../application/common/UseFeedback';
import { describeDesignFailure, useCatalogueDocument } from '../../application/design/UseCatalogueDocument';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import {
  catalogueSettings,
  coverPage,
  productMedia,
  productName,
  productPage,
  randomizeImages,
  refreshCatalogue,
  replaceImage,
} from '../../domain/design/CatalogueDesign';
import type { DesignPreflightIssue } from '../../domain/design/DesignPreflight';
import type { CatalogueBinding, DesignPage } from '../../domain/design/EditorModels';
import CatalogueSelect from '../common/CatalogueSelect.vue';
import DesignCanvasPanel from './DesignCanvasPanel.vue';
import { DesignerMode } from './DesignerMode';
import DesignerPageRail from './DesignerPageRail.vue';
import DesignerShell from './DesignerShell.vue';
import ElementInspectorPanel from './ElementInspectorPanel.vue';
import PdfExportBar from './PdfExportBar.vue';
import PdfPageControls from './PdfPageControls.vue';
import { useDesignerPages } from './UseDesignerPages';
import { usePageElements } from './UsePageElements';

/** Renders the PDF designer: the page rail, the open page's canvas, and the selected element's inspector. */
defineOptions({ name: 'CataloguePdfDesignerPage' });
const editor = useCatalogueDocument();
const { t } = useUiLocale();
const route = useRoute();
const { pages, page, isFull, select, edit, add, move, duplicate, remove } = useDesignerPages<DesignPage>({
  editor,
  listOf: (snapshot) => snapshot.pages,
  copy: (source) => ({
    ...source,
    id: crypto.randomUUID(),
    elements: source.elements.map((item) => ({ ...item, id: crypto.randomUUID() })),
  }),
});
const elements = usePageElements({ page, editPage: edit });
const { selectedId, element } = elements;
const canvas = useTemplateRef<InstanceType<typeof DesignCanvasPanel>>('canvas');
const chosenProduct = shallowRef('');
const layout = shallowRef('product');
const locale = computed(() => editor.snapshot.value?.locale ?? 'uz');
const products = computed(() => editor.source.value?.products ?? []);
const items = computed(() =>
  pages.value.map(({ id, title, isActive }) => ({ id, title, notes: isActive === false ? [t('Inactive')] : [] })),
);
const productOptions = computed(() => [
  { value: '', label: t('Choose a product') },
  ...products.value
    .filter((product) => product.document.status !== 'archived')
    .map((product) => ({ value: product.document.id, label: productName(product, locale.value) })),
]);
const layouts = computed(() => [
  { value: 'product', label: t('Product page') },
  { value: 'continuation', label: t('Product continuation') },
  { value: 'collage', label: t('Photo collage') },
]);
/** The photos the selected image can show. */
const images = computed(() => {
  const product = products.value.find((item) => item.document.id === element.value?.productId);
  return product ? productMedia(product, catalogueSettings(editor.snapshot.value ?? undefined).mediaGroup) : [];
});
// Another page opens with nothing selected.
watch(
  () => page.value?.id,
  () => elements.select(null),
);
watch(() => editor.document.value?.id, openAddress);

/** Changes the open page; quick changes sharing a `field` become one undo step. */
function editPage(patch: Partial<DesignPage>, field?: string): void {
  const coalesceKey = field && `${page.value?.id}:${field}`;
  edit((target) => void Object.assign(target, patch), { coalesceKey });
}
function addPage(): void {
  const snapshot = editor.snapshot.value;
  if (!snapshot) return;
  const product = products.value.find((item) => item.document.id === chosenProduct.value);
  add(
    product
      ? productPage(product, snapshot, layout.value as 'product' | 'continuation' | 'collage')
      : coverPage(editor.title.value, '', snapshot.locale),
  );
}
function randomizePage(): void {
  if (editor.snapshot.value && page.value)
    editor.replace(randomizeImages(editor.snapshot.value, products.value, page.value.id));
}
function replacePhoto(elementId: string, sha256: string): void {
  if (!editor.snapshot.value || !page.value) return;
  try {
    editor.replace(replaceImage(editor.snapshot.value, page.value.id, elementId, sha256, products.value));
  } catch (cause) {
    notifyError(describeDesignFailure(cause, t, 'Unable to change this image.'));
  }
}
/** Connects a text to a product field, whose current copy replaces the text. */
function bind(elementId: string, binding: CatalogueBinding): void {
  const pageId = page.value?.id;
  editor.change((next) => {
    const target = next.pages.find((item) => item.id === pageId)?.elements.find((item) => item.id === elementId);
    if (!target) return;
    target.binding = binding;
    if (binding.kind === 'product') target.productId = binding.productId;
    next.pages = refreshCatalogue(next, products.value).pages;
  });
}
/** Opens the page and element a check found, and focuses the element. */
async function locate({ pageId, elementId }: Pick<DesignPreflightIssue, 'pageId' | 'elementId'>): Promise<void> {
  const target = pages.value.find((item) => item.id === pageId);
  if (!target?.elements.some((item) => item.id === elementId))
    return notifyError(t('This element is no longer in the catalogue.'));
  select(pageId);
  await nextTick();
  elements.select(elementId);
  canvas.value?.focusElement(elementId);
}
/** Opens the element the address names: the web designer's page check links here. */
function openAddress(): void {
  const { page: pageId, element: elementId } = route.query;
  if (typeof pageId === 'string' && typeof elementId === 'string') void locate({ pageId, elementId });
}
</script>

<template>
  <DesignerShell :editor="editor" :mode="DesignerMode.Pdf" @locate="locate">
    <template #default="{ snapshot }">
      <PdfExportBar :editor="editor" :page-id="page?.id" />
      <div
        class="grid grid-cols-[230px_minmax(0,1fr)_250px] gap-4 max-[1250px]:grid-cols-[210px_minmax(0,1fr)] max-[800px]:grid-cols-1"
      >
        <DesignerPageRail
          class="page-rail"
          :heading="t('PDF pages')"
          :items="items"
          :selected-id="page?.id"
          :is-busy="editor.busy.value"
          @select="select"
          @move="move"
        >
          <template #add>
            <div class="grid gap-3 @lg:grid-cols-2">
              <CatalogueSelect v-model="chosenProduct" :options="productOptions" :label="t('Choose a product')" />
              <CatalogueSelect v-model="layout" :options="layouts" :label="t('Page template')" />
              <Button variant="outline" tone="neutral" :is-disabled="editor.busy.value || isFull" @click="addPage">
                + {{ chosenProduct ? t('Add product page') : t('Add cover page') }}
              </Button>
            </div>
          </template>
          <PdfPageControls
            v-if="page"
            :page="page"
            :is-busy="editor.busy.value"
            :can-duplicate="!isFull"
            @edit="editPage"
            @duplicate="duplicate"
            @remove="remove"
            @randomize="randomizePage"
          />
        </DesignerPageRail>
        <DesignCanvasPanel
          ref="canvas"
          :page="page"
          :locale="snapshot.locale"
          :selected-id="selectedId"
          :is-busy="editor.busy.value"
          :can-add-image="!!chosenProduct"
          @add="(type) => elements.add(type, chosenProduct || undefined)"
          @select="elements.select"
          @change="elements.update"
          @remove="elements.remove"
          @reorder="elements.reorder"
        />
        <ElementInspectorPanel
          class="max-[1250px]:col-span-full"
          :element="element"
          :products="products"
          :product-options="productOptions"
          :images="images"
          :is-busy="editor.busy.value"
          @edit="elements.update"
          @bind="bind"
          @unlink="(id) => elements.update(id, { binding: undefined })"
          @replace="replacePhoto"
          @duplicate="elements.duplicate"
          @remove="elements.remove"
          @reorder="elements.reorder"
        />
      </div>
    </template>
  </DesignerShell>
</template>
