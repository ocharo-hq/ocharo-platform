<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, useTemplateRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useRefresh } from '@wod-sdk-beta/fe/query';
import { RefreshButton } from '@wod-sdk-beta/fe/presentation/actions';
import { Modal, ModalContent } from '@wod-sdk-beta/fe/presentation/overlays';
import { useCatalogueSettings, useProductEditor } from '../../application/catalogue';
import { useProductListReturn } from '../../application/catalogue/UseProductListLocation';
import { useProductListSnapshot } from '../../application/catalogue/UseProductListSnapshot';
import { useProductRecovery } from '../../application/catalogue/UseProductRecovery';
import { useIdentitySession } from '../../application/common/UseIdentitySession';
import { useUnsavedGuard } from '../../application/common/UseUnsavedGuard';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { translationReview, type CatalogueLanguage } from '../../domain/catalogue/CatalogueLanguages';
import { ProductNameExtensions } from '../../domain/catalogue/ProductNameExtensions';
import ContentSkeleton from '../common/ContentSkeleton.vue';
import RecoveryNotice from '../common/RecoveryNotice.vue';
import ResultEmpty from '../common/ResultEmpty.vue';
import SessionConnection from '../common/SessionConnection.vue';
import { useFocusReturn } from '../common/UseFocusReturn';
import ProductBasicsSection from './components/ProductBasicsSection.vue';
import ProductConflictPanel from './components/ProductConflictPanel.vue';
import ProductCopySection from './components/ProductCopySection.vue';
import ProductEditorFooter from './components/ProductEditorFooter.vue';
import ProductEditorHeader from './components/ProductEditorHeader.vue';
import ProductHistorySection from './components/ProductHistorySection.vue';
import ProductImagesSection from './components/ProductImagesSection.vue';
import ProductIssuesSection from './components/ProductIssuesSection.vue';
import ProductPriceSection from './components/ProductPriceSection.vue';
import ProductSourceSection from './components/ProductSourceSection.vue';
import ProductTranslationReview from './components/ProductTranslationReview.vue';
import ProductsPage from './ProductsPage.vue';

/** One product: basics, three-language copy, pricing, images, review notes and history. */
defineOptions({ name: 'ProductEditorPage' });
const route = useRoute();
const router = useRouter();
const settings = useCatalogueSettings();
const editor = useProductEditor();
const recovery = useProductRecovery(editor);
const list = useProductListReturn();
const snapshots = useProductListSnapshot();
const { canEdit: sessionCanEdit, isAuthenticated } = useIdentitySession();
const { t, uiLocale } = useUiLocale();
// The list is drawn behind the editor only when it is what the product was opened from, from what it last read.
const backdrop = list.openedFromList() ? snapshots.latest() : null;
// A write in flight holds the page without a question; this runs before the question's own guard.
onScopeDispose(
  router.beforeEach((to, from) => to.path === from.path || (!editor.saving.value && !editor.uploading.value)),
);
useUnsavedGuard(() => editor.dirty.value);
const { refresh, refreshing } = useRefresh(async () => {
  if (productId.value) await load(productId.value);
});
const activeLocale = ref<CatalogueLanguage>(uiLocale.value);
const summary = ref('');
const loaded = ref(false);
const conflictPanel = useTemplateRef('conflictPanel');
const footer = useTemplateRef('footer');
// A save disables the button that started it; the choice it left, or the save state beside it, is where to go on.
useFocusReturn(
  () => editor.saving.value || editor.uploading.value,
  () => conflictPanel.value?.$el ?? footer.value?.status,
);
const productId = computed(() => (typeof route.params.id === 'string' ? route.params.id : null));
const openIssues = computed(() => {
  const draft = editor.draft.value;
  if (!draft) return 0;
  return (
    draft.issues.filter((i) => i.status === 'open').length +
    translationReview(draft.locales).filter((review) => !review.approved).length
  );
});

async function load(id: string) {
  if (await editor.load(id)) recovery.open(id);
}
async function save() {
  const wasNew = editor.isNew.value;
  const id = await editor.save(summary.value || undefined);
  if (id) summary.value = '';
  if (id && wasNew) await router.replace(`/products/${id}`);
}
async function keepMine() {
  editor.keepMine();
  await save();
}
function takeTheirs() {
  editor.takeTheirs();
  footer.value?.status?.focus();
}
onMounted(async () => {
  const current = await settings.ensure();
  if (productId.value) await load(productId.value);
  else {
    editor.startNew(
      typeof route.query.type === 'string' ? route.query.type : (current?.settings.garmentTypes[0]?.key ?? 'nimcha'),
      current?.settings.sizePreset ?? [],
    );
    recovery.open(null);
  }
  loaded.value = true;
});
</script>

