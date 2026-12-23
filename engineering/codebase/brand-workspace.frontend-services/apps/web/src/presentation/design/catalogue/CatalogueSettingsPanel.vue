<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Button } from '@wod-sdk-beta/fe/presentation/actions';
import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { useCatalogueCopy } from '@/application/design/hooks/UseCatalogueCopy';
import type { CatalogueTemplates } from '@/application/design/hooks/UseCatalogueTemplates';
import { useCommerceDrafts } from '@/application/design/hooks/UseCommerceDrafts';
import { translateDesignerNotice } from '@/domain/common/DesignerNotices';
import { catalogueLocales, type CatalogueLocale } from '@/domain/common/models/Commerce';
import {
  cloneSnapshot,
  type CatalogueBinding,
  type CatalogueCopy,
  type CatalogueSettings,
  type DesignSnapshot,
} from '@/domain/common/models/EditorModels';
import {
  bindCatalogueElement,
  catalogueBrandId,
  CatalogueCopyLabels,
  catalogueCopyFields,
  catalogueMedia,
  catalogueMediaGroups,
  CataloguePriceLabels,
  catalogueSettings,
  connectCatalogueProducts,
  connectedBrandId,
  designBrandId,
  localizeUnboundTemplate,
  randomizeCatalogue,
  refreshCatalogue,
  replaceCataloguePhoto,
  type CatalogueEditResult,
} from '@/domain/design/catalogue/CatalogueEditing';
import ContentSkeleton from '@/presentation/common/ContentSkeleton.vue';
import DeskSelect from '@/presentation/common/DeskSelect.vue';

import CommitField from '../core/CommitField.vue';

defineOptions({ name: 'CatalogueSettingsPanel' });
const props = defineProps<{
  access: AccessControls;
  workspace: WorkspaceControls;
  snapshot: DesignSnapshot;
  pageId: string;
  selectedId: string | null;
  disabled: boolean;
  /** The design is being saved: edits still count, but nothing may replace the design. */
  saving?: boolean;
  /** Reads the shipped catalogues; `null` when one did not load, which it says itself. */
  loadTemplates: (locales: readonly CatalogueLocale[]) => Promise<CatalogueTemplates | null>;
}>();
const emit = defineEmits<{
  change: [snapshot: DesignSnapshot];
  connect: [snapshot: DesignSnapshot];
}>();
const { t } = useUiLocale();
const organizationId = props.workspace.organization.value!.id;
const errors = ref<string[]>([]),
  warnings = ref<string[]>([]);
/** The brand products are linked from: the design's own, else the operator's choice. */
const choice = ref('');
const brandId = computed({
  get: () => choice.value || designBrandId(props.snapshot, props.workspace.brands.value),
  set: (value) => (choice.value = value),
});
watch(
  () => connectedBrandId(props.snapshot),
  () => (choice.value = ''),
);
const { drafts, draftOf, isLoaded, loading, failure, refresh } = useCommerceDrafts(
  props.access,
  () => organizationId,
  () => [
    brandId.value,
    props.snapshot.catalogueSettings?.brandId,
    ...props.snapshot.pages.map((item) => item.catalogueSource?.brandId),
  ],
);
const { settings, copy, withSettings, updateCopy, updatePrice } = useCatalogueCopy(
  () => props.snapshot,
  (next) => apply(refreshCatalogue(next, drafts.value)),
);
const bindingProduct = ref(''),
  bindingField = ref<CatalogueBinding['field']>('name'),
  bindingKind = ref<'product' | 'shared'>('product'),
  bindingIndex = ref(0);
