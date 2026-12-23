<script setup lang="ts">
import DeskSelect from '@/presentation/common/DeskSelect.vue';
import { computed, nextTick, onScopeDispose, ref, useTemplateRef, watch } from 'vue';
import { RouterLink } from 'vue-router';
import type { AccessControls } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { requestConfirmation, notifyError } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { unnamedSlug, useCatalogueGallery } from '@/application/design/hooks/UseCatalogueGallery';
import { formatDeskDate } from '@/domain/common/DeskDates';
import { designEditorUrl } from '@/domain/common/EditorNavigation';
import { Modal, ModalContent, ModalTitle } from '@wod-sdk-beta/fe/presentation/overlays';
import ContentSkeleton from '@/presentation/common/ContentSkeleton.vue';
import { Button, LoadMoreButton } from '@wod-sdk-beta/fe/presentation/actions';
import { SkeletonState } from '@wod-sdk-beta/fe/presentation/feedback';
import { catalogueLocales, type CatalogueLocale } from '@/domain/common/models/Commerce';
import { catalogueMetadata, catalogueSlug, createCatalogue } from '@/domain/design/catalogue/CatalogueDocuments';
import { catalogueSettings, designBrandId } from '@/domain/design/catalogue/CatalogueEditing';
import {
  cloneSnapshot,
  validCatalogueSlug,
  type CatalogueMetadata,
  type DesignDocument,
  type DesignSnapshot,
  type DesignSummary,
} from '@/domain/common/models/EditorModels';
import CatalogueCover from './CatalogueCover.vue';

defineOptions({ name: 'CatalogueGalleryPage' });
const props = defineProps<{ access: AccessControls; workspace: WorkspaceControls }>();
const { t, uiLocale } = useUiLocale();
const cards = useTemplateRef<HTMLElement>('cards');
const { organizationId, list, busy, locked, open, save, duplicate, ...commands } = useCatalogueGallery(
  props.access,
  props.workspace,
  cards,
);
const { loader, designs, search, searchText, isLoaded, loading, refresh } = list;
/** Settings of a catalogue that does not exist yet: both outputs, and one web page to start from. */
const newMetadata = (pages: CatalogueMetadata['web']['pages'] = []): CatalogueMetadata => ({
  slug: '',
  description: '',
  isActive: false,
  outputs: { web: true, pdf: true },
  web: { theme: 'editorial', pages },
});
const webPage = (title: string): CatalogueMetadata['web']['pages'][number] => ({
  id: crypto.randomUUID(),
  title,
  layout: 'grid',
  isActive: true,
  productIds: [],
});
const selected = ref<DesignDocument | null>(null),
  name = ref(''),
  locale = ref<CatalogueLocale>('uz'),
  brandId = ref(''),
  metadata = ref(newMetadata());
const dialogOpen = ref(false),
  baseline = ref(''),
  slugError = ref(''),
  /** The address was written by hand, so the name no longer sets it. */
  isSlugOwn = ref(false),
  /** Somebody saved the open catalogue first; its latest settings have to be loaded before another save. */
  isStale = ref(false);
const reloadButton = ref<HTMLButtonElement>();
const serialize = () =>
  JSON.stringify({ name: name.value, locale: locale.value, brandId: brandId.value, metadata: metadata.value });
