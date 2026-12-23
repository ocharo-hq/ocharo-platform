<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { Button, LoadMoreButton } from '@wod-sdk-beta/fe/presentation/actions';
import { failureMessage, type AccessControls } from '@/application/common/hooks/UseAccess';
import { notifyError, requestConfirmation } from '@/application/common/hooks/UseFeedback';
import { handOverTyping, hasTypedWords } from '@/application/common/hooks/UseTypingHandover';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { useDesignDocument } from '@/application/design/DocumentStore';
import { downloadDesignBackup } from '@/application/design/ExportDocument';
import { useCatalogueTemplates } from '@/application/design/hooks/UseCatalogueTemplates';
import { useDesignExport } from '@/application/design/hooks/UseDesignExport';
import { useDesignList } from '@/application/design/hooks/UseDesignList';
import { useDesignShortcuts } from '@/application/design/hooks/UseDesignShortcuts';
import { DeskDateFormat, formatDeskDate } from '@/domain/common/DeskDates';
import { designEditorUrl } from '@/domain/common/EditorNavigation';
import {
  cloneSnapshot,
  validateSnapshot,
  type DesignElement,
  type DesignKind,
  type DesignPage,
  type DesignSnapshot,
  type DesignSummary,
} from '@/domain/common/models/EditorModels';
import {
  appendCataloguePages,
  createCatalogueCover,
  removeCataloguePage,
} from '@/domain/design/catalogue/CatalogueComposer';
import { connectedBrandId } from '@/domain/design/catalogue/CatalogueEditing';
import { renumberCataloguePages } from '@/domain/design/catalogue/CatalogueLayout';
import { copiedPageTitle } from '@/domain/design/DesignPages';
import type { DesignPreflightIssue } from '@/domain/design/DesignPreflight';
import { fitTextFrame } from '@/domain/design/FitTextFrame';
import { brandAssets, createCardTemplate } from '@/domain/design/Templates';
import ContentSkeleton from '@/presentation/common/ContentSkeleton.vue';
import DeskSelect from '@/presentation/common/DeskSelect.vue';
import CardTools from '../CardTools.vue';
import CatalogueBuilder from '../catalogue/CatalogueBuilder.vue';
import CataloguePublication from '../catalogue/CataloguePublication.vue';
import CatalogueSettingsPanel from '../catalogue/CatalogueSettingsPanel.vue';
import CatalogueTools from '../catalogue/CatalogueTools.vue';
import CommitField from '../core/CommitField.vue';
import DesignCanvas from '../core/DesignCanvas.vue';
import DesignPreflightReview from '../core/DesignPreflightReview.vue';
import DesignPrintPreview from '../core/DesignPrintPreview.vue';
import DesignRecovery from '../core/DesignRecovery.vue';
import DesignRevisionHistory from '../core/DesignRevisionHistory.vue';

defineOptions({ name: 'DesignEditorPage' });
const { t, uiLocale } = useUiLocale();
const props = defineProps<{
  access: AccessControls;
  workspace: WorkspaceControls;
  kind: DesignKind;
  initialDocumentId?: string | null;
  initialPageId?: string | null;
  navigationError?: string | null;
}>();
const route = useRoute();
const organizationId = props.workspace.organization.value!.id;
/** The designs saved before; the last changed ones are offered to continue. */
const saved = useDesignList(props.access, organizationId, props.kind, {
  list: useTemplateRef<HTMLElement>('savedRows'),
  layout: 'list',
});
const recentDesigns = shallowRef<readonly DesignSummary[]>([]);
watch(saved.designs, (designs) => {
  if (!saved.searchText.value && saved.isLoaded.value) recentDesigns.value = designs.slice(0, 3);
});
const store = useDesignDocument(props.access, organizationId, props.kind, () => void saved.loader.refresh());
const templates = useCatalogueTemplates(props.access, store.recovery);
const {
  preflight,
  exporting,
  status: exportStatus,
  exclusions,
  remedy,
  check: checkPages,
  download,
} = useDesignExport(props.access, organizationId, store);
/** Stops what this page waits for once the operator leaves it. */
const controller = new AbortController();
onScopeDispose(() => controller.abort());
const pageId = ref('');
const selectedId = ref<string | null>(null);
const locale = ref<'uz' | 'ru' | 'en'>('uz');
const preparingEdition = ref(false);
const loadingTemplate = ref(false);
const zoom = ref(100);
const printPreview = ref(false);
const pdfScope = ref<'all' | 'current' | 'selected'>('all');
const selectedPages = ref<string[]>([]);
const library = ref(true);
const routeReady = ref(false);
const navigationNotice = ref('');
/** Counts the designs opened here, so a panel never keeps a choice or a notice of the previous one. */
const opened = ref(0);
/** What holds every edit. A save does not: what is changed meanwhile stays, and waits for the next save. */
const editingHeld = computed(
  () =>
    store.loading.value ||
    (props.access.busy.value && !store.busy.value) ||
    exporting.value ||
    preparingEdition.value ||
    loadingTemplate.value ||
    preflight.busy.value,
);
const editable = computed(() => props.workspace.canEdit.value && !editingHeld.value);
const navigationLocked = computed(() => editingHeld.value || store.busy.value);
const disabled = computed(() => !props.workspace.canEdit.value || navigationLocked.value);
useDesignShortcuts(store, () => disabled.value || !store.snapshot.value);
/** Saves the design with the words a field still holds; nothing is written while nothing differs. */
function saveDesign(): void {
  handOverTyping();
  if (store.dirty.value) void store.save();
}
/** The address of a saved design in this editor. */
const editorPath = (documentId?: string | null, page?: string | null) =>
  designEditorUrl(organizationId, props.kind, documentId, page, props.kind === 'catalogue' ? 'pdf' : null);