const page = computed(() => props.snapshot.pages.find((item) => item.id === props.pageId));
const selected = computed(() => page.value?.elements.find((item) => item.id === props.selectedId));
const source = computed(() =>
  draftOf(page.value ? (catalogueBrandId(props.snapshot, page.value) ?? brandId.value) : brandId.value),
);
const sourceProducts = computed(
  () => source.value?.snapshot.products.filter((item) => item.document.status !== 'archived') ?? [],
);
const photos = computed(
  () => page.value?.elements.filter((item) => item.role === 'photo' && item.type === 'image') ?? [],
);
const missingMediaProducts = computed(() => photos.value.filter((item) => !item.productId).length);
const unlinkedText = computed(
  () =>
    props.snapshot.pages
      .flatMap((item) => item.elements)
      .filter((item) => item.type === 'text' && item.role !== 'page-number' && !item.binding).length,
);
const productFields = [
  'name',
  'fabric',
  'decoration',
  'description',
  'details',
  'notes',
  'sizes',
  'price',
  'price-label',
  'currency',
] as const;
watch(selected, (element) => {
  if (element?.binding) {
    bindingKind.value = element.binding.kind;
    bindingField.value = element.binding.field;
    if (element.binding.kind === 'product') {
      bindingProduct.value = element.binding.productId ?? element.productId ?? '';
      bindingIndex.value = element.binding.index ?? 0;
    }
  } else bindingProduct.value = element?.productId ?? '';
});

/** Hands an edit to the designer as one step, with what it leaves to review. */
function apply({ snapshot, warnings: notes }: CatalogueEditResult): void {
  warnings.value = notes;
  emit('change', snapshot);
}
/** Runs one edit; the notice of the previous one goes away, and a refused one says why. */
function attempt(edit: () => void, refusal = 'Unable to connect this field.'): void {
  errors.value = [];
  try {
    edit();
  } catch (cause) {
    errors.value = [cause instanceof Error ? cause.message : t(refusal)];
  }
}
let isWaiting = false;
/** Runs an edit once what it needs has loaded, unless the design changed meanwhile; `null` did not load. */
async function attemptAfter<T>(work: () => Promise<T>, changed: string, edit: (value: NonNullable<T>) => void) {
  if (isWaiting) return;
  const before = props.snapshot;
  isWaiting = true;
  errors.value = [];
  try {
    const value = await work();
    if (value === null || value === undefined) return;
    if (before === props.snapshot) attempt(() => edit(value));
    else errors.value = [t(changed)];
  } finally {
    isWaiting = false;
  }
}

const language = (locale: CatalogueLocale) =>
  attemptAfter(
    () => props.loadTemplates([props.snapshot.locale, locale]),
    'The design changed while the language loaded. Choose the language again.',
    (templates) => {
      const local = localizeUnboundTemplate(props.snapshot, locale, {
          from: templates[props.snapshot.locale],
          to: templates[locale],
        }),
        result = refreshCatalogue(local.snapshot, drafts.value, locale);
      apply({ ...result, warnings: [...local.warnings, ...result.warnings] });
    },
  );
const refreshValues = () =>
  attemptAfter(refresh, 'The design changed while products loaded. Refresh again.', (isFresh) => {
    if (isFresh) apply(refreshCatalogue(props.snapshot, drafts.value));
  });
function connect(): void {
  const draft = draftOf(brandId.value);
  if (!draft) return;
  void attemptAfter(
    () => props.loadTemplates(['en']),
    'The design changed while products were being connected. Connect them again.',
    ({ en }) => {
      const result = connectCatalogueProducts(props.snapshot, draft, en!);
      warnings.value = result.warnings;
      emit('connect', result.snapshot);
    },
  );
}
const group = (value: CatalogueSettings['mediaGroup']) =>
  attempt(() => {
    const next = withSettings((current) => (current.mediaGroup = value))!;
    apply(randomizeCatalogue(next, drafts.value, organizationId));
  });
const randomize = (pageId?: string) =>
  attempt(() => apply(randomizeCatalogue(props.snapshot, drafts.value, organizationId, pageId)));
