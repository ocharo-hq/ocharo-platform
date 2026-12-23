import { selectDesignPages } from '../../domain/design/DesignPageSelection';
import {
  crossesPageEdge,
  type DesignPreflightIssue,
  type DesignPreflightReport,
  PreflightCode,
  PreflightSeverity,
} from '../../domain/design/DesignPreflight';
import type { DesignSnapshot } from '../../domain/design/EditorModels';
import { createDesignImageLoader, type DesignImageLoader } from './DesignImageLoader';
import { pageUnit, pdfResolution } from './DesignRaster';
import { layoutDesignText } from './DesignTextLayout';

/** Defines what one page check covers and how it runs. */
export interface DesignInspectionOptions {
  /** The pages to check; every exported page when omitted. */
  readonly pageIds?: ReadonlyArray<string>;
  /** Stops the check before its next element. */
  readonly signal?: AbortSignal;
  /** The image loads shared with the export that follows; the check's own when omitted. */
  readonly images?: DesignImageLoader;
}

/** Checks the selected export scope without mutating any original page or media. */
export async function inspectDesign(
  snapshot: DesignSnapshot,
  { pageIds, signal, images = createDesignImageLoader(signal) }: DesignInspectionOptions = {},
): Promise<DesignPreflightReport> {
  const checked = selectDesignPages(snapshot, pageIds);
  signal?.throwIfAborted();
  await document.fonts.ready;
  signal?.throwIfAborted();
  const context = document.createElement('canvas').getContext('2d');
  if (!context) throw new Error('Page checks are unavailable in this browser.');
  const issues: DesignPreflightIssue[] = [];
  images.preload(checked.pages);
  for (const page of checked.pages) {
    const unit = pageUnit(page, pdfResolution(checked.kind));
    for (const element of page.elements) {
      signal?.throwIfAborted();
      if (element.opacity === 0) continue;
      const add = (
        code: PreflightCode,
        severity: PreflightSeverity,
        message: string,
        variables?: Record<string, string | number>,
      ) => {
        issues.push({
          pageId: page.id,
          pageNumber: snapshot.pages.findIndex((item) => item.id === page.id) + 1,
          pageTitle: page.title,
          elementId: element.id,
          elementLabel: element.label,
          code,
          severity,
          message,
          variables,
        });
      };
      if (crossesPageEdge(element, page))
        add(
          PreflightCode.OutsidePage,
          PreflightSeverity.Warning,
          'Extends beyond the page. That part will be cropped.',
        );
      if (checked.kind === 'catalogue' && element.type === 'text') {
        if (
          element.binding &&
          !element.text?.trim() &&
          ((element.binding.kind === 'product' && ['name', 'price'].includes(element.binding.field)) ||
            (element.binding.kind === 'shared' && ['collection', 'sizes', 'pieces'].includes(element.binding.field)))
        )
          add(
            PreflightCode.MissingTranslation,
            PreflightSeverity.Error,
            'Complete this {locale} catalogue text before export.',
            {
              locale: checked.locale,
            },
          );
        if (
          element.binding?.kind === 'product' &&
          element.binding.field === 'price-label' &&
          checked.catalogueSettings?.priceDisplay.showQuantity &&
          !checked.catalogueSettings.copyByLocale[checked.locale]?.pieces?.trim()
        )
          add(
            PreflightCode.MissingTranslation,
            PreflightSeverity.Error,
            'Add the {locale} quantity unit in shared catalogue text.',
            {
              locale: checked.locale,
            },
          );
        if (
          !['uz', 'ru', 'en'].includes(checked.locale) &&
          !element.binding &&
          element.role !== 'page-number' &&
          element.text?.trim() &&
          !/^\d+$/.test(element.text)
        )
          add(
            PreflightCode.IndependentCopy,
            PreflightSeverity.Warning,
            'Confirm this independent text is in {locale}. It is not connected to translated product fields.',
            { locale: checked.locale },
          );
      }
      if (element.type === 'text' && layoutDesignText(context, element, unit).overflow)
        add(
          PreflightCode.TextOverflow,
          PreflightSeverity.Warning,
          'Text extends beyond its frame and will be clipped. Enlarge the frame or shorten the text.',
        );
      if (element.type === 'image') {
        if (!element.src)
          add(
            PreflightCode.MissingImage,
            PreflightSeverity.Error,
            'No image is selected. Replace this photo before exporting.',
          );
        else {
          try {
            await images.load(element.src);
          } catch {
            signal?.throwIfAborted();
            add(
              PreflightCode.MissingImage,
              PreflightSeverity.Error,
              'The image could not load. Check your connection or replace this photo.',
            );
          }
        }
      }
    }
  }
  return { pageCount: checked.pages.length, issues };
}
