<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { notifyError, requestConfirmation } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { useDesignDocument } from '@/application/design/DocumentStore';
import { useCatalogueCopy } from '@/application/design/hooks/UseCatalogueCopy';
import { useCommerceDrafts } from '@/application/design/hooks/UseCommerceDrafts';
import { useDesignShortcuts } from '@/application/design/hooks/UseDesignShortcuts';
import { designEditorUrl } from '@/domain/common/EditorNavigation';
import {
  catalogueLocales,
  productCopy,
  productEligibleForCatalogue,
  type CatalogueLocale,
} from '@/domain/common/models/Commerce';
import {
  cloneSnapshot,
  type CatalogueMetadata,
  type CatalogueSettings,
  type CatalogueWebPage,
} from '@/domain/common/models/EditorModels';
import { catalogueMetadata } from '@/domain/design/catalogue/CatalogueDocuments';
import {
  CatalogueCopyLabels,
  catalogueCopyFields,
  catalogueMediaGroups,
  CataloguePriceLabels,
  designBrandId,
  refreshCatalogue,
} from '@/domain/design/catalogue/CatalogueEditing';
import { copiedPageTitle } from '@/domain/design/DesignPages';
import type { DesignPreflightIssue } from '@/domain/design/DesignPreflight';
import ContentSkeleton from '@/presentation/common/ContentSkeleton.vue';
import DeskSelect from '@/presentation/common/DeskSelect.vue';
import CommitField from '../core/CommitField.vue';
import DesignRecovery from '../core/DesignRecovery.vue';
import CataloguePublication from './CataloguePublication.vue';
import CatalogueWebPreview from './CatalogueWebPreview.vue';

defineOptions({ name: 'CatalogueWebDesigner' });
const props = defineProps<{ access: AccessControls; workspace: WorkspaceControls; documentId: string }>();
const { t } = useUiLocale();
const organizationId = props.workspace.organization.value!.id;
const store = useDesignDocument(props.access, organizationId, 'catalogue');
/** The open catalogue: the one of the address, or the copy it was saved as here. */
const openId = computed(() => store.record.value?.id ?? props.documentId);
const opening = ref(true),
  selected = ref(''),
  viewport = ref(1440),
  previewAll = ref(false),
  publishing = ref(false);
const brandId = computed(() => designBrandId(store.snapshot.value, props.workspace.brands.value));
const {
  draftOf,
  loading: productsLoading,
  refresh: readProducts,
} = useCommerceDrafts(
  props.access,
  () => organizationId,
  () => [store.snapshot.value && brandId.value],
);
const draft = computed(() => draftOf(brandId.value) ?? null);
const loading = computed(() => opening.value || productsLoading.value);
/** Whether the catalogue takes edits; one made while it is being saved stays, and waits for the next save. */
const editable = computed(
  () =>
    props.workspace.canEdit.value &&
    !(props.access.busy.value && !store.busy.value) &&
    !publishing.value &&
    !loading.value,
);
const locked = computed(() => !editable.value || store.busy.value);
useDesignShortcuts(store, () => locked.value);

/** Shows an edit with the product values the brand has now. */
const applyWithProducts = (next: Parameters<typeof store.replace>[0], locale?: CatalogueLocale) =>
  store.replace(refreshCatalogue(next, draft.value ? [draft.value] : [], locale).snapshot);
