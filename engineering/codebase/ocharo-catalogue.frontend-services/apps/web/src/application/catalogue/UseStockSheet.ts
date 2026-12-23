import { computed } from 'vue';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { CatalogueLimits } from '../../domain/catalogue/CatalogueLimits';
import type { StockRow } from '../../domain/catalogue/CatalogueModels';
import { StockRowExtensions, type StockDifference } from '../../domain/catalogue/StockRowExtensions';
import { catalogueApi } from '../../integration/catalogue';
import { useUiLocale } from '../shared/UseUiLocale';
import { useCatalogueStore } from './CatalogueStore';
import { useRevisionedRows, type RevisionedItem } from './UseRevisionedRows';
import { useSheetRecovery } from './UseSheetRecovery';

/** A product's stock on the sheet, with its edits and the state of its save. */
export type StockSheetItem = RevisionedItem<StockRow, StockDifference>;

/** Pieces on hand per size for every product, saved row by row (revision-checked). */
export function useStockSheet() {
  const store = useCatalogueStore();
  const { t } = useUiLocale();
  const sheet = useRevisionedRows<StockRow, StockDifference>({
    readAll: () => catalogueApi.stockRows(),
    async readOne(row) {
      const result = await catalogueApi.getProduct(row.id);
      return ResultExtensions.map(result, (detail) => StockRowExtensions.fromDetail(detail, row.previewUrl));
    },
    write: (row) => catalogueApi.saveStock(row.id, row.revision, row.stock, row.madeToOrder),
    snapshot: StockRowExtensions.snapshot,
    merge: StockRowExtensions.merge,
    differences: StockRowExtensions.differences,
    problem: (row) =>
      Object.values(row.stock ?? {}).some((quantity) => quantity > CatalogueLimits.StockPerSize)
        ? t('One size holds up to {count} pieces.', { count: CatalogueLimits.StockPerSize.toLocaleString('en-US') })
        : null,
  });

  return {
    ...sheet,
    recovery: useSheetRecovery('stock', sheet),
    total: computed(() =>
      sheet.rows.value.reduce((n, item) => n + Object.values(item.row.stock ?? {}).reduce((a, b) => a + b, 0), 0),
    ),
    track(item: StockSheetItem, tracked: boolean) {
      item.row.stock = tracked ? Object.fromEntries(item.row.sizes.map((s) => [s, item.row.stock?.[s] ?? 0])) : null;
    },
    setQuantity(item: StockSheetItem, size: string, value: number) {
      const stock = { ...(item.row.stock ?? Object.fromEntries(item.row.sizes.map((s) => [s, 0]))) };
      stock[size] = Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
      item.row.stock = stock;
    },
    async saveAll() {
      const outcome = await sheet.saveAll();
      if (!outcome) return;
      const { saved, failed } = outcome;
      if (!failed.length) return store.succeed(t('Stock saved for {count} products.', { count: saved }));
      const summary = t('Saved: {saved}. Failed: {failed}. Check the affected rows.', { saved, failed: failed.length });
      store.fail(`${summary} ${t('Not saved: {rows}', { rows: failed.join(', ') })}`);
    },
  };
}
