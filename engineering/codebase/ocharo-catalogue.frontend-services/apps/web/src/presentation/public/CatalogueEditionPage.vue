<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter, type LocationQueryRaw } from 'vue-router';
import { ArrowDownToLine, Bookmark, Check, Share2 } from 'lucide-vue-next';
import { Icon } from '@wod-sdk-beta/fe/foundation/icons';
import { localStorageStorageBroker } from '@wod-sdk-beta/fe/foundation/storage';
import { Button, RefreshButton } from '@wod-sdk-beta/fe/presentation/actions';
import { LabelText } from '@wod-sdk-beta/fe/presentation/display';
import { SkeletonStateGroup, SkeletonStateSlot } from '@wod-sdk-beta/fe/presentation/feedback';
import { ToggleGroup, ToggleInput } from '@wod-sdk-beta/fe/presentation/forms';
import { useRefresh } from '@wod-sdk-beta/fe/query';
import { toPublishedWebEdition } from '../../application/public/PublishedWebEdition';
import { usePublishedCatalogue } from '../../application/public/UsePublishedCatalogue';
import { useUiLocale } from '../../application/shared/UseUiLocale';
import { notifyError, useErrorToast } from '../../application/common/UseFeedback';
import { catalogueLanguages } from '../../domain/catalogue/CatalogueLanguages';
import { DocumentTitleSuffix } from '../../domain/shared/DocumentTitle';
import CatalogueSelect from '../common/CatalogueSelect.vue';
import ContentSkeleton from '../common/ContentSkeleton.vue';
import ResultEmpty from '../common/ResultEmpty.vue';
import WebEditionView from '../common/WebEditionView.vue';

defineOptions({ name: 'CatalogueEditionPage' });
const route = useRoute(),
  router = useRouter(),
  reader = usePublishedCatalogue();
const { t } = useUiLocale();
const edition = reader.edition,
  loading = reader.loading;
/** The address this page was opened for; the frame mounts another page for another one. */
const { path } = route;
const chosenView = ref<'web' | 'pdf'>('web');
const notice = ref('');
/** Where this browser keeps a guest's saved pieces: at most 500 piece IDs, as JSON through the SDK storage seam. */
const SavedPiecesKey = 'ocharo.catalogue.saved-pieces';
const MaxSavedPieces = 500;
const stored = localStorageStorageBroker.read<unknown>(SavedPiecesKey);
const saved = ref<string[]>(
  Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string').slice(0, MaxSavedPieces) : [],
);
/** The language the address asks for; without one the catalogue answers in its own. */
const contentLocale = computed(() => (typeof route.query.locale === 'string' ? route.query.locale : undefined));
const releaseId = computed(() => (typeof route.query.release === 'string' ? route.query.release : undefined));
const webEdition = computed(() => edition.value && toPublishedWebEdition(edition.value));
/** The view that shows: the chosen one when the edition has it, else the one it has. */
const view = computed(() => {
  if (!edition.value?.web) return 'pdf';
  return edition.value.pdf ? chosenView.value : 'web';
});
const direction = computed(
  () => catalogueLanguages.find((language) => language.code === edition.value?.locale)?.dir ?? 'ltr',
);
const languageOptions = computed(() =>
  catalogueLanguages
    .filter((language) => edition.value?.availableLocales.includes(language.code))
    .map((language) => ({ value: language.code, label: language.label })),
);
const translatedError = computed(() => (reader.error.value ? t(reader.error.value) : null));
useErrorToast(translatedError);
async function reload() {
  notice.value = '';
  const shown = edition.value?.id;
  await reader.load(String(route.params.slug ?? ''), contentLocale.value, releaseId.value);
  if (!edition.value || edition.value.id === shown) return;
  await nextTick();
  scrollToSection();
}
/** Brings the section the address names into view; the router looks for it before the edition is there. */
function scrollToSection() {
  if (route.hash) document.getElementById(route.hash.slice(1))?.scrollIntoView({ block: 'start' });
}
const { refresh, refreshing } = useRefresh(reload);
const resultBusy = computed(() => loading.value || refreshing.value);
// Each source is compared on its own, so a section link's hash never reads the edition again.
watch(
  [contentLocale, releaseId],
  () => {
    if (route.path === path) void reload();
  },
  { immediate: true },
);
// The router names the tab after the place on every navigation; the open edition's own name follows it.
watch([() => edition.value?.title, () => route.fullPath], ([title]) => {
  if (title && route.path === path) document.title = `${title} · ${DocumentTitleSuffix}`;
});
function changeLanguage(locale: string) {
  if (!languageOptions.value.some((option) => option.value === locale)) return;
  const query: LocationQueryRaw = { ...route.query, locale };
  delete query.release;
  void router.push({ path: route.path, query });
}
/** Shows the online reading or the PDF pages; the pressed segment stays selected. */
function chooseView(value: string | readonly string[] | null) {
  if (value === 'web' || value === 'pdf') chosenView.value = value;
}
/** Opens a section's own address and shows it, again when the address already names it. */
async function openSection(event: MouseEvent, navigate: (event: MouseEvent) => Promise<unknown>) {
  await navigate(event);
  // A click that opens another tab leaves this one where it is.
  if (event.defaultPrevented) scrollToSection();
}
function toggleSaved(id: string) {
  saved.value = saved.value.includes(id)
    ? saved.value.filter((value) => value !== id)
    : [...saved.value, id].slice(-MaxSavedPieces);
  if (!localStorageStorageBroker.write(SavedPiecesKey, saved.value))
    notifyError(t('Your saved pieces are available in this tab only.'));
}
async function share(section?: string) {
  if (!edition.value) return;
  const url = new URL(window.location.href);
  url.searchParams.set('locale', edition.value.locale);
  url.searchParams.set('release', edition.value.id);
  url.hash = section ?? '';
  try {
    await navigator.clipboard.writeText(url.toString());
    notice.value = t('Link copied');
  } catch {
    notifyError(t('Could not copy this link.'));
  }
}
</script>