<template>
  <div v-if="backdrop" aria-hidden="true" inert><ProductsPage :initial-snapshot="backdrop" /></div>
  <Modal
    :open="true"
    :can-dismiss-on-escape="!editor.saving.value && !editor.uploading.value"
    :can-dismiss-on-outside-click="!editor.saving.value && !editor.uploading.value"
    @update:open="
      (value) => {
        if (!value) void list.close();
      }
    "
    ><ModalContent
      :is-blurred="true"
      padding="none"
      v-bind="{ 'aria-label': t('Product editor') }"
      class="catalogue-edit-modal flex h-[94dvh] w-[min(90rem,calc(100vw-3rem))] max-h-[94dvh] flex-col overflow-hidden bg-background text-foreground"
    >
      <SessionConnection v-if="!isAuthenticated" class="mx-5 mt-5 shrink-0 sm:mx-6" />
      <section v-if="editor.draft.value" class="flex min-h-0 flex-1 flex-col">
        <RecoveryNotice
          v-if="recovery.offered.value"
          class="product-recovery shrink-0 border-b sm:px-6"
          :message="t('This tab kept changes to this product that were not saved.')"
          :note="
            recovery.outdated.value
              ? t('The product was saved since they began; restoring shows what differs.')
              : undefined
          "
          @restore="recovery.restore"
          @discard="recovery.discard"
        />
        <fieldset
          :disabled="!sessionCanEdit || editor.saving.value || editor.uploading.value || !!recovery.offered.value"
          class="flex min-h-0 min-w-0 flex-1 flex-col border-0 p-0"
        >
          <div class="catalogue-product-body min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
            <ProductEditorHeader
              :title="
                ProductNameExtensions.resolve(editor.draft.value.locales, uiLocale) ??
                (editor.isNew.value ? t('New product') : (editor.detail.value?.document.id ?? ''))
              "
              :garment="settings.garmentName(editor.draft.value.garmentType, uiLocale)"
              :status="editor.draft.value.status"
              :product-id="editor.detail.value?.document.id ?? null"
              :revision="editor.detail.value?.revision ?? null"
              :open-questions="openIssues"
              :collection-ids="editor.detail.value?.collectionIds ?? []"
              :list-href="list.href()"
              @back="list.close"
            />

            <ProductTranslationReview
              :locales="editor.draft.value.locales"
              @approve="editor.updateCopyApproval"
              @open="activeLocale = $event"
            />

            <ul
              v-if="editor.problems.value.length"
              class="mt-5 space-y-1 rounded-xl border border-warning/30 bg-warning-soft px-5 py-3 text-sm text-warning-soft-foreground"
            >
              <li v-for="p in editor.problems.value" :key="p">{{ p }}</li>
            </ul>

            <div class="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(340px,1fr)]">
              <div class="space-y-6">
                <ProductBasicsSection
                  :draft="editor.draft.value"
                  :is-new="editor.isNew.value"
                  @update="editor.update"
                />
                <ProductCopySection
                  v-model:language="activeLocale"
                  :locales="editor.draft.value.locales"
                  :source-text="editor.detail.value?.document.sourceVerbatim ?? null"
                  @edit="(field, value) => editor.updateCopy(activeLocale, field, value)"
                  @approve="editor.updateCopyApproval(activeLocale, $event)"
                />
                <ProductPriceSection
                  :pricing="editor.draft.value.pricing"
                  @update="editor.update({ pricing: $event })"
                />
                <ProductIssuesSection :issues="editor.draft.value.issues" @update="editor.update({ issues: $event })" />
              </div>

              <div class="space-y-6">
                <ProductImagesSection
                  :media="editor.draft.value.media ?? []"
                  :views="editor.detail.value?.media ?? []"
                  :status="editor.draft.value.status"
                  :can-upload="!!editor.detail.value"
                  :uploading="editor.uploading.value"
                  @update="editor.update({ media: $event })"
                  @upload="editor.upload"
                />
                <ProductHistorySection
                  v-if="editor.history.value.length"
                  :entries="editor.history.value"
                  :revision="editor.detail.value?.revision ?? null"
                  :can-edit="sessionCanEdit"
                  :dirty="editor.dirty.value"
                  @restore="editor.restore"
                />
                <ProductSourceSection
                  v-if="editor.detail.value?.document.source"
                  :source="editor.detail.value.document.source"
                />
              </div>
            </div>
          </div>
          <ProductConflictPanel
            v-if="editor.conflict.value"
            ref="conflictPanel"
            :revision="editor.conflict.value.theirs.revision"
            :differences="editor.differences.value"
            @keep-mine="keepMine"
            @take-theirs="takeTheirs"
          />
          <ProductEditorFooter
            ref="footer"
            v-model:summary="summary"
            :dirty="editor.dirty.value"
            :is-new="editor.isNew.value"
            :saving="editor.saving.value"
            :uploading="editor.uploading.value"
            :can-edit="sessionCanEdit"
            :conflicted="!!editor.conflict.value"
            @cancel="editor.reset"
            @save="save"
          />
        </fieldset>
      </section>
      <div v-else class="overflow-y-auto p-5 sm:p-6">
        <div class="flex justify-end">
          <RefreshButton size="md" :is-refreshing="!loaded || refreshing" @click="refresh" />
        </div>
        <ContentSkeleton v-if="!loaded || refreshing" :label="t('Loading product')" variant="product-form" />
        <ResultEmpty v-else :label="t('Content unavailable')" />
      </div> </ModalContent
  ></Modal>
</template>