const { settings, copy, withSettings, updateCopy, updatePrice } = useCatalogueCopy(
  () => store.snapshot.value,
  applyWithProducts,
);
const metadata = computed(() => (store.snapshot.value ? catalogueMetadata(store.snapshot.value) : null));
const page = computed(() => metadata.value?.web.pages.find((item) => item.id === selected.value));
// An undo can take the open page away.
watch(page, (value) => {
  if (!value) selected.value = metadata.value?.web.pages[0]?.id ?? '';
});
const products = computed(
  () => draft.value?.snapshot.products.filter((item) => item.document.status !== 'archived') ?? [],
);
const excluded = computed(() => [
  ...new Set(
    metadata.value?.web.pages
      .filter((page) => page.isActive)
      .flatMap((page) =>
        page.productIds.filter(
          (id) =>
            !products.value.some(
              (product) =>
                product.document.id === id && productEligibleForCatalogue(product, store.snapshot.value!.locale),
            ),
        ),
      ) ?? [],
  ),
]);
onMounted(async () => {
  try {
    if (await store.load(props.documentId)) selected.value = metadata.value?.web.pages[0]?.id ?? '';
  } finally {
    opening.value = false;
  }
});
watch(
  openId,
  (id) => {
    const path = designEditorUrl(organizationId, 'catalogue', id, null, 'web');
    // The router writes `current` back before it leaves, so Back returns to the copy that was open.
    window.history.replaceState({ ...window.history.state, current: path }, '', path);
  },
  { flush: 'post' },
);
function change(update: (value: CatalogueMetadata) => void) {
  if (!editable.value || !store.snapshot.value) return;
  const next = cloneSnapshot(store.snapshot.value);
  next.catalogue = catalogueMetadata(next);
  update(next.catalogue);
  store.replace(next);
}
function editPage(patch: Partial<CatalogueWebPage>) {
  change((value) => {
    const current = value.web.pages.find((item) => item.id === selected.value);
    if (current) Object.assign(current, patch);
  });
}
function renamePage(name: string) {
  const title = name.trim();
  if (title) editPage({ title });
  else notifyError(t('Give this page a name.'));
}
function addPage() {
  const id = crypto.randomUUID();
  change((value) => value.web.pages.push({ id, title: t('New page'), layout: 'grid', isActive: true, productIds: [] }));
  selected.value = id;
}
function duplicatePage() {
  if (!page.value) return;
  const copy = {
    ...page.value,
    id: crypto.randomUUID(),
    title: copiedPageTitle(page.value.title),
    productIds: [...page.value.productIds],
  };
  change((value) =>
    value.web.pages.splice(value.web.pages.findIndex((item) => item.id === selected.value) + 1, 0, copy),
  );
  selected.value = copy.id;
}
async function removePage() {
  if (
    !page.value ||
    !metadata.value ||
    !(await requestConfirmation(t('Remove this page? You can undo this change.'), { confirmLabel: t('Remove page') }))
  )
    return;
  change((value) => {
    value.web.pages = value.web.pages.filter((item) => item.id !== selected.value);
  });
  selected.value = metadata.value.web.pages[0]?.id ?? '';
}
function movePage(direction: number) {
  change((value) => {
    const index = value.web.pages.findIndex((item) => item.id === selected.value),
      to = index + direction;
    if (index < 0 || to < 0 || to >= value.web.pages.length) return;
    const [item] = value.web.pages.splice(index, 1);
    value.web.pages.splice(to, 0, item!);
  });
}
function toggleProduct(id: string) {
  const productIds = page.value?.productIds;
  if (!productIds) return;
  editPage({ productIds: productIds.includes(id) ? productIds.filter((item) => item !== id) : [...productIds, id] });
}
function language(locale: CatalogueLocale) {
  if (store.snapshot.value) applyWithProducts(store.snapshot.value, locale);
}
function group(value: CatalogueSettings['mediaGroup']) {
  const next = withSettings((current) => (current.mediaGroup = value));
  if (next) store.replace(next);
}
async function reload() {
  if (loading.value || store.busy.value || props.access.busy.value) return;
  opening.value = true;
  try {
    if (await store.load(openId.value)) await readProducts();
  } finally {
    opening.value = false;
  }
}
async function refreshValues() {
  if ((await readProducts()) && store.snapshot.value) applyWithProducts(store.snapshot.value);
}
/** Opens the page an export check names where its elements are edited. */
function inspect(issue: DesignPreflightIssue) {
  props.access.navigate(designEditorUrl(organizationId, 'catalogue', openId.value, issue.pageId, 'pdf'));
}
</script>
<template>
  <div class="flex justify-end mb-4">
    <Button
      variant="outline"
      :is-disabled="loading || store.busy.value || props.access.busy.value"
      :is-loading="loading"
      @click="reload"
      >{{ t('Refresh') }}</Button
    >
  </div>
  <ContentSkeleton
    v-if="loading && !store.snapshot.value"
    variant="designer"
    :cards="3"
    :label="t('Loading catalogue designer')"
  />
  <section v-else-if="store.snapshot.value && metadata" class="web-designer">
    <header>
      <div>
        <p class="eyebrow">{{ t('Web designer') }}</p>
        <input
          :value="store.title.value"
          class="catalogue-title"
          :aria-label="t('Catalogue name')"
          maxlength="160"
          @input="store.rename(($event.target as HTMLInputElement).value)"
          :disabled="!editable"
        />
        <p>{{ store.dirty.value ? t('Unsaved changes') : t('Saved') }}</p>
      </div>
      <div class="actions">
        <button type="button" :disabled="locked || !store.canUndo.value" @click="store.undo">{{ t('Undo') }}</button
        ><button type="button" :disabled="locked || !store.canRedo.value" @click="store.redo">{{ t('Redo') }}</button
        ><button type="button" :disabled="locked" @click="store.save(true)">{{ t('Save copy') }}</button
        ><button type="button" :disabled="locked || !store.dirty.value" @click="store.save()">
          {{ t('Save catalogue') }}
        </button>
      </div>
    </header>
    <DesignRecovery :recovery="store.recovery" :disabled="locked" />
    <p v-if="!metadata.outputs.web" class="notice">
      {{ t('Web output is disabled. Enable it in catalogue settings.') }}
    </p>
    <div class="web-toolbar">
      <label
        >{{ t('Catalogue language')
        }}<DeskSelect
          :model-value="store.snapshot.value.locale"
          @update:model-value="language"
          :label="t('Catalogue language')"
          :disabled="locked"
          :options="[...catalogueLocales.map((locale) => ({ value: locale.code, label: locale.name }))]" /></label
      ><label
        >{{ t('Website style')
        }}<DeskSelect
          :model-value="metadata.web.theme"
          @update:model-value="change((value) => (value.web.theme = $event as 'editorial' | 'grid'))"
          :label="t('Website style')"
          :disabled="locked"
          :options="[
            { value: 'editorial' as const, label: t('Editorial') },
            { value: 'grid' as const, label: t('Minimal grid') },
          ]" /></label
      ><label
        >{{ t('Photo group')
        }}<DeskSelect
          :model-value="settings?.mediaGroup ?? 'all'"
          @update:model-value="group"
          :label="t('Photo group')"
          :disabled="locked"
          :options="[...catalogueMediaGroups.map((value) => ({ value: value, label: t(value) }))]" /></label
      ><button type="button" :disabled="locked" @click="refreshValues">{{ t('Refresh products') }}</button>
    </div>
    <details v-if="copy" class="shared-copy">
      <summary>{{ t('Shared text and prices') }}</summary>
      <fieldset :disabled="!editable">
        <div class="copy-grid">
          <label v-for="key in catalogueCopyFields" :key="key"
            >{{ t(CatalogueCopyLabels[key])
            }}<CommitField
              as="textarea"
              :value="copy[key]"
              rows="2"
              maxlength="1000"
              :lang="store.snapshot.value.locale"
              :dir="catalogueLocales.find((item) => item.code === store.snapshot.value!.locale)?.dir"
              @commit="updateCopy(key, $event)"
            />
          </label>
        </div>
        <div class="actions">
          <label v-for="(label, key) in CataloguePriceLabels" :key="key" class="check"
            ><input
              type="checkbox"
              :checked="settings?.priceDisplay[key]"
              @change="updatePrice(key, ($event.target as HTMLInputElement).checked)"
            />{{ t(label) }}</label
          >
        </div>
        <p>
          {{ t('Names, materials and prices are edited in Products. Refresh brings saved values into this design.') }}
        </p>
      </fieldset>
    </details>
    <p v-if="!brandId" class="notice">
      {{ t('Choose the brand of this catalogue in its settings, then add products to its pages.') }}
    </p>
    <p v-if="excluded.length" class="notice">
      {{ t('Products excluded from this language preview:') }} {{ excluded.join(', ') }}.
      {{ t('Approve translations and resolve product issues, or remove those products from the page.') }}
    </p>
    <div class="designer-grid">
      <aside>
        <h2>{{ t('Web pages') }}</h2>
        <button
          type="button"
          v-for="item in metadata.web.pages"
          :key="item.id"
          class="page-choice"
          :class="{ selected: item.id === selected }"
          @click="selected = item.id"
        >
          {{ item.title }} <span v-if="!item.isActive">· {{ t('Inactive') }}</span>
        </button>
        <div class="actions">
          <button type="button" :disabled="locked || metadata.web.pages.length >= 100" @click="addPage">
            {{ t('Add page') }}</button
          ><button type="button" :disabled="locked || !page" @click="duplicatePage">{{ t('Duplicate') }}</button>
        </div>
        <fieldset v-if="page" :disabled="!editable">
          <label>{{ t('Page name') }}<CommitField :value="page.title" maxlength="160" @commit="renamePage" /></label
          ><label
            >{{ t('Page template')
            }}<DeskSelect
              :model-value="page.layout"
              @update:model-value="editPage({ layout: $event as CatalogueWebPage['layout'] })"
              :label="t('Page template')"
              :disabled="!editable"
              :options="[
                { value: 'spread' as const, label: t('Product story') },
                { value: 'grid' as const, label: t('Product grid') },
                { value: 'collage' as const, label: t('Photo collage') },
              ]" /></label
          ><label class="check"
            ><input
              type="checkbox"
              :checked="page.isActive"
              @change="editPage({ isActive: ($event.target as HTMLInputElement).checked })"
            />{{ t('Active page') }}</label
          >
          <div class="actions">
            <button type="button" @click="movePage(-1)">{{ t('Move up') }}</button
            ><button type="button" @click="movePage(1)">{{ t('Move down') }}</button
            ><button type="button" @click="removePage">{{ t('Remove page') }}</button>
          </div>
          <h3>{{ t('Products on this page') }}</h3>
          <label v-for="item in products" :key="item.document.id" class="check"
            ><input
              type="checkbox"
              :checked="page.productIds.includes(item.document.id)"
              @change="toggleProduct(item.document.id)"
            /><span
              >{{ productCopy(item, store.snapshot.value.locale).name || item.document.id
              }}<small v-if="!productEligibleForCatalogue(item, store.snapshot.value.locale)">{{
                t('Unavailable in this language')
              }}</small></span
            ></label
          >
        </fieldset>
      </aside>
      <div class="preview-workspace">
        <div class="preview-toolbar">
          <button
            type="button"
            v-for="device in [
              { width: 1440, label: 'Desktop' },
              { width: 768, label: 'Tablet' },
              { width: 390, label: 'Mobile' },
            ]"
            :key="device.width"
            :aria-pressed="viewport === device.width"
            @click="viewport = device.width"
          >
            {{ t(device.label) }}</button
          ><label class="check"><input v-model="previewAll" type="checkbox" />{{ t('Preview all active pages') }}</label
          ><span>{{ viewport }} px</span>
        </div>
        <p v-if="page && !page.isActive" class="notice">{{ t('This page is inactive and will not be published.') }}</p>
        <div class="preview-scroll">
          <div class="responsive-preview" :style="{ width: viewport + 'px' }">
            <CatalogueWebPreview
              :snapshot="store.snapshot.value"
              :title="store.title.value"
              :draft="draft"
              :organization-id="organizationId"
              :page-id="previewAll ? undefined : selected"
            />
          </div>
        </div>
      </div>
    </div>
    <CataloguePublication
      :access="access"
      :workspace="workspace"
      :document="store.record.value"
      :dirty="store.dirty.value"
      :disabled="locked"
      @inspect="inspect"
      @busy="publishing = $event"
    />
  </section>
  <p v-else class="query-label" role="status">{{ t('This catalogue is unavailable.') }}</p>