/** What the selected text is to show, as the fields say. */
function chosenBinding(): CatalogueBinding {
  if (bindingKind.value === 'shared') return { kind: 'shared', field: bindingField.value as keyof CatalogueCopy };
  return {
    kind: 'product',
    field: bindingField.value as Extract<CatalogueBinding, { kind: 'product' }>['field'],
    productId: bindingProduct.value,
    ...(['price', 'price-label', 'currency'].includes(bindingField.value) ? { index: bindingIndex.value } : {}),
  };
}
const bind = () =>
  attempt(() => {
    if (!selected.value || !page.value) return;
    const binding = chosenBinding(),
      next = bindCatalogueElement(props.snapshot, page.value.id, selected.value.id, binding);
    next.catalogueSettings = catalogueSettings(next);
    if (binding.kind === 'product' && brandId.value) next.catalogueSettings.brandId ??= brandId.value;
    apply(refreshCatalogue(next, drafts.value));
  });
const unbind = () =>
  attempt(() => {
    if (page.value && selected.value)
      emit('change', bindCatalogueElement(props.snapshot, page.value.id, selected.value.id, null));
  });
const linkPhoto = (productId: string) =>
  attempt(() => {
    if (!selected.value || selected.value.type !== 'image' || !page.value) return;
    const next = cloneSnapshot(props.snapshot),
      target = next.pages
        .find((item) => item.id === page.value!.id)!
        .elements.find((item) => item.id === selected.value!.id)!;
    if (productId) target.productId = productId;
    else delete target.productId;
    next.catalogueSettings = catalogueSettings(next);
    if (productId && brandId.value) next.catalogueSettings.brandId ??= brandId.value;
    emit('change', next);
  });
function mediaOptions(productId?: string) {
  const product = sourceProducts.value.find((item) => item.document.id === productId);
  return product ? catalogueMedia(product, settings.value!.mediaGroup) : [];
}
const photo = (elementId: string, hash: string) =>
  attempt(() => {
    const frame = page.value?.elements.find((item) => item.id === elementId);
    const image = mediaOptions(frame?.productId).find((item) => item.sha256 === hash);
    if (page.value && image)
      emit(
        'change',
        replaceCataloguePhoto(props.snapshot, page.value.id, elementId, image, drafts.value, organizationId),
      );
  }, 'Unable to replace this photo.');
</script>