const dirty = computed(() => dialogOpen.value && serialize() !== baseline.value);
watch(dirty, (value) => props.access.setDirty(value), { flush: 'sync' });
onScopeDispose(() => props.access.setDirty(false));
async function close() {
  if (busy.value) return;
  if (
    dirty.value &&
    !(await requestConfirmation(t('Discard unsaved catalogue settings?'), { confirmLabel: t('Discard changes') }))
  )
    return;
  dialogOpen.value = false;
}
function formats(item: DesignSummary) {
  return item.catalogue?.outputs ?? { web: false, pdf: true };
}
function show(document: DesignDocument | null) {
  selected.value = document;
  name.value = document?.title ?? '';
  locale.value = document?.snapshot.locale ?? 'uz';
  brandId.value = document
    ? designBrandId(document.snapshot, props.workspace.brands.value)
    : (props.workspace.brands.value?.[0]?.id ?? '');
  metadata.value = document ? catalogueMetadata(document.snapshot) : newMetadata([webPage(t('Collection'))]);
  if (document && !document.snapshot.catalogue) metadata.value.slug = unnamedSlug(document.id);
  slugError.value = '';
  isSlugOwn.value = false;
  isStale.value = false;
  baseline.value = serialize();
  dialogOpen.value = true;
}
async function edit(item?: Pick<DesignSummary, 'id'>) {
  if (locked.value) return;
  const document = item ? await open(item.id) : null;
  if (!item || document) show(document);
}
function nameChanged() {
  if (!selected.value && !isSlugOwn.value) metadata.value.slug = catalogueSlug(name.value);
}
/** The design to save: a new one, or the open one with these settings over it. */
function composed(): DesignSnapshot {
  if (metadata.value.outputs.web && !metadata.value.web.pages.length) metadata.value.web.pages = [webPage(name.value)];
  const created = () => createCatalogue(name.value, locale.value, metadata.value, brandId.value);
  if (!selected.value) return created();
  const snapshot = cloneSnapshot(selected.value.snapshot);
  snapshot.catalogue = JSON.parse(JSON.stringify(metadata.value)) as CatalogueMetadata;
  // Content language changes belong in the designers, which resolve translated bindings together.
  if (metadata.value.outputs.pdf && !snapshot.pages.length) snapshot.pages = created().pages;
  snapshot.catalogueSettings = catalogueSettings(snapshot);
  snapshot.catalogueSettings.brandId = brandId.value;
  return snapshot;
}
async function submit() {
  if (locked.value || isStale.value) return;
  slugError.value = validCatalogueSlug(metadata.value.slug)
    ? ''
    : t(
        'Use 1–100 lowercase letters or numbers, separated by single hyphens. This slug must not be a reserved site path.',
      );
  if (slugError.value) return;
  if (!name.value.trim() || !brandId.value || (!metadata.value.outputs.web && !metadata.value.outputs.pdf)) {
    notifyError(t('Choose a name, brand and at least one output.'));
    return;
  }
  const outcome = await save(selected.value, name.value.trim(), composed());
  if (outcome === 'saved') dialogOpen.value = false;
  if (outcome !== 'conflict') return;
  isStale.value = true;
  await nextTick();
  reloadButton.value?.focus();
}
async function remove(item: DesignSummary) {
  if (
    locked.value ||
    !(await requestConfirmation(
      t('Remove “{name}” from the catalogue gallery? Saved history and published editions are preserved.', {
        name: item.title,
      }),
      { confirmLabel: t('Remove catalogue') },
    ))
  )
    return;
  await commands.archive(item);
}
</script>
<template>
  <section class="catalogue-gallery">
    <header>
      <div>
        <h1 class="sr-only">{{ t('Catalogues') }}</h1>
        <p>{{ t('Create one catalogue and design its website, PDF, or both.') }}</p>
      </div>
      <div class="designer-actions">
        <Button
          variant="outline"
          :is-disabled="busy || loading || access.busy.value"
          :is-loading="loading"
          @click="refresh"
          >{{ t('Refresh') }}</Button
        ><button type="button" :disabled="locked" @click="edit()">{{ t('New catalogue') }}</button>
      </div>
    </header>
    <label class="search"
      >{{ t('Find a catalogue')
      }}<input v-model="search" type="search" :placeholder="t('Name or slug')" maxlength="160"
    /></label>
    <ContentSkeleton v-if="loading && !isLoaded" :cards="3" :label="t('Loading catalogues')" />
    <div v-if="isLoaded || !loading" class="query-region" :aria-busy="loading">
      <p v-if="!isLoaded" role="status" class="query-label">{{ t('Catalogues unavailable') }}</p>
      <p v-else-if="!designs.length" class="query-label">
        {{ searchText ? t('No catalogues match this search.') : t('Create your first catalogue.') }}
      </p>
      <div v-else ref="cards" class="catalogue-grid">
        <article v-for="(item, index) in designs" :key="item.id" v-bind="loader.itemAttrs(index)">
          <CatalogueCover :design="item" />
          <div class="card-body">
            <div class="card-heading">
              <h2>{{ item.title }}</h2>
              <span>{{ (item.catalogue?.isActive ?? true) ? t('Active') : t('Inactive') }}</span>
            </div>
            <p v-if="item.catalogue?.slug" class="slug">/{{ item.catalogue.slug }}</p>
            <p>{{ item.catalogue?.description }}</p>
            <small
              >{{ t('Last edited') }} · <SkeletonState v-if="loading" class="inline-block h-4 w-32" /><span v-else>{{
                formatDeskDate(item.updatedAtUtc, uiLocale)
              }}</span></small
            >
            <div class="designer-actions">
              <RouterLink
                v-if="formats(item).web"
                class="designer-link"
                :to="designEditorUrl(organizationId, 'catalogue', item.id, null, 'web')"
                >{{ t('Web designer') }}</RouterLink
              ><RouterLink
                v-if="formats(item).pdf"
                class="designer-link"
                :to="designEditorUrl(organizationId, 'catalogue', item.id, null, 'pdf')"
                >{{ t('PDF designer') }}</RouterLink
              >
            </div>
            <div class="card-actions">
              <button type="button" :disabled="locked" @click="edit(item)">{{ t('Settings') }}</button
              ><button type="button" :disabled="locked" @click="duplicate(item)">{{ t('Duplicate') }}</button
              ><button type="button" :disabled="locked" @click="commands.toggleActive(item)">
                {{ (item.catalogue?.isActive ?? true) ? t('Deactivate') : t('Activate') }}</button
              ><button type="button" :disabled="locked" @click="remove(item)">{{ t('Remove') }}</button>
            </div>
          </div>
        </article>
      </div>
      <LoadMoreButton v-if="designs.length" :loader="loader" />
    </div>
    <p class="catalogue-note">
      {{
        t(
          'Changes affect the working catalogue. Published editions change only after explicit preparation and publication.',
        )
      }}
    </p>
    <Modal
      :open="dialogOpen"
      :can-dismiss-on-escape="!busy"
      :can-dismiss-on-outside-click="!busy"
      @update:open="
        (value) => {
          if (!value) void close();
        }
      "
      ><ModalContent v-if="dialogOpen" :is-blurred="true" class="catalogue-settings-modal"
        ><form @submit.prevent="submit">
          <header>
            <ModalTitle>{{ selected ? t('Catalogue settings') : t('New catalogue') }}</ModalTitle
            ><button type="button" :disabled="busy" @click="close()">{{ t('Close') }}</button>
          </header>
          <fieldset :disabled="busy">
            <label>{{ t('Name') }}<input v-model="name" maxlength="160" required @input="nameChanged" /></label
            ><label
              >{{ t('Slug')
              }}<input
                v-model="metadata.slug"
                maxlength="100"
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                :aria-invalid="!!slugError"
                :aria-describedby="slugError ? 'slug-error' : undefined"
                required
                @input="isSlugOwn = !!metadata.slug"
              /><span v-if="slugError" id="slug-error" role="alert">{{ slugError }}</span></label
            ><label>{{ t('Description') }}<textarea v-model="metadata.description" maxlength="2000" rows="3" /></label>
            <label
              >{{ t('Brand')
              }}<DeskSelect
                v-model="brandId"
                required
                :label="t('Brand')"
                :disabled="busy"
                :options="[
                  { value: '' as const, label: t('Choose brand') },
                  ...(workspace.brands.value ?? []).map((brand) => ({ value: brand.id, label: brand.name })),
                ]"
            /></label>
            <label v-if="!selected"
              >{{ t('Catalogue language')
              }}<DeskSelect
                v-model="locale"
                :label="t('Catalogue language')"
                :disabled="busy"
                :options="[...catalogueLocales.map((language) => ({ value: language.code, label: language.name }))]"
            /></label>
            <div class="output-options">
              <label><input v-model="metadata.outputs.web" type="checkbox" />{{ t('Web catalogue') }}</label
              ><label><input v-model="metadata.outputs.pdf" type="checkbox" />{{ t('PDF catalogue') }}</label
              ><label><input v-model="metadata.isActive" type="checkbox" />{{ t('Active') }}</label>
            </div>
          </fieldset>
          <div v-if="isStale" class="stale-settings" role="alert">
            <p>
              {{
                t('Somebody saved this catalogue while you were editing. Load the latest settings, then change them.')
              }}
            </p>
            <button ref="reloadButton" type="button" :disabled="busy" @click="edit(selected!)">
              {{ t('Load latest settings') }}
            </button>
          </div>
          <button type="submit" :disabled="busy || isStale">{{ busy ? t('Saving…') : t('Save catalogue') }}</button>
        </form></ModalContent
      ></Modal
    >
  </section>