<template>
  <section>
    <div class="no-print flex items-center justify-between gap-4 mb-5">
      <p class="text-xs uppercase tracking-[.2em] text-muted-foreground">Ocharo</p>
      <RefreshButton size="md" class="min-h-11" :is-refreshing="resultBusy" @click="refresh" />
    </div>
    <div class="catalogue-result-region">
      <ContentSkeleton v-if="resultBusy && !edition" :label="t('Loading catalogue')" :cards="3" variant="product" />
      <div v-else-if="!edition" class="catalogue-unavailable">
        <ResultEmpty
          :label="
            reader.notFound.value ? t('This catalogue is not published in this language.') : t('Content unavailable')
          "
        />
      </div>
      <SkeletonStateGroup v-else :is-loading="resultBusy" :label="t('Loading catalogue')">
        <section class="published-catalogue" :lang="edition.locale" :dir="direction">
          <div class="reader-tools no-print">
            <div class="reader-language">
              <LabelText for="catalogue-language" class="mb-1.5 block">{{ t('Catalogue language') }}</LabelText
              ><CatalogueSelect
                id="catalogue-language"
                :model-value="edition.locale"
                :options="languageOptions"
                :label="t('Catalogue language')"
                @update:model-value="changeLanguage"
              />
            </div>
            <div class="reader-actions">
              <ToggleGroup
                v-if="edition.web && edition.pdf"
                variant="segmented"
                :model-value="view"
                :aria-label="t('Catalogue view')"
                @update:model-value="chooseView"
              >
                <ToggleInput value="web" class="min-h-11">{{ t('Read online') }}</ToggleInput>
                <ToggleInput value="pdf" class="min-h-11">{{ t('PDF pages') }}</ToggleInput>
              </ToggleGroup>
              <Button v-if="edition.pdf" as-child class="min-h-11">
                <a :href="edition.pdf.pdfUrl" :download="`ocharo-${edition.slug}-${edition.locale}.pdf`"
                  ><Icon :icon="ArrowDownToLine" :size="17" />{{ t('Download catalogue PDF') }}</a
                >
              </Button>
              <Button variant="outline" tone="neutral" class="min-h-11" @click="share()">
                <template #leading><Icon :icon="Share2" :size="17" /></template>
                {{ t('Share catalogue') }}
              </Button>
            </div>
            <p role="status" class="reader-notice">{{ notice }}</p>
          </div>
          <WebEditionView v-if="view === 'web' && webEdition" class="web-reader" :edition="webEdition">
            <template #intro>
              <nav v-if="webEdition.pages.length > 1" :aria-label="t('Collection sections')" class="section-links">
                <RouterLink
                  v-for="page in webEdition.pages"
                  :key="page.id"
                  v-slot="{ href, navigate }"
                  :to="{ path, query: route.query, hash: `#section-${page.id}` }"
                  custom
                >
                  <a :href="href" @click="openSection($event, navigate)">{{ page.title }}</a>
                </RouterLink>
              </nav>
            </template>
            <template #page-actions="{ page }">
              <button type="button" class="section-share no-print" @click="share(`section-${page.id}`)">
                <Icon :icon="Share2" :size="16" /><span>{{ t('Copy page link') }}</span>
              </button>
            </template>
            <template #product-actions="{ product }">
              <button
                type="button"
                class="save-piece no-print"
                :aria-pressed="saved.includes(product.id)"
                @click="toggleSaved(product.id)"
              >
                <Icon :icon="saved.includes(product.id) ? Check : Bookmark" :size="17" />{{
                  t(saved.includes(product.id) ? 'Saved on this device' : 'Save piece')
                }}
              </button>
            </template>
          </WebEditionView>
          <article v-else-if="edition.pdf" class="pdf-reader">
            <header>
              <p class="text-xs uppercase tracking-[.2em] text-muted-foreground">Ocharo</p>
              <h1 class="mt-3 font-editorial text-5xl">{{ edition.title }}</h1>
              <p class="mt-4 max-w-xl text-muted-foreground">{{ edition.description }}</p>
            </header>
            <div class="pdf-grid">
              <figure v-for="page in edition.pdf.pages" :key="page.id">
                <SkeletonStateSlot class="catalogue-value" :is-block="true"
                  ><a :href="page.pdfUrl" :download="`ocharo-${edition.slug}-${page.number}.pdf`"
                    ><picture
                      ><source media="print" :srcset="page.imageUrl" />
                      <img
                        :src="page.previewUrl ?? page.imageUrl"
                        :alt="page.title"
                        :style="{ aspectRatio: `${page.widthMm}/${page.heightMm}` }"
                        loading="lazy" /></picture></a
                ></SkeletonStateSlot>
                <figcaption>
                  <span>{{ page.number }} · {{ page.title }}</span
                  ><Button as-child variant="outline" tone="neutral" class="min-h-11">
                    <a :href="page.pdfUrl" :download="`ocharo-${edition.slug}-${page.number}.pdf`"
                      ><Icon :icon="ArrowDownToLine" :size="16" />{{ t('Download page PDF') }}</a
                    >
                  </Button>
                </figcaption>
              </figure>
            </div>
          </article>
        </section>
      </SkeletonStateGroup>
    </div>
  </section>