<template>
  <section class="design-paper catalogue-settings" :aria-label="t('Catalogue content settings')">
    <div class="settings-toolbar">
      <Button variant="outline" :is-disabled="disabled || loading" :is-loading="loading" @click="refresh">{{
        t('Refresh')
      }}</Button>
    </div>
    <fieldset :disabled="disabled || loading">
      <div class="settings-toolbar">
        <label
          >{{ t('Catalogue language')
          }}<DeskSelect
            :model-value="snapshot.locale"
            @update:model-value="language"
            :label="t('Catalogue language')"
            :disabled="disabled || loading"
            :options="[...catalogueLocales.map((locale) => ({ value: locale.code, label: locale.name }))]"
        /></label>
        <label
          >{{ t('Photo group for all products')
          }}<DeskSelect
            :model-value="settings!.mediaGroup"
            @update:model-value="group"
            :label="t('Photo group for all products')"
            :disabled="disabled || loading"
            :options="[...catalogueMediaGroups.map((group) => ({ value: group, label: t(group) }))]"
        /></label>
        <button type="button" @click="randomize()">
          {{ t('Randomize whole catalogue') }}
        </button>
        <button type="button" @click="refreshValues">
          {{ t('Refresh saved product values') }}
        </button>
      </div>
      <details>
        <summary>{{ t('Shared text and prices') }}</summary>
        <div class="copy-grid">
          <label v-for="key in catalogueCopyFields" :key="key"
            >{{ t(CatalogueCopyLabels[key])
            }}<CommitField
              as="textarea"
              :value="copy![key]"
              maxlength="1000"
              rows="2"
              :lang="snapshot.locale"
              :dir="catalogueLocales.find((item) => item.code === snapshot.locale)?.dir"
              @commit="updateCopy(key, $event)"
            />
          </label>
        </div>
        <div class="price-options">
          <label v-for="(label, key) in CataloguePriceLabels" :key="key"
            ><input
              type="checkbox"
              :checked="settings!.priceDisplay[key]"
              @change="updatePrice(key, ($event.target as HTMLInputElement).checked)"
            />{{ t(label) }}</label
          >
        </div>
        <p>
          {{ t('Names, materials and prices are edited in Products. Refresh brings saved values into this design.') }}
        </p>
      </details>
      <details>
        <summary>{{ t('Page photographs') }}</summary>
        <button type="button" :disabled="!photos.some((item) => item.productId)" @click="randomize(pageId)">
          {{ t('Randomize this page') }}
        </button>
        <div class="photo-choices">
          <label v-for="frame in photos" :key="frame.id"
            >{{ frame.label
            }}<DeskSelect
              :model-value="frame.src?.split('/').at(-1) ?? null"
              @update:model-value="photo(frame.id, $event)"
              :label="frame.label"
              :disabled="!frame.productId || disabled || loading"
              :options="[
                { value: '' as const, label: t('Choose product image') },
                ...mediaOptions(frame.productId).map((image) => ({
                  value: image.sha256,
                  label: image.alt || image.fileName,
                })),
              ]"
            /><span v-if="!frame.productId">{{ t('Select this frame to connect its product.') }}</span></label
          >
        </div>
        <p v-if="missingMediaProducts">
          {{ missingMediaProducts }}
          {{ t('photo frames need a product connection.') }}
        </p>
      </details>
      <details>
        <summary>{{ t('Connect the existing layout to products') }}</summary>
        <label
          >{{ t('Product brand')
          }}<DeskSelect
            v-model="brandId"
            :label="t('Product brand')"
            :disabled="disabled || loading"
            :options="[
              { value: '' as const, label: t('Choose brand') },
              ...(workspace.brands.value ?? []).map((brand) => ({ value: brand.id, label: brand.name })),
            ]"
        /></label>
        <button type="button" :disabled="!draftOf(brandId) || saving" @click="connect">
          {{ t('Connect products in a new copy') }}
        </button>
        <p>
          {{ t('Known template fields are connected by their original IDs. Custom text remains editable.') }}
        </p>
        <p>
          {{ unlinkedText }}
          {{ t('text frames remain unlinked. Review them when changing catalogue language.') }}
        </p>
        <template v-if="selected?.type === 'text'">
          <h3>{{ selected.label }}</h3>
          <div class="binding-fields">
            <label
              >{{ t('Text source')
              }}<DeskSelect
                v-model="bindingKind"
                @update:model-value="bindingField = $event === 'shared' ? 'header' : 'name'"
                :label="t('Text source')"
                :disabled="disabled || loading"
                :options="[
                  { value: 'product' as const, label: t('Product') },
                  { value: 'shared' as const, label: t('Shared catalogue text') },
                ]" /></label
            ><label
              >{{ t('Field')
              }}<DeskSelect
                v-model="bindingField"
                :label="t('Field')"
                :disabled="disabled || loading"
                :options="[
                  ...(bindingKind === 'shared' ? catalogueCopyFields : productFields).map((field) => ({
                    value: field,
                    label: t(field),
                  })),
                ]" /></label
            ><label v-if="bindingKind === 'product'"
              >{{ t('Product')
              }}<DeskSelect
                v-model="bindingProduct"
                :label="t('Product')"
                :disabled="disabled || loading"
                :options="[
                  { value: '' as const, label: t('Choose product') },
                  ...sourceProducts.map((product) => ({ value: product.document.id, label: product.document.id })),
                ]" /></label
            ><label v-if="bindingKind === 'product' && ['price', 'price-label', 'currency'].includes(bindingField)"
              >{{ t('Price tier') }}<input v-model.number="bindingIndex" type="number" min="0" max="49"
            /></label>
          </div>
          <button type="button" :disabled="bindingKind === 'product' && !bindingProduct" @click="bind">
            {{ t('Connect selected text') }}</button
          ><button
            v-if="
              selected.binding &&
              !(
                selected.binding.kind === 'product' &&
                ['price', 'price-label', 'currency'].includes(selected.binding.field)
              )
            "
            type="button"
            @click="unbind"
          >
            {{ t('Make this text independent') }}
          </button>
        </template>
        <label v-else-if="selected?.type === 'image' && selected.role === 'photo'"
          >{{ t('Product for selected photo')
          }}<DeskSelect
            :model-value="selected.productId ?? ''"
            @update:model-value="linkPhoto"
            :label="t('Product for selected photo')"
            :disabled="disabled || loading"
            :options="[
              { value: '' as const, label: t('Unconnected photo') },
              ...sourceProducts.map((product) => ({ value: product.document.id, label: product.document.id })),
            ]"
        /></label>
        <p v-else>
          {{ t('Select a text or photo frame on the canvas to connect it manually.') }}
        </p>
      </details>
    </fieldset>
    <ContentSkeleton v-if="loading && !isLoaded" variant="rows" :cards="2" :label="t('Loading saved products…')" />
    <p v-else-if="failure && !source" class="query-label" role="status">{{ t('Saved products unavailable') }}</p>
    <p v-for="error in errors" :key="error" class="editor-alert" role="alert">
      {{ translateDesignerNotice(error, t) }}
    </p>
    <details v-if="warnings.length" open class="catalogue-warnings">
      <summary>{{ warnings.length }} {{ t('items need review') }}</summary>
      <ul>
        <li v-for="warning in warnings" :key="warning">
          {{ translateDesignerNotice(warning, t) }}
        </li>
      </ul>
    </details>
  </section>