const savedLink = computed(() => (store.record.value ? editorPath(store.record.value.id, page.value?.id) : null));
const builder = ref(false);
const stageSurface = ref<HTMLElement>();
const stageSize = ref({ width: 800, height: 700 });
const fileInput = ref<HTMLInputElement>();
const photoInput = ref<HTMLInputElement>();
const page = computed(
  () => store.snapshot.value?.pages.find((p) => p.id === pageId.value) ?? store.snapshot.value?.pages[0],
);
/** A colour still being picked shows here; the design takes it once the picker closes. */
const pickedColour = shallowRef<DesignPage | null>(null);
const shownPage = computed(() => pickedColour.value ?? page.value);
const selected = computed(() => shownPage.value?.elements.find((e) => e.id === selectedId.value));
watch([page, selectedId], () => (pickedColour.value = null), { flush: 'sync' });
const artboardWidth = computed(() => {
  if (!page.value) return 600;
  const width = Math.max(160, stageSize.value.width - 56);
  const height = Math.max(200, stageSize.value.height - 44);
  return (Math.min(width, (height * page.value.width) / page.value.height) * zoom.value) / 100;
});
watch(
  stageSurface,
  (surface, _previous, onCleanup) => {
    if (!surface || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      stageSize.value = { width: surface.clientWidth, height: surface.clientHeight };
    });
    observer.observe(surface);
    onCleanup(() => observer.disconnect());
  },
  { flush: 'post' },
);
const templateCover = computed(() =>
  props.kind === 'catalogue' ? brandAssets.catalogueCover : brandAssets.cardBackground,
);
const appName = computed(() => (props.kind === 'catalogue' ? 'Catalogue' : 'Business cards'));
watch(
  () => store.snapshot.value?.pages.map((item) => item.id),
  (ids) => {
    selectedPages.value = selectedPages.value.filter((id) => ids?.includes(id));
  },
);
watch(page, (value) => {
  if (value && pageId.value !== value.id) pageId.value = value.id;
});
/** Starts the editor at the first page of the design that was just opened. */
function showOpened(): void {
  opened.value += 1;
  selectedId.value = null;
  pageId.value = store.snapshot.value?.pages[0]?.id ?? '';
}
onMounted(async () => {
  if (props.navigationError) navigationNotice.value = props.navigationError;
  else if (props.initialDocumentId) {
    if (await store.load(props.initialDocumentId)) {
      library.value = false;
      if (props.initialPageId) {
        if (store.snapshot.value?.pages.some((item) => item.id === props.initialPageId))
          pageId.value = props.initialPageId;
        else navigationNotice.value = 'This page is no longer in the saved design. The first page is open.';
      }
    } else navigationNotice.value = 'This catalogue is unavailable.';
  }
  routeReady.value = true;
});
watch(
  [() => store.record.value?.id, () => page.value?.id, routeReady],
  () => {
    if (!routeReady.value || !store.snapshot.value) return;
    const path = editorPath(store.record.value?.id, page.value?.id);
    // The router writes `current` back before it leaves, so Back returns to the design that was open.
    window.history.replaceState({ ...window.history.state, current: path }, '', path);
  },
  { flush: 'post' },
);
/** Holds a saved design's link while work runs, and opens the design here when the router is already at its address. */
async function followSaved(event: MouseEvent, id: string): Promise<void> {
  if (navigationLocked.value) return event.preventDefault();
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  if (route.query.design !== id) return;
  event.preventDefault();
  if (await store.load(id)) {
    library.value = false;
    navigationNotice.value = '';
    showOpened();
  }
}
async function restoreRevision(value: { snapshot: DesignSnapshot; title: string; revision: number }): Promise<void> {
  if (disabled.value) return;
  if (await store.create(value.snapshot, `${value.title} · restored revision ${value.revision}`.slice(0, 160))) {
    showOpened();
    library.value = false;
    navigationNotice.value = t('Revision {revision} opened as a new unsaved copy. Save design to keep it.', {
      revision: value.revision,
    });
  }
}
async function connectCatalogueCopy(snapshot: DesignSnapshot): Promise<void> {
  if (disabled.value) return;
  if (await store.create(snapshot, `${store.title.value || 'Ocharo catalogue'} · connected`.slice(0, 160))) {
    library.value = false;
    navigationNotice.value = t('Connected as a new unsaved copy. Save design to keep it.');
  }
}
function updateSnapshot(next: DesignSnapshot): void {
  if (editable.value) store.replace(next);
}
/** Updates the open page as one step; the other pages stay the very same objects. */
function editPage(change: (current: DesignPage) => DesignPage): void {
  const design = store.snapshot.value,
    id = page.value?.id;
  if (design && id)
    updateSnapshot({ ...design, pages: design.pages.map((item) => (item.id === id ? change(item) : item)) });
}
/** The template to start from; `null` when it did not load, which was said. */
async function readTemplate(): Promise<DesignSnapshot | null> {
  if (props.kind !== 'catalogue') return createCardTemplate('labelled', locale.value);
  loadingTemplate.value = true;
  try {
    return (await templates.load([locale.value]))?.[locale.value] ?? null;
  } finally {
    loadingTemplate.value = false;
  }
}
async function create(): Promise<void> {
  if (disabled.value) return;
  const name =
    props.kind === 'catalogue' ? `Ocharo · 2026 collection · ${locale.value.toUpperCase()}` : 'Ocharo · business card';
  const template = await readTemplate();
  if (template && !controller.signal.aborted && (await store.create(template, name))) showOpened();
}
async function insertPages(pages: DesignPage[], brandName: string): Promise<void> {
  if (disabled.value) return;
  try {
    if (store.snapshot.value) store.replace(appendCataloguePages(store.snapshot.value, pages, page.value?.id));
    else if (
      await store.create(
        appendCataloguePages(createCatalogueCover(locale.value, brandName), pages),
        `${brandName} · catalogue · ${locale.value.toUpperCase()}`,
      )
    )
      showOpened();
    else return;
    pageId.value = pages[0]?.id ?? '';
    selectedId.value = null;
    builder.value = false;
  } catch (cause) {
    store.fail(cause instanceof Error ? cause.message : 'Unable to add pages.');
  }
}
async function removePage(): Promise<void> {
  if (!store.snapshot.value || !page.value || disabled.value) return;
  if (
    !(await requestConfirmation(
      t('Remove “{title}” from this edition? You can undo this change.', { title: page.value.title }),
    ))
  )
    return;
  try {
    store.replace(removeCataloguePage(store.snapshot.value, page.value.id));
    selectedId.value = null;
  } catch (cause) {
    store.fail(cause instanceof Error ? cause.message : 'Unable to remove page.');
  }
}
function renamePage(name: string): void {
  const title = name.trim();
  if (title) editPage((current) => ({ ...current, title }));
  else notifyError(t('Give this page a name.'));
}
const changeElements = (elements: DesignElement[]): void => editPage((current) => ({ ...current, elements }));
/** The open page with a change to its selected element. */
const withElement = (current: DesignPage, patch: Partial<DesignElement>): DesignPage => ({
  ...current,
  elements: current.elements.map((item) => (item.id === selectedId.value ? { ...item, ...patch } : item)),
});
function patchElement(patch: Partial<DesignElement>): void {
  const element = page.value?.elements.find((item) => item.id === selectedId.value);
  if (!element || (element.binding && typeof patch.text === 'string')) return;
  editPage((current) =>
    withElement(current, {
      ...(props.kind === 'business-card' && typeof patch.text === 'string'
        ? fitTextFrame(element, current, patch.text)
        : {}),
      ...patch,
    }),
  );
}
/** Shows a colour while it is dragged; the picker's `change` makes the whole drag one step to undo. */
function showColour(change: (current: DesignPage) => DesignPage): void {
  if (page.value && editable.value) pickedColour.value = change(page.value);
}
function keepColour(change: (current: DesignPage) => DesignPage): void {
  pickedColour.value = null;
  editPage(change);
}
const withElementColour = (event: Event, key: 'color' | 'background') => {
  const colour = text(event);
  return (current: DesignPage) => withElement(current, { [key]: colour });
};
const withBackground = (event: Event) => {
  const background = text(event);
  return (current: DesignPage) => ({ ...current, background });
};
function numeric(
  entered: string,
  key: 'x' | 'y' | 'width' | 'height' | 'fontSize' | 'cropX' | 'cropY' | 'zoom' | 'rotation',
): void {
  const value = Number(entered);
  if (Number.isFinite(value)) patchElement({ [key]: value });
}
function text(event: Event): string {
  return (event.target as HTMLInputElement).value;
}
function reorderPage(direction: -1 | 1): void {
  if (!store.snapshot.value || !page.value) return;
  const next = cloneSnapshot(store.snapshot.value),
    index = next.pages.findIndex((p) => p.id === page.value!.id),
    target = index + direction;
  if (target < 0 || target >= next.pages.length) return;
  [next.pages[index], next.pages[target]] = [next.pages[target]!, next.pages[index]!];
  store.replace(renumberCataloguePages(next));
}
function duplicatePage(): void {
  if (!store.snapshot.value || !page.value) return;
  const next = cloneSnapshot(store.snapshot.value),
    copy = JSON.parse(JSON.stringify(page.value)) as typeof page.value;
  copy.id = crypto.randomUUID();
  copy.title = copiedPageTitle(copy.title);
  next.pages.splice(next.pages.findIndex((p) => p.id === page.value!.id) + 1, 0, copy);
  store.replace(renumberCataloguePages(next));
  pageId.value = copy.id;
}
function addText(): void {
  if (!page.value) return;
  const id = crypto.randomUUID();
  changeElements([
    ...page.value.elements,
    {
      id,
      type: 'text',
      label: 'New text',
      x: 10,
      y: 10,
      width: Math.min(page.value.width - 20, 80),
      height: 12,
      text: 'Your text',
      fontSize: 4,
      color: '#282820',
      fontFamily: 'sans',
    },
  ]);
  selectedId.value = id;
}
function removeElement(): void {
  if (page.value) {
    changeElements(page.value.elements.filter((e) => e.id !== selectedId.value));
    selectedId.value = null;
  }
}
function moveLayer(direction: -1 | 1): void {
  if (!page.value) return;
  const elements = [...page.value.elements],
    index = elements.findIndex((e) => e.id === selectedId.value),
    target = index + direction;
  if (target < 0 || target >= elements.length) return;
  [elements[index], elements[target]] = [elements[target]!, elements[index]!];
  changeElements(elements);
}
async function upload(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement,
    file = input.files?.[0];
  input.value = '';
  if (!file || disabled.value || !page.value) return;
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    store.fail('Choose a PNG or JPEG image up to 5 MB.');
    return;
  }
  const targetPageId = page.value.id;
  const targetImageId = selected.value?.type === 'image' ? selected.value.id : null;
  const result = await props.workspace.uploadMedia(
    file,
    'Uploaded in the design editor by the signed-in operator.',
    controller.signal,
  );
  if (controller.signal.aborted) return;
  if (!result.ok) {
    store.fail(failureMessage(result.failure));
    return;
  }
  const src = `/api/organizations/${organizationId}/media/${result.value.id}/content`;
  if (!store.snapshot.value) return;
  const next = cloneSnapshot(store.snapshot.value),
    target = next.pages.find((p) => p.id === targetPageId);
  if (!target) {
    store.fail('The photo was uploaded. Choose it from the media library to add it to a page.');
    return;
  }
  const image = target.elements.find((e) => e.id === targetImageId);
  if (image) {
    image.src = src;
    image.label = file.name;
  } else {
    const id = crypto.randomUUID();
    target.elements.push({
      id,
      type: 'image',
      label: file.name,
      src,
      x: 10,
      y: 10,
      width: Math.min(60, target.width - 20),
      height: Math.min(80, target.height - 20),
      fit: 'cover',
      cropX: 50,
      cropY: 50,
      zoom: 1,
    });
    if (pageId.value === targetPageId) selectedId.value = id;
  }
  store.replace(next);
}
/** Only stops a wrong file: a backup may be larger than a save allows, and the server holds saves to its own limit. */
const BackupFileLimitBytes = 32 * 1_048_576;
async function importFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement,
    file = input.files?.[0];
  input.value = '';
  if (!file || disabled.value) return;
  try {
    if (file.size > BackupFileLimitBytes) throw new Error('The design file exceeds 32 MB.');
    const data = JSON.parse(await file.text()) as { title?: string; snapshot?: unknown };
    const snapshot = validateSnapshot(data.snapshot ?? data);
    if (snapshot.kind !== props.kind) throw new Error('Open this file in the other editor.');
    if (await store.create(snapshot, data.title?.slice(0, 160) || 'Imported design')) showOpened();
  } catch (error) {
    store.fail(error instanceof Error ? error.message : 'Unable to import this design.');
  }
}
function exportEditable(): void {
  if (store.snapshot.value) downloadDesignBackup(store.title.value, store.snapshot.value);
}
function inspectIssue(issue: DesignPreflightIssue): void {
  pageId.value = issue.pageId;
  selectedId.value = issue.elementId;
  printPreview.value = false;
}
const togglePage = (): void => editPage((current) => ({ ...current, isActive: current.isActive === false }));
function exportFile(format: 'pdf' | 'png'): void {
  if (!page.value || preparingEdition.value) return;
  const isCurrent = format === 'png' || pdfScope.value === 'current';
  void download(
    format,
    isCurrent ? [page.value.id] : pdfScope.value === 'selected' ? [...selectedPages.value] : undefined,
  );
}
</script>

