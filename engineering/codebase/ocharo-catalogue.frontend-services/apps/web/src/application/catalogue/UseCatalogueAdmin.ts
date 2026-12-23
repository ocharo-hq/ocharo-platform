import { computed, onScopeDispose, ref, shallowRef } from 'vue';
import type {
  CatalogueSettings,
  ImportReport,
  LocaleCode,
  PublicCatalogue,
} from '../../domain/catalogue/CatalogueModels';
import {
  catalogueApi,
  catalogueExports,
  describeFailure,
  describeRefusal,
  ProblemReason,
  ProblemReasonExtensions,
} from '../../integration/catalogue';
import { useCatalogueStore } from './CatalogueStore';
import { useCatalogueSettings } from './UseCatalogueSettings';
import { useChangesRefresh } from '../releases/UseReleaseChanges';
import { useUiLocale } from '../shared/UseUiLocale';

/** Settings, workspace import and exports. */
export function useCatalogueAdmin() {
  const store = useCatalogueStore();
  const catalogueSettings = useCatalogueSettings();
  const { t } = useUiLocale();
  const refreshChanges = useChangesRefresh();
  const busy = ref(false);
  const saving = ref(false);
  const report = shallowRef<ImportReport | null>(null);
  return {
    busy,
    /** True while the settings are being saved and re-read. */
    saving,
    report,
    exports: catalogueExports,
    /** Saves the settings over the revision they were edited from; null when they were not saved. */
    async saveSettings(settings: CatalogueSettings, expectedRevision = catalogueSettings.settingsRevision.value) {
      if (busy.value) return null;
      busy.value = true;
      saving.value = true;
      try {
        const result = await catalogueApi.saveSettings(settings, expectedRevision);
        if (!result.ok) {
          const isStale = ProblemReasonExtensions.isStale(result.failure);
          // The newer settings are read at once, so the form can offer the choice between them.
          if (isStale) await catalogueSettings.reload();
          store.fail(
            isStale
              ? t('Settings changed elsewhere. Choose which values to keep.')
              : describeRefusal(result.failure, t),
          );
          return null;
        }
        catalogueSettings.accept(result.value);
        store.succeed(t('Settings saved.'));
        void refreshChanges();
        await catalogueSettings.reload();
        return result.value;
      } finally {
        busy.value = false;
        saving.value = false;
      }
    },
    async importWorkspace(updateExisting: boolean, includeReferenceImages: boolean) {
      if (busy.value) return;
      busy.value = true;
      const result = await catalogueApi.importWorkspace(updateExisting, includeReferenceImages);
      busy.value = false;
      if (!result.ok) return store.fail(describeRefusal(result.failure, t));
      report.value = result.value;
      void refreshChanges();
      store.succeed(
        t('Import: {created} created, {updated} updated, {unchanged} unchanged.', {
          created: result.value.created,
          updated: result.value.updated,
          unchanged: result.value.unchanged,
        }),
      );
    },
  };
}

/** The public feed, as the print/lookbook view and sibling apps see it; only the latest chosen language answers. */
export function usePublicCatalogue() {
  const store = useCatalogueStore();
  const { t } = useUiLocale();
  const catalogue = shallowRef<PublicCatalogue | null>(null);
  const loading = ref(false);
  const isUnpublished = ref(false);
  let shown: LocaleCode | null = null;
  let request = 0;
  let controller: AbortController | null = null;
  onScopeDispose(() => {
    ++request;
    controller?.abort();
  });
  return {
    catalogue,
    loading,
    loaded: computed(() => catalogue.value !== null),
    /** Whether the feed answered that no product release was made yet. */
    isUnpublished,
    async load(locale: LocaleCode) {
      const ticket = ++request;
      controller?.abort();
      controller = new AbortController();
      // Another language's products never stay under the chosen language's labels.
      if (shown !== locale) catalogue.value = null;
      loading.value = true;
      const result = await catalogueApi.publicCatalogue(locale, controller.signal);
      if (ticket !== request) return;
      loading.value = false;
      isUnpublished.value = !result.ok && ProblemReasonExtensions.is(result.failure, ProblemReason.NoProductRelease);
      if (result.ok) {
        catalogue.value = result.value;
        shown = locale;
      } else if (isUnpublished.value) catalogue.value = null;
      else if (result.failure.code !== 'cancelled') store.fail(describeFailure(result.failure, t));
    },
  };
}
