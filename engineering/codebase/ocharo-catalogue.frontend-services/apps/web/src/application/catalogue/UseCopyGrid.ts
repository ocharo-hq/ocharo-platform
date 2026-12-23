import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import type { LocaleCode, ProductCopyRow } from '../../domain/catalogue/CatalogueModels';
import { CopyRowExtensions, type CopyDifference } from '../../domain/catalogue/CopyRowExtensions';
import { catalogueApi } from '../../integration/catalogue';
import { useUiLocale } from '../shared/UseUiLocale';
import { useCatalogueStore } from './CatalogueStore';
import { useRevisionedRows, type RevisionedItem } from './UseRevisionedRows';
import { useSheetRecovery } from './UseSheetRecovery';

/** A product's copy on the grid, with its edits and the state of its save. */
export type CopyGridItem = RevisionedItem<ProductCopyRow, CopyDifference>;

/** Three-language copy for every product, edited in place and saved row by row (revision-checked). */
export function useCopyGrid() {
  const store = useCatalogueStore();
  const { t } = useUiLocale();
  const sheet = useRevisionedRows<ProductCopyRow, CopyDifference>({
    readAll: () => catalogueApi.copyRows(),
    async readOne(row) {
      const result = await catalogueApi.getProduct(row.id);
      return ResultExtensions.map(result, (detail) => CopyRowExtensions.fromDetail(detail, row.previewUrl));
    },
    write: (row) => catalogueApi.saveCopy(row.id, row.revision, row.locales),
    snapshot: CopyRowExtensions.snapshot,
    merge: CopyRowExtensions.merge,
    differences: CopyRowExtensions.differences,
  });

  return {
    ...sheet,
    recovery: useSheetRecovery('copy', sheet),
    /** Whether saving sends the approved translation in `code` back to draft. */
    losesApproval: (item: CopyGridItem, code: LocaleCode) => CopyRowExtensions.losesApproval(item.base, item.row, code),
    async saveAll() {
      const outcome = await sheet.saveAll();
      if (!outcome) return;
      const { saved, failed } = outcome;
      if (!failed.length) return store.succeed(t('Saved copy for {count} products.', { count: saved }));
      const summary = t('Saved {saved}; {failed} failed. Check the rows.', { saved, failed: failed.length });
      store.fail(`${summary} ${t('Not saved: {rows}', { rows: failed.join(', ') })}`);
    },
  };
}