</template>

<style scoped>
.catalogue-settings {
  border: 1px solid var(--color-border, #d8d0c2);
  background: #fbf9f3;
  padding: 16px;
  border-radius: 10px;
  margin: 16px 0;
  font-size: 13px;
}
.catalogue-settings fieldset {
  border: 0;
  padding: 0;
  display: grid;
  gap: 12px;
}
.catalogue-settings > .settings-toolbar {
  margin-bottom: 12px;
}
.settings-toolbar,
.price-options,
.binding-fields {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: end;
}
label {
  display: grid;
  gap: 5px;
  min-width: 150px;
  max-width: 100%;
}
.price-options label {
  display: flex;
  align-items: center;
  gap: 5px;
}
input,
textarea {
  border: 1px solid var(--color-border, #d8d0c2);
  padding: 7px;
  border-radius: 5px;
  background: #fffdf8;
  color: inherit;
  font: inherit;
  max-width: 100%;
  box-sizing: border-box;
}
button {
  border: 1px solid var(--color-border, #b6aa96);
  border-radius: 5px;
  padding: 8px 10px;
  cursor: pointer;
  background: #fffdf8;
  color: inherit;
  font: inherit;
}
button:disabled,
fieldset:disabled {
  opacity: 0.65;
}
details {
  border-top: 1px solid var(--color-border, #d8d0c2);
  padding-top: 10px;
}
summary {
  cursor: pointer;
  font-weight: 600;
  margin-bottom: 10px;
}
p {
  margin: 5px 0;
  line-height: 1.5;
}
.copy-grid,
.photo-choices {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 12px;
  margin: 12px 0;
}
.catalogue-warnings {
  max-height: 190px;
  overflow: auto;
  color: #78551a;
}
ul {
  margin: 0;
  padding-left: 20px;
}
.binding-fields {
  margin: 10px 0;
}
textarea {
  resize: vertical;
}
.photo-choices span {
  font-size: 11px;
}
</style>