<template>
  <section>
    <header class="design-heading">
      <div>
        <h1 class="sr-only">{{ t(appName) }}</h1>
        <p class="design-subtitle">
          {{
            kind === 'catalogue'
              ? t('Shape the collection. Keep every detail yours.')
              : t('A small introduction, beautifully yours.')
          }}
        </p>
      </div>
      <button type="button" class="quiet-button" @click="library = !library">
        {{ library ? t('Hide') : t('Saved') }} {{ t('designs') }}
        <span v-if="saved.total.value !== null">{{ saved.total.value }}</span>
      </button>
    </header>
    <div v-if="kind === 'catalogue'" class="flex flex-wrap gap-3">
      <Button variant="outline" :is-disabled="disabled" @click="builder = !builder">{{
        builder ? t('Hide product builder') : t('Build from products')
      }}</Button
      ><span class="template-note">{{ t('Product pages · continuation pages · photo collages') }}</span>
    </div>
    <CatalogueBuilder
      v-if="kind === 'catalogue' && builder"
      :access="access"
      :workspace="workspace"
      :locale="store.snapshot.value?.locale ?? locale"
      :disabled="disabled"
      :has-document="!!store.snapshot.value"
      :initial-brand-id="
        page?.catalogueSource?.brandId ?? (store.snapshot.value && connectedBrandId(store.snapshot.value)) ?? ''
      "
      @pages="insertPages"
      @close="builder = false"
    />
    <p v-if="navigationNotice" class="editor-alert" role="status">{{ t(navigationNotice) }}</p>
    <DesignRecovery :recovery="store.recovery" :disabled="disabled" />
    <section v-if="library" class="design-paper saved-library catalogue-library" :aria-label="t('Saved designs')">
      <div class="library-heading">
        <div>
          <h2>{{ t('Saved') }} {{ kind === 'catalogue' ? t('catalogues') : t('business cards') }}</h2>
          <p>{{ t('Continue a saved design, or create a new one below.') }}</p>
        </div>
        <label class="field-label"
          >{{ t('Find a saved design')
          }}<input v-model="saved.search.value" type="search" :placeholder="t('Search by name')" maxlength="160"
        /></label>
      </div>
      <Button
        variant="outline"
        :is-disabled="navigationLocked || saved.loading.value"
        :is-loading="saved.loading.value"
        @click="saved.refresh()"
        >{{ t('Refresh') }}</Button
      >
      <ContentSkeleton
        v-if="saved.loading.value && !saved.isLoaded.value"
        variant="rows"
        :cards="3"
        :label="t('Loading saved designs…')"
      />
      <p v-else-if="!saved.isLoaded.value" class="query-label" role="status">
        {{ t('Content unavailable. Try refreshing.') }}
      </p>
      <p v-else-if="!saved.designs.value.length" class="query-label">
        {{ saved.searchText.value ? t('No saved designs match this name.') : t('No saved designs yet.') }}
      </p>
      <div v-else ref="savedRows" class="saved-designs">
        <RouterLink
          v-for="(doc, index) in saved.designs.value"
          :key="doc.id"
          v-bind="saved.loader.itemAttrs(index)"
          class="saved-design"
          :to="editorPath(doc.id)"
          :aria-disabled="navigationLocked || undefined"
          @click.capture="followSaved($event, doc.id)"
          ><b>{{ doc.title }}</b
          ><small
            >{{ t('Revision') }} {{ doc.revision }} ·
            {{ formatDeskDate(doc.updatedAtUtc, uiLocale, DeskDateFormat.Date) }}</small
          ><span>{{ t('Open in editor →') }}</span></RouterLink
        >
      </div>
      <LoadMoreButton v-if="saved.designs.value.length" class="w-full" :loader="saved.loader" />
    </section>
    <div v-if="!store.snapshot.value" class="design-paper template-launch">
      <div class="template-preview">
        <div
          class="template-preview-inner"
          :class="{ 'is-card': kind === 'business-card' }"
          :style="{ backgroundImage: `linear-gradient(0deg,#20190f30,#20190f10),url(${templateCover})` }"
        >
          <img class="template-wordmark" :src="brandAssets.whiteLogo" alt="Ocharo" /><span>{{
            kind === 'catalogue' ? t('2026 COLLECTION') : t('THE ART OF INTRODUCTION')
          }}</span>
        </div>
        <span class="template-caption">{{
          kind === 'catalogue'
            ? t('Printed collection · 16 editable pages')
            : t('Signature card · front & back · 85 × 55 mm')
        }}</span>
      </div>
      <div class="template-launch-copy">
        <p class="eyebrow">{{ t('Your existing design, ready to edit') }}</p>
        <h2>{{ kind === 'catalogue' ? t('The collection continues.') : t('Make your mark.') }}</h2>
        <p>
          {{
            kind === 'catalogue'
              ? t(
                  'Start with your printed catalogue. Change prices, rearrange garments, crop photos, and make each page your own.',
                )
              : t(
                  'Edit your name, contact details, colors, and artwork. Keep multiple versions and export whenever you need them.',
                )
          }}
        </p>
        <label class="field-label"
          >{{ t('Template language')
          }}<DeskSelect
            v-model="locale"
            :label="t('Template language')"
            :options="[
              { value: 'uz' as const, label: 'O‘zbekcha' },
              { value: 'ru' as const, label: 'Русский' },
              { value: 'en' as const, label: 'English' },
            ]"
        /></label>
        <div class="flex flex-wrap gap-3">
          <Button :is-disabled="disabled" @click="create">{{ t('Edit current template') }}</Button
          ><Button variant="outline" :is-disabled="disabled" @click="fileInput?.click()">{{
            t('Import design')
          }}</Button>
        </div>
        <p class="template-note">{{ t('The original stays safe. Your edits become a new saved design.') }}</p>
        <p v-if="!workspace.canEdit.value" class="template-note">
          {{ t('Your current role can view saved designs.') }}
        </p>
        <div v-if="recentDesigns.length" class="recent-designs">
          <h3>{{ t('Continue working') }}</h3>
          <RouterLink
            v-for="doc in recentDesigns"
            :key="doc.id"
            class="saved-design"
            :to="editorPath(doc.id)"
            :aria-disabled="navigationLocked || undefined"
            @click.capture="followSaved($event, doc.id)"
            ><b>{{ doc.title }}</b
            ><small>{{ t('Revision') }} {{ doc.revision }} →</small></RouterLink
          >
        </div>
      </div>
    </div>
    <template v-else>
      <div class="design-paper design-toolbar">
        <div class="design-name">
          <input
            :value="store.title.value"
            :aria-label="t('Design name')"
            maxlength="160"
            :disabled="!editable"
            @input="store.rename(text($event))"
          /><span :class="{ unsaved: store.dirty.value }" role="status">{{
            store.dirty.value ? t('Unsaved changes') : t(store.status.value) || t('Saved')
          }}</span>
        </div>
        <div class="toolbar-actions">
          <button type="button" class="quiet-button" :disabled="disabled || !store.canUndo.value" @click="store.undo">
            {{ t('Undo') }}</button
          ><button type="button" class="quiet-button" :disabled="disabled || !store.canRedo.value" @click="store.redo">
            {{ t('Redo') }}</button
          ><Button variant="outline" :is-disabled="disabled" @click="store.save(true)">{{ t('Save copy') }}</Button
          ><Button :is-disabled="disabled || !(store.dirty.value || hasTypedWords)" @click="saveDesign">{{
            store.busy.value ? t('Saving…') : t('Save design')
          }}</Button>
        </div>
      </div>
      <CatalogueSettingsPanel
        v-if="kind === 'catalogue'"
        :key="opened"
        :access="access"
        :workspace="workspace"
        :snapshot="store.snapshot.value"
        :page-id="pageId"
        :selected-id="selectedId"
        :disabled="!editable"
        :saving="store.busy.value"
        :load-templates="templates.load"
        @change="updateSnapshot"
        @connect="connectCatalogueCopy"
      />
      <div class="design-paper editor-layout">
        <aside class="page-rail">
          <div class="rail-heading">
            <h2>{{ kind === 'catalogue' ? t('Pages') : t('Sides') }}</h2>
            <span>{{ store.snapshot.value.pages.length }}</span>
          </div>
          <div v-for="(item, index) in store.snapshot.value.pages" :key="item.id" class="page-entry">
            <button
              type="button"
              class="page-tile"
              :class="{ active: item.id === page?.id }"
              :aria-current="item.id === page?.id ? 'page' : undefined"
              @click="
                pageId = item.id;
                selectedId = null;
              "
            >
              <span class="page-number">{{ String(index + 1).padStart(2, '0') }}</span>
              <div class="page-miniature" :lang="store.snapshot.value.locale">
                <DesignCanvas :page="item" :editable="false" />
              </div>
              <span>{{ item.title }}{{ item.isActive === false ? ` · ${t('Inactive')}` : '' }}</span></button
            ><label class="page-export-choice"
              ><input
                v-model="selectedPages"
                type="checkbox"
                :value="item.id"
                :aria-label="t('Select page {page} for PDF', { page: index + 1 })"
              />
              {{ t('Export page') }} {{ index + 1 }}</label
            >
          </div>
          <div class="page-rail-actions">
            <button type="button" class="quiet-button" :disabled="disabled" @click="reorderPage(-1)">
              {{ t('Move up') }}</button
            ><button type="button" class="quiet-button" :disabled="disabled" @click="reorderPage(1)">
              {{ t('Move down') }}</button
            ><button
              type="button"
              class="quiet-button"
              :disabled="disabled || store.snapshot.value.pages.length >= 100"
              @click="duplicatePage"
            >
              {{ t('Duplicate page') }}</button
            ><button
              type="button"
              v-if="kind === 'catalogue'"
              class="quiet-button"
              :disabled="disabled || store.snapshot.value.pages.length < 2"
              @click="removePage"
            >
              {{ t('Remove page') }}
            </button>
          </div>
        </aside>
        <section class="design-stage" :aria-label="t('Design canvas and export')">
          <div class="stage-toolbar">
            <span>{{ page?.title }}</span
            ><label v-if="kind === 'catalogue' && page"
              ><input type="checkbox" :checked="page.isActive !== false" :disabled="disabled" @change="togglePage" />{{
                t('Active page')
              }}</label
            ><button
              type="button"
              class="preview-toggle"
              :aria-pressed="printPreview"
              @click="printPreview = !printPreview"
            >
              {{ printPreview ? t('Edit page') : t('PDF preview') }}</button
            ><label
              >{{ t('Zoom') }}
              <DeskSelect
                v-model="zoom"
                :label="t('Canvas zoom')"
                :options="[
                  { value: 65, label: '65%' },
                  { value: 85, label: '85%' },
                  { value: 100, label: t('Fit') },
                  { value: 125, label: '125%' },
                  { value: 150, label: '150%' },
                ]"
            /></label>
          </div>
          <div ref="stageSurface" class="design-artboard-scroll">
            <div class="design-artboard" :lang="store.snapshot.value.locale" :style="{ width: `${artboardWidth}px` }">
              <DesignPrintPreview v-if="page && printPreview" :page="page" /><DesignCanvas
                v-else-if="shownPage"
                :page="shownPage"
                :selected-id="selectedId"
                :editable="editable"
                @select="selectedId = $event"
                @change="changeElements"
              />
            </div>
          </div>
          <p class="canvas-hint">
            {{
              printPreview
                ? t('Exact PDF renderer · fixed page proportions · zoom never reflows content')
                : t(
                    'Select any element · Drag it or press the arrows to move · Drag the corner or press Alt and the arrows to resize',
                  )
            }}
          </p>
          <div class="export-tray">
            <div>
              <b>{{ t('Ready to share?') }}</b
              ><span
                >{{ Number(page?.width.toFixed(3)) }} × {{ Number(page?.height.toFixed(3)) }} mm ·
                {{
                  pdfScope === 'all'
                    ? kind === 'catalogue'
                      ? t('Whole catalogue PDF')
                      : t('Two-sided card PDF')
                    : pdfScope === 'current'
                      ? t('Current page PDF')
                      : t('{count} selected pages', { count: selectedPages.length })
                }}</span
              >
            </div>
            <label class="pdf-scope"
              >{{ t('PDF pages')
              }}<DeskSelect
                v-model="pdfScope"
                :label="t('PDF export scope')"
                :disabled="exporting"
                :options="[
                  { value: 'all' as const, label: t('Whole edition') },
                  { value: 'current' as const, label: t('Current page') },
                  { value: 'selected' as const, label: t('Selected pages (') + selectedPages.length + ')' },
                ]" /></label
            ><button
              type="button"
              class="quiet-button"
              :disabled="exporting || preparingEdition || preflight.busy.value"
              @click="checkPages"
            >
              {{ t('Check pages') }}</button
            ><button
              type="button"
              class="quiet-button"
              :disabled="exporting || preparingEdition || preflight.busy.value"
              @click="exportEditable"
            >
              {{ t('Editable file') }}</button
            ><button
              type="button"
              class="quiet-button"
              :disabled="exporting || preparingEdition || preflight.busy.value"
              @click="exportFile('png')"
            >
              {{ t('Page PNG') }}</button
            ><Button
              variant="outline"
              :is-disabled="
                exporting ||
                preparingEdition ||
                preflight.busy.value ||
                (pdfScope === 'selected' && !selectedPages.length)
              "
              @click="exportFile('pdf')"
              >{{ exporting ? t('Exporting…') : t('Export PDF') }}</Button
            >
          </div>
          <p v-if="exclusions" class="edition-notice">
            {{ t('Pages excluded from export:') }} {{ exclusions }}. {{ remedy }}
          </p>
          <p v-if="exportStatus" class="export-status" role="status">{{ t(exportStatus) }}</p>
        </section>
        <aside class="design-inspector">
          <fieldset :disabled="!editable">
            <label class="field-label"
              >{{ t('Select element')
              }}<DeskSelect
                :label="t('Select page element')"
                :model-value="selectedId ?? ''"
                @update:model-value="selectedId = $event || null"
                :disabled="!editable"
                :options="[
                  { value: '' as const, label: t('Page settings') },
                  ...(page?.elements ?? []).map((element) => ({
                    value: element.id,
                    label: element.label + ' · ' + element.type,
                  })),
                ]"
            /></label>
            <div class="inspector-heading">
              <p class="eyebrow">{{ selected ? t('Selected element') : t('Page settings') }}</p>
              <h2>{{ selected?.label || page?.title }}</h2>
            </div>
            <template v-if="selected"
              ><label v-if="selected.type === 'text'" class="field-label"
                >{{ t('Text')
                }}<CommitField
                  as="textarea"
                  :value="selected.text ?? ''"
                  :readonly="!!selected.binding"
                  rows="4"
                  @commit="patchElement({ text: $event })"
                />
              </label>
              <p v-if="selected.binding" class="inspector-help">
                {{
                  t(
                    selected.binding.kind === 'product'
                      ? 'Edit this value in Products, then refresh saved product values.'
                      : 'Edit this value in Shared text and prices.',
                  )
                }}
              </p>
              <div class="geometry-grid">
                <label v-for="key in ['x', 'y', 'width', 'height'] as const" :key="key" class="field-label"
                  >{{ t(key) }} (mm)<CommitField
                    type="number"
                    step="0.5"
                    :min="key === 'width' || key === 'height' ? 0.5 : -1000"
                    max="1000"
                    :value="Number(selected[key].toFixed(2))"
                    @commit="numeric($event, key)"
                /></label>
              </div>
              <template v-if="selected.type === 'text'"
                ><div class="geometry-grid">
                  <label class="field-label"
                    >{{ t('Size (mm)')
                    }}<CommitField
                      type="number"
                      min="0.5"
                      max="200"
                      step="0.25"
                      :value="selected.fontSize ?? 3"
                      @commit="numeric($event, 'fontSize')" /></label
                  ><label class="field-label"
                    >{{ t('Text color')
                    }}<input
                      type="color"
                      :value="selected.color ?? '#282820'"
                      @input="showColour(withElementColour($event, 'color'))"
                      @change="keepColour(withElementColour($event, 'color'))"
                  /></label>
                </div>
                <label class="field-label"
                  >{{ t('Typeface')
                  }}<DeskSelect
                    :model-value="selected.fontFamily ?? 'sans'"
                    @update:model-value="patchElement({ fontFamily: $event as 'serif' | 'sans' })"
                    :label="t('Typeface')"
                    :disabled="!editable"
                    :options="[
                      { value: 'serif' as const, label: t('Georgia · editorial') },
                      { value: 'sans' as const, label: t('Arial · simple') },
                    ]" /></label
                ><label class="field-label"
                  >{{ t('Alignment')
                  }}<DeskSelect
                    :model-value="selected.align ?? 'left'"
                    @update:model-value="patchElement({ align: $event as 'left' | 'center' | 'right' })"
                    :label="t('Alignment')"
                    :disabled="!editable"
                    :options="[
                      { value: 'left' as const, label: t('left') },
                      { value: 'center' as const, label: t('center') },
                      { value: 'right' as const, label: t('right') },
                    ]" /></label></template
              ><template v-if="selected.type === 'image'"
                ><button
                  type="button"
                  v-if="!selected.productId"
                  class="inspector-action"
                  :disabled="disabled"
                  @click="photoInput?.click()"
                >
                  {{ t('Replace photo') }}
                </button>
                <p v-else class="inspector-help">{{ t('Choose another product image in Page photographs.') }}</p>
                <label class="field-label"
                  >{{ t('Fit')
                  }}<DeskSelect
                    :model-value="selected.fit ?? 'cover'"
                    @update:model-value="patchElement({ fit: $event as 'cover' | 'contain' })"
                    :label="t('Fit')"
                    :disabled="!editable"
                    :options="[
                      { value: 'cover' as const, label: t('Fill frame') },
                      { value: 'contain' as const, label: t('Show whole image') },
                    ]" /></label
                ><label class="field-label"
                  >{{ t('Crop horizontally')
                  }}<input
                    type="range"
                    min="0"
                    max="100"
                    :value="selected.cropX ?? 50"
                    @change="numeric(text($event), 'cropX')" /></label
                ><label class="field-label"
                  >{{ t('Crop vertically')
                  }}<input
                    type="range"
                    min="0"
                    max="100"
                    :value="selected.cropY ?? 50"
                    @change="numeric(text($event), 'cropY')" /></label
                ><label class="field-label"
                  >{{ t('Photo zoom')
                  }}<input
                    type="range"
                    min="1"
                    max="5"
                    step="0.05"
                    :value="selected.zoom ?? 1"
                    @change="numeric(text($event), 'zoom')" /></label></template
              ><label v-if="selected.type === 'shape'" class="field-label"
                >{{ t('Fill')
                }}<input
                  type="color"
                  :value="selected.background ?? selected.color ?? '#ffffff'"
                  @input="showColour(withElementColour($event, 'background'))"
                  @change="keepColour(withElementColour($event, 'background'))"
              /></label>
              <div class="inspector-actions">
                <button type="button" @click="moveLayer(-1)">{{ t('Send backward') }}</button
                ><button type="button" @click="moveLayer(1)">{{ t('Bring forward') }}</button
                ><button type="button" @click="removeElement">{{ t('Remove element') }}</button>
              </div></template
            ><template v-else
              ><p class="inspector-help">{{ t('Click a photo, price, or text on the page to edit it.') }}</p>
              <label v-if="page" class="field-label"
                >{{ t('Page name') }}<CommitField :value="page.title" maxlength="160" @commit="renamePage" /></label
              ><label v-if="page" class="field-label"
                >{{ t('Page background')
                }}<input
                  type="color"
                  :value="shownPage?.background"
                  @input="showColour(withBackground($event))"
                  @change="keepColour(withBackground($event))" /></label
            ></template>
            <div class="inspector-add">
              <button type="button" class="inspector-action" @click="addText">{{ t('+ Add text') }}</button
              ><button
                type="button"
                class="inspector-action"
                :disabled="disabled"
                @click="
                  selectedId = null;
                  photoInput?.click();
                "
              >
                {{ t('+ Add photo') }}
              </button>
            </div>
            <CatalogueTools
              v-if="kind === 'catalogue'"
              :snapshot="store.snapshot.value"
              :page-id="pageId"
              :selected-id="selectedId"
              @update:snapshot="updateSnapshot"
              @update:page-id="pageId = $event"
              @update:selected-id="selectedId = $event"
            /><CardTools
              v-else
              :snapshot="store.snapshot.value"
              :page-id="pageId"
              :selected-id="selectedId"
              @update:snapshot="updateSnapshot"
              @update:page-id="pageId = $event"
              @update:selected-id="selectedId = $event"
            />
          </fieldset>
          <div class="inspector-footer">
            <button type="button" class="quiet-button" :disabled="disabled" @click="create">
              {{ t('New from template') }}</button
            ><button type="button" class="quiet-button" :disabled="disabled" @click="fileInput?.click()">
              {{ t('Import design') }}
            </button>
          </div>
        </aside>
      </div>
    </template>
    <div v-if="savedLink" class="saved-link-note">
      <a :href="savedLink" target="_blank" rel="noopener">{{ t('Open saved page in a new tab ↗') }}</a
      ><span>{{ t('Bookmarks open the latest saved revision. Unsaved edits stay in this editor.') }}</span>
    </div>
    <DesignRevisionHistory
      :access="access"
      :organization-id="organizationId"
      :document="store.record.value"
      :can-edit="workspace.canEdit.value"
      :disabled="navigationLocked"
      @restore="restoreRevision"
    />
    <CataloguePublication
      v-if="kind === 'catalogue' && store.snapshot.value"
      :access="access"
      :workspace="workspace"
      :document="store.record.value"
      :dirty="store.dirty.value"
      :disabled="
        !workspace.canEdit.value ||
        store.busy.value ||
        access.busy.value ||
        exporting ||
        loadingTemplate ||
        preflight.busy.value ||
        store.loading.value
      "
      @inspect="inspectIssue"
      @busy="preparingEdition = $event"
    />
    <DesignPreflightReview
      v-if="preflight.review.value"
      :review="preflight.review.value"
      @resolve="preflight.resolve"
      @inspect="inspectIssue"
    />
    <input
      ref="fileInput"
      type="file"
      accept=".json,application/json"
      class="sr-only"
      :aria-label="t('Import editable design')"
      @change="importFile"
    /><input
      ref="photoInput"
      type="file"
      accept="image/png,image/jpeg"
      class="sr-only"
      :aria-label="t('Upload design photo')"
      @change="upload"
    />
  </section>
