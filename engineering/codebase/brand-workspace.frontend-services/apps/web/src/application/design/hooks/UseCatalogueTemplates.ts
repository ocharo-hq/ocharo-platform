import { onScopeDispose } from 'vue';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { notifyError, requestConfirmation } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { CatalogueLocale } from '@/domain/common/models/Commerce';
import type { DesignSnapshot } from '@/domain/common/models/EditorModels';
import { isTemplateLocale } from '@/domain/design/Templates';
import { readCatalogueTemplate } from '@/integration/design/CatalogueTemplateApi';

import type { DesignRecoveryControls } from './UseDesignRecovery';

/** The shipped catalogues of the languages asked for; a language without one has none. */
export type CatalogueTemplates = Readonly<Partial<Record<CatalogueLocale, DesignSnapshot>>>;

/** Reads the shipped catalogues for one editor; after a second miss in a row it offers to load the page again. */
export function useCatalogueTemplates(
  access: Pick<AccessControls, 'dirty' | 'reload'>,
  recovery: Pick<DesignRecoveryControls, 'keepNow'>,
) {
  const { t } = useUiLocale();
  const controller = new AbortController();
  onScopeDispose(() => controller.abort());
  let misses = 0;

  /** Reads a fresh copy per language; `null` when one did not load, which is said here. */
  async function load(locales: readonly CatalogueLocale[]): Promise<CatalogueTemplates | null> {
    const wanted = [...new Set(locales)].filter(isTemplateLocale);
    const answers = await Promise.all(wanted.map((locale) => readCatalogueTemplate(locale, controller.signal)));
    if (controller.signal.aborted) return null;
    const templates: Partial<Record<CatalogueLocale, DesignSnapshot>> = {};
    for (const [index, answer] of answers.entries()) if (answer.ok) templates[wanted[index]!] = answer.value;
    if (answers.every((answer) => answer.ok)) {
      misses = 0;
      return templates;
    }
    misses += 1;
    // An updated Desk no longer serves the files this page names; without a network a reload would only lose the page.
    if (misses > 1 && navigator.onLine) await offerReload();
    else notifyError(t('The template did not load. Check your connection, then try again.'));
    return null;
  }
  async function offerReload(): Promise<void> {
    const isAgreed = await requestConfirmation(
      t(
        access.dirty.value
          ? 'The template still does not load. Desk may have been updated since this page opened. Your unsaved changes are kept in this tab and offered again after the reload.'
          : 'The template still does not load. Desk may have been updated since this page opened.',
      ),
      { title: t('Load this page again?'), confirmLabel: t('Reload page') },
    );
    if (!isAgreed || controller.signal.aborted) return;
    if (access.dirty.value && !recovery.keepNow())
      notifyError(t('Your unsaved changes could not be kept. Download the editable file, then reload this page.'));
    else access.reload();
  }
  return { load };
}
