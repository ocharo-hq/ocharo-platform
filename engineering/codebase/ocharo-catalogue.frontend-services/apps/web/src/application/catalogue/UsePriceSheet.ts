import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import type { ProductDetail, ProductSummary } from '../../domain/catalogue/CatalogueModels';
import { priceProblem, toInput } from '../../domain/catalogue/CatalogueRules';
import { PriceRowExtensions } from '../../domain/catalogue/PriceRowExtensions';
import { PricingExtensions, QuantityBand } from '../../domain/catalogue/PricingExtensions';
import { catalogueApi, describeRefusal } from '../../integration/catalogue';
import { useIdentitySession, usePageOwner } from '../common/UseIdentitySession';
import { useUiLocale } from '../shared/UseUiLocale';
import { useCatalogueStore } from './CatalogueStore';

/** How long a changed price waits before it is saved, so a run of stepper clicks saves once (ms). */
export const PriceCommitDelayMs = 600;

/** One price cell of the sheet, with its product's row as it was when the price was typed. @internal */
interface PriceCell {
  readonly row: ProductSummary;
  readonly band: QuantityBand;
}

/** Represents a price typed into a cell and not stored yet. */
export interface TypedPrice {
  readonly productId: string;
  readonly band: QuantityBand;
  readonly value: number;
}

const { priceOf } = PriceRowExtensions;
const otherOf = (band: QuantityBand) => (band === QuantityBand.Retail ? QuantityBand.Wholesale : QuantityBand.Retail);

/** Whether a refusal says nothing about the price: the session ended before the save was heard. @internal */
const isUnheard = ({ status, code }: ApiFailure) => status === 401 || code === 'cancelled';