</template>
<style scoped>
.web-designer {
  display: grid;
  gap: 20px;
}
.web-designer > header,
.web-toolbar,
.actions,
.preview-toolbar {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
}
.catalogue-title {
  font:
    30px Georgia,
    serif;
  background: transparent;
  border: 0 !important;
  max-width: 600px;
}
.web-toolbar {
  justify-content: start;
}
label {
  display: grid;
  gap: 6px;
  font-size: 13px;
}
button,
input,
textarea {
  font: inherit;
  padding: 8px;
  border: 1px solid var(--color-border, #ccc4b6);
  border-radius: 5px;
  color: inherit;
  background: var(--color-card, #fffdf8);
}
button {
  cursor: pointer;
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
.copy-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 12px;
  margin: 15px 0;
}
.shared-copy {
  border: 1px solid var(--color-border);
  padding: 16px;
  border-radius: 8px;
}
.shared-copy summary {
  cursor: pointer;
}
.designer-grid {
  display: grid;
  grid-template-columns: 270px minmax(0, 1fr);
  gap: 22px;
}
.designer-grid aside {
  border: 1px solid var(--color-border, #d9d1c2);
  padding: 16px;
  border-radius: 10px;
  display: grid;
  align-content: start;
  gap: 12px;
}
.page-choice {
  text-align: left;
}
.page-choice.selected {
  border-color: var(--color-primary, #756b50);
  background: var(--color-primary-soft, #ede8da);
  color: var(--color-primary-soft-foreground, inherit);
}
.check {
  display: flex;
  gap: 8px;
  align-items: start;
}
small {
  display: block;
  font-size: 11px;
  opacity: 0.7;
}
fieldset {
  border: 0;
  padding: 0;
  display: grid;
  gap: 12px;
}
h2,
h3 {
  font-size: 16px;
  margin: 10px 0;
}
.preview-workspace {
  min-width: 0;
}
.preview-toolbar {
  margin-bottom: 12px;
  justify-content: start;
}
.preview-scroll {
  overflow: auto;
  max-height: 78vh;
  background: var(--color-muted, #d9d6d0);
  padding: 20px;
  border-radius: 10px;
}
.responsive-preview {
  min-height: 600px;
  box-shadow: 0 5px 30px #0002;
}
.notice {
  padding: 14px;
  background: var(--color-muted, #eee4c8);
  border: 1px solid var(--color-border, #cdbf9e);
  color: var(--color-foreground, #584720);
  line-height: 1.6;
  font-size: 13px;
}
@media (max-width: 900px) {
  .designer-grid {
    grid-template-columns: 1fr;
  }
  .designer-grid aside {
    max-height: 450px;
    overflow: auto;
  }
  .preview-scroll {
    padding: 10px;
  }
  .catalogue-title {
    max-width: 85vw;
    font-size: 26px;
  }
}
</style>
