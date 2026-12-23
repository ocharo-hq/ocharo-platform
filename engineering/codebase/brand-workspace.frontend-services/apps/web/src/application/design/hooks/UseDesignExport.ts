import { computed, onScopeDispose, readonly, ref } from 'vue';

import { failureMessage, type AccessControls } from '@/application/common/hooks/UseAccess';
import { useCommerce } from '@/application/common/hooks/UseCommerce';
import { requestConfirmation } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { CommerceDraft } from '@/domain/common/models/Commerce';
import { cloneSnapshot, type DesignSnapshot } from '@/domain/common/models/EditorModels';
import { eligibleCataloguePdf, type ExcludedCataloguePage } from '@/domain/design/catalogue/CatalogueDocuments';

import type { DesignDocumentControls } from '../DocumentStore';
import { exportDesignPdf, exportDesignPng } from '../ExportDocument';
import { useDesignPreflight } from './UseDesignPreflight';

/** Checks and downloads the open design's pages; leaving the page stops the reads and the drawing. */
export function useDesignExport(
  access: AccessControls,
  organizationId: string,
  store: Pick<DesignDocumentControls, 'snapshot' | 'title' | 'dirty' | 'fail'>,
) {
  const { t } = useUiLocale();
  const commerce = useCommerce(access);
  const preflight = useDesignPreflight();
  const controller = new AbortController();
  onScopeDispose(() => controller.abort());
  const exporting = ref(false);
  const status = ref('');
  const excluded = ref<ExcludedCataloguePage[]>([]);
  /** The titles the last check left out, and what brings the pages back when the design has no brand. */
  const exclusions = computed(() => excluded.value.map((page) => page.title).join(', '));
  const remedy = computed(() =>
    excluded.value.some((page) => page.reason === 'brand')
      ? t('Connect this design to a brand to include its product pages.')
      : '',
  );

  /** The pages a buyer may see: active, with products that are ready in the design's language. */
  async function exportable(source: DesignSnapshot): Promise<DesignSnapshot> {
    if (source.kind !== 'catalogue') return source;
    const brands = new Set(
      [source.catalogueSettings?.brandId, ...source.pages.map((page) => page.catalogueSource?.brandId)].filter(
        (brandId): brandId is string => !!brandId,
      ),
    );
    const answers = await Promise.all(
      [...brands].map((brandId) => commerce.get(organizationId, brandId, controller.signal)),
    );
    const drafts: CommerceDraft[] = [];
    for (const answer of answers) {
      if (!answer.ok) throw new Error(failureMessage(answer.failure));
      if (answer.value) drafts.push(answer.value);
    }
    const eligible = eligibleCataloguePdf(source, drafts);
    excluded.value = eligible.excluded;
    if (!eligible.snapshot.pages.length)
      throw new Error([t('No active, eligible PDF pages are available.'), remedy.value].filter(Boolean).join(' '));
    return eligible.snapshot;
  }
  /** Looks for missing images, copy and overflow without downloading anything. */
  async function check(): Promise<void> {
    if (!store.snapshot.value || exporting.value || preflight.busy.value) return;
    try {
      const pages = await exportable(store.snapshot.value);
      await preflight.check(pages, { actionLabel: 'Done', inspectionOnly: true });
    } catch (cause) {
      if (!controller.signal.aborted) store.fail(cause instanceof Error ? cause.message : 'Unable to check pages.');
    }
  }
  /** Asks about pages that would be left out, then checks the rest; `false` keeps the file from being made. */
  async function isApproved(pages: DesignSnapshot, format: string, pageIds?: readonly string[]): Promise<boolean> {
    const question = [
      t('These pages will be excluded: {pages}. Continue with the remaining pages?', { pages: exclusions.value }),
      remedy.value,
    ];
    if (excluded.value.length && !(await requestConfirmation(question.filter(Boolean).join(' ')))) return false;
    return preflight.check(pages, {
      ...(pageIds ? { pageIds } : {}),
      actionLabel: t('Download {format}', { format }),
      unsaved: store.dirty.value,
    });
  }
  /** Downloads the design as a PDF of `pageIds`, or all pages, or one page as a PNG. */
  async function download(kind: 'pdf' | 'png', pageIds?: readonly string[]): Promise<void> {
    if (!store.snapshot.value || exporting.value || preflight.busy.value) return;
    const source = cloneSnapshot(store.snapshot.value),
      title = store.title.value,
      isUnsaved = store.dirty.value,
      format = kind.toUpperCase();
    exporting.value = true;
    status.value = 'Checking export pages…';
    try {
      const pages = await exportable(source);
      const ids = pageIds?.filter((id) => pages.pages.some((page) => page.id === id));
      if (ids && !ids.length) throw new Error(t('The selected pages are inactive or unavailable in this language.'));
      if (!(await isApproved(pages, format, ids))) {
        status.value = 'Export cancelled. Your edits are retained.';
        return;
      }
      const { signal } = controller;
      const exported =
        kind === 'pdf'
          ? await exportDesignPdf(
              pages,
              title,
              (current, total) => {
                status.value = t('Rendering page {current} of {total}…', { current, total });
              },
              { pageIds: ids, signal },
            )
          : await exportDesignPng(
              pages.pages.find((page) => page.id === ids?.[0])!,
              title,
              signal,
            );
      if (!exported.ok) throw new Error(exported.failure.message);
      status.value = t(isUnsaved ? 'Downloaded {format} from unsaved edits.' : 'Downloaded {format}.', { format });
    } catch (cause) {
      status.value = '';
      if (!controller.signal.aborted)
        store.fail(cause instanceof Error ? cause.message : 'Export failed. Retry when images are available.');
    } finally {
      exporting.value = false;
    }
  }
  return {
    preflight,
    exporting: readonly(exporting),
    status: readonly(status),
    exclusions,
    remedy,
    check,
    download,
  };
}
