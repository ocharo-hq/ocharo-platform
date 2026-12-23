<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { Button, RefreshButton } from '@wod-sdk-beta/fe/presentation/actions';
import { InertPill } from '@wod-sdk-beta/fe/presentation/display';
import { SkeletonStateGroup, SkeletonStateSlot } from '@wod-sdk-beta/fe/presentation/feedback';
import {
  CheckboxField,
  Field,
  SearchInput,
  TextAreaInput,
  TextInput,
  ToggleGroup,
  ToggleInput,
} from '@wod-sdk-beta/fe/presentation/forms';
import { Modal, ModalContent, ModalTitle } from '@wod-sdk-beta/fe/presentation/overlays';
import { useRefresh } from '@wod-sdk-beta/fe/query';
import { catalogueMetadata, GalleryAction, useCatalogueGallery } from '../../application/design/UseCatalogueGallery';
import { useGalleryRecovery, type GallerySettingsEdits } from '../../application/design/UseGalleryRecovery';
import { notifyError, requestConfirmation } from '../../application/common/UseFeedback';
import { useIdentitySession } from '../../application/common/UseIdentitySession';
import { useUnsavedGuard } from '../../application/common/UseUnsavedGuard';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { catalogueLanguages, type CatalogueLanguage } from '../../domain/catalogue/CatalogueLanguages';
import { MergeExtensions } from '../../domain/catalogue/MergeExtensions';
import { catalogueSlug, emptyMetadata } from '../../domain/design/CatalogueDesign';
import { DesignLimits } from '../../domain/design/DesignBounds';
import {
  CatalogueMetadataExtensions,
  type MetadataSetting,
  type NamedMetadata,
} from '../../domain/design/CatalogueMetadataExtensions';
import {
  validCatalogueSlug,
  type CatalogueMetadata,
  type DesignDocument,
  type DesignSummary,
} from '../../domain/design/EditorModels';
import RevisionConflict from '../catalogue/RevisionConflict.vue';
import CatalogueSelect from '../common/CatalogueSelect.vue';
import ContentSkeleton from '../common/ContentSkeleton.vue';
import RecoveryNotice from '../common/RecoveryNotice.vue';
import ResultEmpty from '../common/ResultEmpty.vue';
import SessionConnection from '../common/SessionConnection.vue';

/** Renders the saved catalogues with their settings dialog and the ways into both designers. */
defineOptions({ name: 'CatalogueGalleryPage' });
/** The question asked before unsaved settings are dropped. @internal */
const DiscardMessage = 'Discard unsaved catalogue settings?';
/** The name of each setting two versions can disagree on. @internal */
const SettingLabels: Readonly<Record<MetadataSetting, string>> = {
  name: 'Name',
  slug: 'Slug',
  description: 'Description',
  web: 'Web catalogue',
  pdf: 'PDF catalogue',
  isActive: 'Active',
};
const languageOptions = catalogueLanguages.map((item) => ({ value: item.code, label: item.label }));
const router = useRouter();
const { t, uiLocale } = useUiLocale();
const { canEdit: sessionCanEdit, isAuthenticated } = useIdentitySession();
const { documents, archived, loading, loaded, busy: locked, conflict, ...gallery } = useCatalogueGallery();
const { refresh, refreshing } = useRefresh(gallery.load);
const query = ref('');
const selected = ref<DesignDocument | null>(null);
const name = ref('');
const locale = ref<CatalogueLanguage>('uz');
const metadata = ref<CatalogueMetadata>(emptyMetadata());
const dialogOpen = ref(false);
const baseline = ref('');
const slugError = ref('');
const resultBusy = computed(() => loading.value || refreshing.value);
const visible = computed(() =>
  documents.value.filter((item) =>
    `${item.title} ${item.catalogue?.slug ?? ''}`.toLowerCase().includes(query.value.toLowerCase()),
  ),
);
const emptyLabel = computed(() => {
  if (!loaded.value) return t('Content unavailable');
  if (query.value) return t('No catalogues match this search.');
  return archived.value ? t('No archived catalogues.') : t('Create your first catalogue.');
});
/** The settings the form and the newer saved catalogue disagree on. */
const conflicts = computed(() => {
  if (!conflict.value) return [];
  const word = (value: string | boolean) => (typeof value === 'boolean' ? t(value ? 'Yes' : 'No') : value);
  return CatalogueMetadataExtensions.differences(typed(), named(conflict.value)).map(({ key, mine, theirs }) => ({
    key,
    label: t(SettingLabels[key]),
    mine: word(mine),
    theirs: word(theirs),
  }));
});
const isEdited = () => serialize() !== baseline.value;
const isDirty = () => dialogOpen.value && isEdited();
useUnsavedGuard(isDirty, { message: DiscardMessage });
const recovery = useGalleryRecovery({ edits, read: gallery.read, restore: restoreEdits });
const keptEdits = recovery.offered;
const keptName = computed(() => keptEdits.value?.form.name.trim() ?? '');
onMounted(() => {
  recovery.open();
  void gallery.load();
});