</template>

<style scoped>
.reader-tools {
  display: flex;
  align-items: end;
  flex-wrap: wrap;
  gap: 16px 24px;
  margin-bottom: 24px;
}
.reader-language {
  width: 220px;
  max-width: 100%;
}
/* The language picker keeps the reader's 44px touch target beside the view switch and the downloads. */
.reader-language :deep(button) {
  min-height: 44px;
}
.reader-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-inline-start: auto;
}
.reader-notice {
  width: 100%;
  min-height: 1rem;
  font-size: 12px;
}
.section-links {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 24px;
  border-top: 1px solid var(--catalogue-line);
  padding-top: 20px;
  margin-top: 40px;
}
.section-links a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
}
.section-share,
.save-piece {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  min-height: 44px;
  font: inherit;
  font-size: 13px;
}
.section-share {
  flex-shrink: 0;
}
.save-piece {
  border: 1px solid var(--catalogue-line);
  padding: 8px 16px;
  margin-top: 24px;
}
.save-piece[aria-pressed='true'] {
  background: #302b25;
  color: #f6f0e5;
}
.pdf-reader {
  padding: 24px 0;
}
.pdf-grid {
  display: grid;
  gap: 32px;
  margin-top: 40px;
}
.pdf-grid img {
  width: 100%;
  object-fit: contain;
  border: 1px solid var(--color-border);
  background: white;
}
.pdf-grid figcaption {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 16px;
  font-size: 14px;
}
button:focus-visible,
a:focus-visible {
  outline: 3px solid currentColor;
  outline-offset: 4px;
}
@media (min-width: 768px) {
  .pdf-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (min-width: 1200px) {
  .pdf-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 767px) {
  .reader-actions {
    margin-inline-start: 0;
    width: 100%;
  }
  .reader-actions > * {
    flex: 1 1 auto;
  }
}
</style>