/** Inline price edits, saved cell by cell in the two bands: a price nobody typed is shown before it is saved. */
export function usePriceSheet() {
  const store = useCatalogueStore();
  const { t } = useUiLocale();
  const { canEdit } = useIdentitySession();
  const isOwner = usePageOwner();
  const drafts = ref<Record<string, number | null>>({});
  const saving = ref(new Set<string>());
  /** The products read or saved since the list was. */
  const known = shallowRef<ReadonlyMap<string, ProductDetail>>(new Map());
  const cells = new Map<string, PriceCell>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const queues = new Map<string, Promise<unknown>>();

  const keyOf = (productId: string, band: QuantityBand) => `${productId}:${band}`;

  function hold(key: string) {
    clearTimeout(timers.get(key));
    timers.delete(key);
  }

  /** Drops a cell's typed price, so it shows the stored one. */
  function discard(key: string) {
    hold(key);
    cells.delete(key);
    delete drafts.value[key];
  }

  function adopt(detail: ProductDetail) {
    known.value = new Map(known.value).set(detail.document.id, detail);
  }

  /** The product as read or saved after the row was, or null. */
  function learned(row: ProductSummary): ProductDetail | null {
    const detail = known.value.get(row.id);
    return detail && detail.revision >= row.revision ? detail : null;
  }

  function refuse(productId: string, failure: ApiFailure) {
    const reason = describeRefusal(failure, t);
    store.fail(t('Price for {product} was not saved. {reason}', { product: productId, reason }));
    return failure;
  }

  /** Saves one band; the other keeps its price, takes what waits in its cell, or is 0. Answers a refusal. */
  async function write({ row, band }: PriceCell, value: number): Promise<ApiFailure | null> {
    const productId = row.id;
    const current = await catalogueApi.getProduct(productId);
    if (!current.ok) return refuse(productId, current.failure);
    const { pricing } = current.value.document;
    adopt(current.value);
    // The save before this one may already have carried the price along.
    if (pricing && PricingExtensions.isStandard(pricing) && PricingExtensions.priceOf(pricing, band) === value)
      return null;
    const other = otherOf(band);
    const waiting = drafts.value[keyOf(productId, other)];
    const isMissing = PricingExtensions.priceOf(pricing, other) === null;
    const result = await catalogueApi.updateProduct(productId, {
      ...toInput(current.value.document, current.value.revision),
      pricing: PricingExtensions.withPrices(pricing, {
        [band]: value,
        ...(isMissing && waiting != null && !priceProblem(waiting) ? { [other]: waiting } : {}),
      }),
      changeSummary: `Price (${band === QuantityBand.Retail ? 'unit' : 'wholesale'}) changed`,
    });
    if (!result.ok) return refuse(productId, result.failure);
    adopt(result.value);
    store.succeed(t('Price saved for {product}. Confirm the draft price before publication.', { product: productId }));
    return null;
  }

  /** Saves a cell's typed price after the product's earlier saves, then shows what is stored. */
  async function run(key: string) {
    hold(key);
    const cell = cells.get(key);
    const value = drafts.value[key];
    if (!cell || value === undefined || saving.value.has(key)) return;
    if (value === null || value === priceOf(cell.row, cell.band)) return discard(key);
    // A price out of range stays in its cell with the reason beside it.
    if (priceProblem(value)) return;
    saving.value.add(key);
    let refusal: ApiFailure | null = null;
    try {
      // Two cells of one product share a revision, so their saves take turns.
      const previous: Promise<unknown> = queues.get(cell.row.id) ?? Promise.resolve();
      const turn = previous.then(() => (isOwner() ? write(cell, value) : null));
      queues.set(
        cell.row.id,
        turn.catch(() => undefined),
      );
      refusal = await turn;
    } finally {
      saving.value.delete(key);
      // An unheard price waits in its cell until the person is back.
      if (!refusal || !isUnheard(refusal)) discard(key);
    }
  }

  /** Starts the wait of every price the operator is done with; the two of one product wait together. */
  function schedule(productId: string) {
    for (const band of Object.values(QuantityBand)) {
      const key = keyOf(productId, band);
      if (!(key in drafts.value) || saving.value.has(key)) continue;
      hold(key);
      timers.set(
        key,
        setTimeout(() => void run(key), PriceCommitDelayMs),
      );
    }
  }

  /** Takes what is being typed into a cell; no price of the product is saved until the operator is done with it. */
  function edit(row: ProductSummary, band: QuantityBand, value: number | null) {
    const key = keyOf(row.id, band);
    for (const any of Object.values(QuantityBand)) hold(keyOf(row.id, any));
    cells.set(key, { row, band });
    drafts.value[key] = value;
  }

  /** Saves every waiting price at once, while the person who typed them is the one signed in. */
  function flush() {
    if (isOwner()) for (const key of Object.keys(drafts.value)) void run(key);
  }

  /** Whether a cell without a price is saved as 0, because the product's other price is being changed. */
  function isDerived(row: ProductSummary, band: QuantityBand): boolean {
    const other = drafts.value[keyOf(row.id, otherOf(band))];
    if (keyOf(row.id, band) in drafts.value || priceOf(row, band) !== null) return false;
    return other != null && other !== priceOf(row, otherOf(band));
  }

  watch(canEdit, (can) => {
    if (can) flush();
  });
  onScopeDispose(flush);

  return {
    /** Whether any price is typed but not yet stored. */
    unsettled: computed(() => saving.value.size > 0 || Object.keys(drafts.value).length > 0),
    /** Whether a typed price is out of range, so leaving would not save it. */
    isRefused: computed(() => Object.values(drafts.value).some((value) => value !== null && !!priceProblem(value))),
    edit,
    /** Queues a changed price; false when there is nothing to save and the cell shows the stored price again. */
    commit(row: ProductSummary, band: QuantityBand, value: number | null) {
      const isChanged = value !== null && value !== priceOf(row, band);
      if (isChanged) edit(row, band, value);
      else discard(keyOf(row.id, band));
      schedule(row.id);
      return isChanged;
    },
    /** Queues a typed price the operator left without a change event. */
    release(row: ProductSummary, band: QuantityBand) {
      const key = keyOf(row.id, band);
      if (key in drafts.value && !timers.has(key) && !saving.value.has(key)) schedule(row.id);
    },
    isSaving: (row: ProductSummary, band: QuantityBand) => saving.value.has(keyOf(row.id, band)),
    isDerived,
    /** Why a typed price cannot be saved, or null. */
    problem(row: ProductSummary, band: QuantityBand): string | null {
      const value = drafts.value[keyOf(row.id, band)];
      const problem = value == null ? null : priceProblem(value);
      return problem && t(problem);
    },
    /** The typed price while one waits, the 0 a save would add, or the stored price. */
    shown(row: ProductSummary, band: QuantityBand): number | null {
      const value = drafts.value[keyOf(row.id, band)];
      return value !== undefined ? value : isDerived(row, band) ? 0 : priceOf(row, band);
    },
    /** The list's rows with the prices read or saved since it was. */
    rows: (products: readonly ProductSummary[]) =>
      products.map((row) => {
        const detail = learned(row);
        return detail ? PriceRowExtensions.withDetail(row, detail) : row;
      }),
    /** The prices typed and not stored yet. */
    typed: (): TypedPrice[] =>
      Object.entries(drafts.value).flatMap(([key, value]) => {
        const cell = cells.get(key);
        return cell && value !== null ? [{ productId: cell.row.id, band: cell.band, value }] : [];
      }),
  };
}

/** Defines the sheet its page and its companions work with. */
export type PriceSheetControls = ReturnType<typeof usePriceSheet>;