/** Reads what the form holds. */
function typed(): NamedMetadata {
  return { name: name.value, metadata: metadata.value };
}
/** Reads the settings a saved catalogue holds. */
function named(design: DesignDocument): NamedMetadata {
  return { name: design.title, metadata: catalogueMetadata(design) };
}
function serialize() {
  return JSON.stringify({ name: name.value, locale: locale.value, metadata: metadata.value });
}
/** Reads the unsaved settings with what they started from; null when there are none. */
function edits(): GallerySettingsEdits | null {
  if (!isDirty()) return null;
  return MergeExtensions.copy({
    id: selected.value?.id ?? null,
    revision: selected.value?.revision ?? null,
    base: selected.value ? named(selected.value) : { name: '', metadata: emptyMetadata() },
    form: typed(),
    locale: locale.value,
    isConflicted: conflict.value !== null,
  });
}
/** Opens the dialog with settings kept from an earlier visit; a catalogue saved since then leaves the choice. */
function restoreEdits(kept: GallerySettingsEdits, design: DesignDocument | null) {
  fill(design);
  const merged = design ? CatalogueMetadataExtensions.merge(kept.base, kept.form, named(design)) : kept.form;
  name.value = merged.name;
  metadata.value = merged.metadata;
  locale.value = design?.snapshot.locale ?? kept.locale;
  gallery.settleConflict();
  const isNewer = design !== null && (kept.isConflicted || design.revision !== kept.revision);
  if (isNewer && isEdited()) gallery.meetConflict(design);
  dialogOpen.value = true;
}
async function close() {
  if (locked.value) return;
  if (isDirty() && !(await requestConfirmation(t(DiscardMessage), { confirmLabel: t('Discard changes') }))) return;
  dialogOpen.value = false;
}
async function edit(item?: DesignSummary) {
  const design = item ? await gallery.read(item.id) : null;
  if (item && !design) return;
  gallery.settleConflict();
  fill(design);
  dialogOpen.value = true;
}
/** Fills the form with a saved catalogue's settings, or with a new one's. */
function fill(design: DesignDocument | null) {
  selected.value = design;
  name.value = design?.title ?? '';
  locale.value = design?.snapshot.locale ?? 'uz';
  metadata.value = design ? catalogueMetadata(design) : emptyMetadata();
  slugError.value = '';
  baseline.value = serialize();
}
/** Moves the settings changed here onto a newer saved catalogue, so the next save keeps everything else it holds. */
function rebase(latest: DesignDocument) {
  if (!selected.value) return;
  const merged = CatalogueMetadataExtensions.merge(named(selected.value), typed(), named(latest));
  fill(latest);
  name.value = merged.name;
  metadata.value = merged.metadata;
}
function takeTheirs() {
  if (conflict.value) fill(conflict.value);
  gallery.settleConflict();
}
function nameChanged() {
  if (!selected.value) metadata.value.slug = catalogueSlug(name.value);
}
const formats = (item: DesignSummary) => item.catalogue?.outputs ?? { web: false, pdf: true };
function open(id: string, mode: 'web' | 'pdf') {
  void router.push(`/catalogues/${id}/${mode}`);
}
async function save() {
  if (locked.value) return;
  slugError.value = validCatalogueSlug(metadata.value.slug)
    ? ''
    : t(
        'Use 1–100 lowercase letters or numbers, separated by single hyphens. This slug must not be a reserved site path.',
      );
  if (slugError.value) return;
  if (!name.value.trim() || (!metadata.value.outputs.web && !metadata.value.outputs.pdf)) {
    notifyError(t('Choose a name and at least one output.'));
    return;
  }
  const saved = await gallery.save({
    design: selected.value,
    name: name.value.trim(),
    locale: locale.value,
    metadata: metadata.value,
  });
  if (saved) dialogOpen.value = false;
  else if (conflict.value) rebase(conflict.value);
}
function chooseView(value: unknown) {
  if (value === 'current' || value === 'archived') void gallery.showArchived(value === 'archived');
}
async function remove(item: DesignSummary) {
  if (
    locked.value ||
    !(await requestConfirmation(
      t('Remove “{name}” from the gallery? Public links will stop working. Saved history is retained.', {
        name: item.title,
      }),
      { confirmLabel: t('Remove catalogue') },
    ))
  )
    return;
  await gallery.remove(item);
}
</script>
<template>
  <section class="catalogue-gallery">
    <!-- The top bar names the page (developer, 2026-11-21): the heading stays for screen readers only. -->
    <header>
      <div>
        <h1 class="sr-only">{{ t('Catalogues') }}</h1>
        <p>{{ t('Create one catalogue and design its website, PDF, or both.') }}</p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <RefreshButton size="md" :is-refreshing="resultBusy" :is-disabled="locked" @click="refresh" /><Button
          v-if="!archived"
          :is-disabled="!sessionCanEdit || locked || !!keptEdits"
          @click="edit()"
        >
          {{ t('New catalogue') }}
        </Button>
      </div>
    </header>
    <RecoveryNotice
      v-if="keptEdits"
      class="rounded-xl border"
      :message="t('This tab kept catalogue settings that were not saved.')"
      :note="keptName ? t('Catalogue: {name}', { name: keptName }) : undefined"
      @restore="recovery.restore"
      @discard="recovery.discard"
    />
    <div class="gallery-filters">
      <div class="search">
        <Field :label="t('Find a catalogue')">
          <SearchInput v-model="query" :placeholder="t('Name or slug')" />
        </Field>
      </div>
      <ToggleGroup
        variant="segmented"
        :model-value="archived ? 'archived' : 'current'"
        :aria-label="t('Catalogues shown')"
        @update:model-value="chooseView"
      >
        <ToggleInput value="current" :is-disabled="locked">{{ t('Current') }}</ToggleInput>
        <ToggleInput value="archived" :is-disabled="locked">{{ t('Archived') }}</ToggleInput>
      </ToggleGroup>
    </div>
    <p v-if="archived" class="catalogue-note">
      {{ t('Restoring brings a catalogue back unpublished. Prepare and publish it again to reopen its public links.') }}
    </p>
    <div class="catalogue-result-region">
      <ContentSkeleton v-if="resultBusy && !loaded" :cards="3" variant="catalogue" :label="t('Loading catalogues')" />
      <SkeletonStateGroup v-else :is-loading="resultBusy" :label="t('Loading catalogues')">
        <ResultEmpty v-if="!visible.length" :label="emptyLabel" />
        <div v-else class="catalogue-grid">
          <article v-for="item in visible" :key="item.id">
            <div class="catalogue-cover">
              <span>Ocharo</span><strong>{{ item.title }}</strong
              ><small>{{ item.locale?.toUpperCase() ?? 'PDF' }}</small>
            </div>
            <div class="card-body">
              <div class="card-heading">
                <h2>{{ item.title }}</h2>
                <SkeletonStateSlot class="catalogue-value"
                  ><InertPill v-if="archived" variant="neutral" size="sm">{{ t('Archived') }}</InertPill
                  ><InertPill v-else :variant="(item.catalogue?.isActive ?? true) ? 'success' : 'neutral'" size="sm">{{
                    (item.catalogue?.isActive ?? true) ? t('Active') : t('Inactive')
                  }}</InertPill></SkeletonStateSlot
                >
              </div>
              <p v-if="item.catalogue?.slug" class="slug">/{{ item.catalogue.slug }}</p>
              <SkeletonStateSlot class="catalogue-value" :is-block="true"
                ><p>{{ item.catalogue?.description }}</p></SkeletonStateSlot
              >
              <small
                >{{ t('Last edited') }} ·
                <SkeletonStateSlot class="catalogue-value">{{
                  new Date(item.updatedAtUtc).toLocaleString(uiLocale)
                }}</SkeletonStateSlot></small
              >
              <div v-if="!archived" class="designer-actions">
                <Button v-if="formats(item).web" variant="outline" tone="neutral" @click="open(item.id, 'web')">{{
                  t('Web designer')
                }}</Button
                ><Button v-if="formats(item).pdf" variant="outline" tone="neutral" @click="open(item.id, 'pdf')">{{
                  t('PDF designer')
                }}</Button>
              </div>
              <div v-if="archived" class="card-actions">
                <Button
                  variant="outline"
                  tone="neutral"
                  size="sm"
                  :is-disabled="!sessionCanEdit || (locked && !gallery.isPending(GalleryAction.Restore, item.id))"
                  :is-loading="gallery.isPending(GalleryAction.Restore, item.id)"
                  @click="gallery.restore(item)"
                >
                  {{ gallery.isPending(GalleryAction.Restore, item.id) ? t('Working…') : t('Restore') }}
                </Button>
              </div>
              <div v-else class="card-actions">
                <Button
                  variant="ghost"
                  tone="neutral"
                  size="sm"
                  :is-disabled="locked || !!keptEdits"
                  @click="edit(item)"
                  >{{ t('Settings') }}</Button
                ><Button
                  variant="ghost"
                  tone="neutral"
                  size="sm"
                  :is-disabled="!sessionCanEdit || (locked && !gallery.isPending(GalleryAction.Duplicate, item.id))"
                  :is-loading="gallery.isPending(GalleryAction.Duplicate, item.id)"
                  @click="gallery.duplicate(item.id)"
                >
                  {{ gallery.isPending(GalleryAction.Duplicate, item.id) ? t('Working…') : t('Duplicate') }}</Button
                ><Button
                  variant="ghost"
                  tone="neutral"
                  size="sm"
                  :is-disabled="!sessionCanEdit || (locked && !gallery.isPending(GalleryAction.Activate, item.id))"
                  :is-loading="gallery.isPending(GalleryAction.Activate, item.id)"
                  @click="gallery.toggleActive(item.id)"
                >
                  {{
                    gallery.isPending(GalleryAction.Activate, item.id)
                      ? t('Working…')
                      : (item.catalogue?.isActive ?? true)
                        ? t('Deactivate')
                        : t('Activate')
                  }}</Button
                ><Button
                  variant="ghost"
                  tone="danger"
                  size="sm"
                  :is-disabled="!sessionCanEdit || (locked && !gallery.isPending(GalleryAction.Remove, item.id))"
                  :is-loading="gallery.isPending(GalleryAction.Remove, item.id)"
                  @click="remove(item)"
                >
                  {{ gallery.isPending(GalleryAction.Remove, item.id) ? t('Working…') : t('Remove') }}
                </Button>
              </div>
            </div>
          </article>
        </div>
      </SkeletonStateGroup>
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
      :can-dismiss-on-escape="!locked"
      :can-dismiss-on-outside-click="!locked"
      @update:open="
        (value) => {
          if (!value) void close();
        }
      "
      ><ModalContent v-if="dialogOpen" :is-blurred="true" class="catalogue-settings-modal"
        ><form @submit.prevent="save">
          <header>
            <ModalTitle>{{ selected ? t('Catalogue settings') : t('New catalogue') }}</ModalTitle
            ><Button variant="outline" tone="neutral" :is-disabled="locked" @click="close()">{{ t('Close') }}</Button>
          </header>
          <SessionConnection v-if="!isAuthenticated" />
          <fieldset :disabled="!sessionCanEdit || locked">
            <Field :label="t('Name')">
              <TextInput
                v-model="name"
                :maxlength="DesignLimits.TitleLength"
                is-required
                @update:model-value="nameChanged"
              />
            </Field>
            <Field :label="t('Slug')" :error="slugError || undefined">
              <TextInput
                v-model="metadata.slug"
                :maxlength="DesignLimits.SlugLength"
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                is-required
              />
            </Field>
            <Field :label="t('Description')">
              <TextAreaInput
                :model-value="metadata.description ?? ''"
                :maxlength="DesignLimits.DescriptionLength"
                :rows="3"
                @update:model-value="metadata.description = $event"
              />
            </Field>
            <Field v-if="!selected" :label="t('Catalogue language')">
              <CatalogueSelect
                :model-value="locale"
                :options="languageOptions"
                :label="t('Catalogue language')"
                @update:model-value="(value) => (locale = value as CatalogueLanguage)"
              />
            </Field>
            <div class="output-options">
              <CheckboxField v-model="metadata.outputs.web" :label="t('Web catalogue')" /><CheckboxField
                v-model="metadata.outputs.pdf"
                :label="t('PDF catalogue')"
              /><CheckboxField v-model="metadata.isActive" :label="t('Active')" />
            </div>
          </fieldset>
          <RevisionConflict
            v-if="conflict"
            :message="t('This catalogue was saved elsewhere. Your settings are still here.')"
            :fields="conflicts"
            :is-disabled="!sessionCanEdit || locked"
            @keep="save"
            @take="takeTheirs"
          />
          <Button
            v-else
            type="submit"
            :is-disabled="!sessionCanEdit"
            :is-loading="gallery.isPending(GalleryAction.Save)"
          >
            {{ gallery.isPending(GalleryAction.Save) ? t('Saving…') : t('Save catalogue') }}
          </Button>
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
.catalogue-gallery p {
  font-size: 14px;
  line-height: 1.6;
}
.gallery-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 12px 24px;
}
.search {
  flex: 1 1 260px;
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
.catalogue-cover {
  min-height: 230px;
  background: var(--color-muted, #e9e4d8);
  padding: 30px;
  color: var(--color-foreground, #34342c);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 24px;
}
.catalogue-cover span {
  font:
    24px Georgia,
    serif;
}
.catalogue-cover strong {
  font:
    32px/1.1 Georgia,
    serif;
  overflow-wrap: anywhere;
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
.output-options {
  justify-content: start;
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
  align-content: start;
  gap: 18px;
}
fieldset {
  border: 0;
  padding: 0;
}
@media (max-width: 600px) {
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