</template>
<style scoped>
.catalogue-gallery {
  display: grid;
  gap: 24px;
  color: var(--color-foreground);
}
header,
.card-heading,
.designer-actions,
.card-actions,
.output-options {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
}
h2 {
  font-size: 19px;
  margin: 0;
}
p {
  font-size: 14px;
  line-height: 1.6;
}
.search {
  max-width: 420px;
}
.catalogue-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 24px;
}
.catalogue-grid article {
  border: 1px solid var(--color-border, #d9d3c7);
  border-radius: 12px;
  overflow: hidden;
  background: var(--color-card, #fffdf8);
}
.card-body {
  padding: 20px;
  display: grid;
  gap: 14px;
}
.slug,
small,
.catalogue-note {
  font-size: 12px;
  color: var(--color-muted-foreground, #6e6b61);
}
.designer-actions {
  justify-content: start;
}
.card-actions {
  border-top: 1px solid var(--color-border, #ded8cc);
  padding-top: 12px;
  justify-content: start;
}
.card-actions button {
  font-size: 12px;
  background: transparent;
  padding: 6px;
}
.output-options {
  justify-content: start;
}
.output-options label {
  display: flex;
  gap: 7px;
  align-items: center;
}
label {
  display: grid;
  gap: 7px;
  font-size: 13px;
}
input,
textarea,
button,
.designer-link {
  font: inherit;
  color: inherit;
  border: 1px solid var(--color-border, #c9c1b1);
  border-radius: 6px;
  padding: 9px;
  background: var(--color-card, #fffdf8);
}
button {
  cursor: pointer;
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
.stale-settings {
  display: grid;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--color-border, #c9c1b1);
  border-radius: 6px;
}
.catalogue-settings-modal {
  width: min(550px, calc(100vw - 32px));
  max-height: 90dvh;
  overflow: auto;
  border: 1px solid #ccc4b5;
  border-radius: 14px;
  padding: 24px;
  background: var(--color-card, #fffdf8);
  color: inherit;
}
.catalogue-settings-modal form,
fieldset {
  display: grid;
  gap: 18px;
}
fieldset {
  border: 0;
  padding: 0;
}
input,
textarea,
:deep(.desk-select-trigger) {
  box-sizing: border-box;
  max-width: 100%;
  min-width: 0;
}
@media (max-width: 600px) {
  h1 {
    font-size: 32px;
  }
  .catalogue-settings-modal {
    width: 100%;
    max-width: none;
    min-height: 100dvh;
    max-height: 100dvh;
    border: 0;
    border-radius: 0;
    margin: 0;
    box-sizing: border-box;
  }
}
</style>
