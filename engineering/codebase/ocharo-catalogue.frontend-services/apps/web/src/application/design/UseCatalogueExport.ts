import { computed, shallowRef, type ShallowRef } from 'vue';

import { eligiblePdf, type DesignSource } from '../../domain/design/CatalogueDesign';
import { PreflightSeverity, type DesignPreflightReport } from '../../domain/design/DesignPreflight';
import type { DesignSnapshot } from '../../domain/design/EditorModels';
import { exportDesignPdf, exportDesignPng } from '../../integration/design/DesignExport';
import { createDesignImageLoader, type DesignImageLoader } from '../../integration/design/DesignImageLoader';
import { inspectDesign } from '../../integration/design/DesignPreflight';
import { requestConfirmation } from '../common/UseFeedback';
import { useUiLocale } from '../shared/UseUiLocale';
import type { CatalogueDraftControls } from './UseCatalogueDraft';
import type { DesignJobControls } from './UseDesignJob';

/** Defines the file a download produces. */
export const ExportFormat = {
  /** Refers to one PDF of the chosen pages. */
  Pdf: 'pdf',
  /** Refers to one page as an image. */
  Png: 'png',
} as const;

export type ExportFormat = (typeof ExportFormat)[keyof typeof ExportFormat];

/** Defines what a page check shares with the job around it. */
export interface PageCheckOptions {
  readonly signal: AbortSignal;
  /** The image loads the drawing after the check reuses. */
  readonly images: DesignImageLoader;
  /** The pages to check; every page when omitted. */
  readonly pageIds?: ReadonlyArray<string>;
}

/** Defines the designer state an export reads. */
export interface CatalogueExportContext {
  readonly draft: CatalogueDraftControls;
  readonly source: Readonly<ShallowRef<DesignSource | null>>;
  readonly job: DesignJobControls;
  /** Reads the products again and brings their fields into the draft; answers false after reporting a failure. */
  readonly refreshProducts: (signal: AbortSignal) => Promise<boolean>;
}

/** Manages the page check and the PDF and PNG downloads. */
export function useCatalogueExport({ draft, source, job, refreshProducts }: CatalogueExportContext) {
  const { t } = useUiLocale();
  const preflight = shallowRef<DesignPreflightReport | null>(null);
  const exportable = computed(() =>
    draft.snapshot.value && source.value ? eligiblePdf(draft.snapshot.value, source.value.products) : null,
  );

  const announcePage = (page: number, total: number) => job.announce(t('Rendering {page} of {total}', { page, total }));

  /** Checks pages before they are drawn; answers whether to go on, asking first when there are only warnings. */
  async function check(snapshot: DesignSnapshot, options: PageCheckOptions): Promise<boolean> {
    job.announce(t('Checking the pages…'));
    const report = await inspectDesign(snapshot, options);
    preflight.value = report;
    job.announce('');
    if (report.issues.some((issue) => issue.severity === PreflightSeverity.Error)) {
      job.announce(t('Resolve the export issues before downloading.'));
      return false;
    }
    if (!report.issues.length) return true;
    return requestConfirmation(
      t('The page check found {count} warnings. Continue with the current layout?', { count: report.issues.length }),
      { confirmLabel: t('Continue export') },
    );
  }

  /** Downloads every eligible page as a PDF, or one page as a PDF or PNG. */
  async function download(pageId?: string, format: ExportFormat = ExportFormat.Pdf): Promise<void> {
    await job.run(
      async (signal) => {
        if (!(await refreshProducts(signal))) return;
        const eligible = exportable.value?.snapshot;
        if (!eligible?.pages.length) throw new Error('No active, approved pages are available for export.');
        const page = eligible.pages.find((item) => item.id === pageId);
        if (pageId && !page)
          throw new Error('This page contains products that are not approved for the selected language.');
        if (!page && format === ExportFormat.Png) throw new Error('Choose a page to export.');
        const images = createDesignImageLoader(signal);
        const pageIds = pageId ? [pageId] : undefined;
        if (!(await check(eligible, { signal, images, pageIds }))) return;
        if (page && format === ExportFormat.Png) await exportDesignPng(page, draft.title.value, { signal, images });
        else await exportDesignPdf(eligible, draft.title.value, { signal, images, pageIds, onPage: announcePage });
        job.announce(t('Download ready.'));
      },
      { isCancellable: true },
    );
  }

  /** Forgets the last page check. */
  function reset(): void {
    preflight.value = null;
  }

  return { preflight, exportable, announcePage, check, download, reset };
}

export type CatalogueExportControls = ReturnType<typeof useCatalogueExport>;