</template>

<style scoped>
.catalogue-library {
  align-items: stretch;
}
.library-heading {
  flex-basis: 100%;
  display: flex;
  justify-content: space-between;
  gap: 16px;
  align-items: end;
}
.library-heading .field-label {
  width: min(100%, 300px);
  margin: 0;
}
.saved-design {
  text-decoration: none;
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
}
.saved-design:focus-visible {
  outline: 2px solid #51674a;
  outline-offset: 3px;
}
.saved-design span {
  font-size: 11px;
  color: #51674a;
}
.saved-link-note {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  font-size: 12px;
  color: var(--color-muted-foreground);
  margin-top: 18px;
}
.saved-link-note a {
  text-decoration: underline;
  color: inherit;
}
@media (max-width: 600px) {
  .library-heading {
    flex-direction: column;
    align-items: stretch;
  }
  .library-heading .field-label {
    width: 100%;
  }
  .catalogue-library .saved-design {
    width: 100%;
  }
}

.page-entry {
  margin-bottom: 14px;
}
.page-entry .page-tile {
  margin-bottom: 3px;
}
.page-export-choice {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 10px;
  padding: 0 8px;
  color: #6c6255;
}
.page-export-choice input {
  accent-color: #51674a;
}
.edition-notice {
  font-size: 12px;
  line-height: 1.6;
  color: #72501e;
}
.preview-toggle {
  border: 1px solid #bfb6a4;
  border-radius: 5px;
  padding: 4px 7px;
  cursor: pointer;
  font: inherit;
  color: #514a37;
}
.stage-toolbar {
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.stage-toolbar > span {
  overflow-wrap: anywhere;
}
.pdf-scope {
  display: grid;
  gap: 4px;
  font-size: 10px;
  color: #6c6255;
}
@media (max-width: 800px) {
  .page-export-choice {
    font-size: 8px;
    padding: 0 2px;
  }
  .stage-toolbar {
    justify-content: flex-start;
  }
}
</style>
