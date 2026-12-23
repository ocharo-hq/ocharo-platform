import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import type { ProductDetail, ProductSummary } from '../../domain/catalogue/CatalogueModels';
import { formatUzs, priceProblem, toInput } from '../../domain/catalogue/CatalogueRules';
import { PriceRowExtensions } from '../../domain/catalogue/PriceRowExtensions';
import { PricingExtensions, QuantityBand } from '../../domain/catalogue/PricingExtensions';
import { catalogueApi, describeRefusal, ProblemReasonExtensions } from '../../integration/catalogue';
import { LostAnswerExtensions } from '../../integration/common/LostAnswer';
import { useIdentitySession, usePageOwner } from '../common/UseIdentitySession';
import { useChangesRefresh } from '../releases/UseReleaseChanges';
import { useUiLocale } from '../shared/UseUiLocale';
import { useCatalogueStore } from './CatalogueStore';

/** How long a changed price waits before it is saved, so a run of stepper clicks saves once (ms). */
export const PriceCommitDelayMs = 600;

/** One price cell of the sheet, with its product's row as it was when the price was typed. @internal */
interface PriceCell {
  readonly row: ProductSummary;
  readonly band: QuantityBand;
  /** The stored price the typing began over; null when there was none. */
  readonly over: number | null;
}

/** Represents a price typed into a cell and not stored yet. */
export interface TypedPrice {
  readonly productId: string;
  readonly band: QuantityBand;
  readonly value: number;
  /** The stored price it was typed over; null when there was none. */
  readonly over: number | null;
}

/** Represents a typed price that waits for a choice, because the stored one changed elsewhere since. */
export interface PriceConflict {
  readonly band: QuantityBand;
  readonly mine: number;
  /** The stored price; null when there is none any more. */
  readonly theirs: number | null;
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
  const refreshChanges = useChangesRefresh();
  const drafts = ref<Record<string, number | null>>({});
  const saving = ref(new Set<string>());
  /** The cells whose price is not known to be stored; each waits for the person's own answer. */
  const held = ref(new Set<string>());
  /** The stored price of each cell whose typed one waits for a choice between the two. */
  const conflicts = ref<Record<string, number | null>>({});
  /** The products read or saved since the list was. */
  const known = shallowRef<ReadonlyMap<string, ProductDetail>>(new Map());
  const cells = new Map<string, PriceCell>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const queues = new Map<string, Promise<unknown>>();
  let isDisposed = false;

  const keyOf = (productId: string, band: QuantityBand) => `${productId}:${band}`;

  function hold(key: string) {
    clearTimeout(timers.get(key));
    timers.delete(key);
  }

  /** Drops a cell's typed price, so it shows the stored one. */
  function discard(key: string) {
    hold(key);
    cells.delete(key);
    held.value.delete(key);
    delete drafts.value[key];
    delete conflicts.value[key];
  }

  /** Whether a typed price waits for the person's answer, so nothing saves it by itself. */
  const isAsked = (key: string) => held.value.has(key) || key in conflicts.value;

  function adopt(detail: ProductDetail) {
    known.value = new Map(known.value).set(detail.document.id, detail);
  }

  /** The product as read or saved after the row was, or null. */
  function learned(row: ProductSummary): ProductDetail | null {
    const detail = known.value.get(row.id);
    return detail && detail.revision >= row.revision ? detail : null;
  }

  function fail(productId: string, reason: string) {
    store.fail(t('Price for {product} was not saved. {reason}', { product: productId, reason }));
  }

  /** Reports a refused price; false for one unheard or unanswered, which stays in its cell for the person. */
  function refuse({ row, band }: PriceCell, failure: ApiFailure): boolean {
    const isKept = isUnheard(failure) || LostAnswerExtensions.is(failure);
    if (isKept) held.value.add(keyOf(row.id, band));
    // The frame says that the session ended; a page that was left has no cell to keep the price in.
    if (!isUnheard(failure) || isDisposed) fail(row.id, describeRefusal(failure, t));
    return !isKept;
  }

  /** Keeps a typed price beside the stored one that changed elsewhere, until the operator chooses. */
  function compare({ row, band }: PriceCell, theirs: number | null): boolean {
    conflicts.value[keyOf(row.id, band)] = theirs;
    // A page that was left has no cell to ask in.
    if (isDisposed) fail(row.id, t('It changed elsewhere to {price}.', { price: formatUzs(theirs) }));
    return false;
  }

  /** Saves one band; the other keeps its price, takes what waits in its cell, or is 0. False while the price waits. */
  async function write(cell: PriceCell, value: number): Promise<boolean> {
    const { row, band, over } = cell;
    const productId = row.id;
    const current = await catalogueApi.getProduct(productId);
    if (!current.ok) return refuse(cell, current.failure);
    const { pricing } = current.value.document;
    adopt(current.value);
    const theirs = PricingExtensions.priceOf(pricing, band);
    // The save before this one may already have carried the price along.
    if (pricing && PricingExtensions.isStandard(pricing) && theirs === value) return true;
    if (theirs !== value && !PricingExtensions.isSamePrice(theirs, over)) return compare(cell, theirs);
    const other = otherOf(band);
    const waiting = isAsked(keyOf(productId, other)) ? null : drafts.value[keyOf(productId, other)];
    const isMissing = PricingExtensions.priceOf(pricing, other) === null;
    const result = await catalogueApi.updateProduct(productId, {
      ...toInput(current.value.document, current.value.revision),
      pricing: PricingExtensions.withPrices(pricing, {
        [band]: value,
        ...(isMissing && waiting != null && !priceProblem(waiting) ? { [other]: waiting } : {}),
      }),
      changeSummary: `Price (${band === QuantityBand.Retail ? 'unit' : 'wholesale'}) changed`,
    });
    // A save that landed since the read is compared with as well, so it never drops this price unasked.
    if (!result.ok && ProblemReasonExtensions.isStale(result.failure)) return isOwner() ? write(cell, value) : true;
    if (!result.ok) return refuse(cell, result.failure);
    adopt(result.value);
    void refreshChanges();
    store.succeed(t('Price saved for {product}. Confirm the draft price before publication.', { product: productId }));
    return true;
  }

  /** Saves a cell's typed price after the product's earlier saves, then shows what is stored. */
  async function run(key: string) {
    hold(key);
    const cell = cells.get(key);
    const value = drafts.value[key];
    if (!cell || value === undefined || saving.value.has(key) || isAsked(key)) return;
    if (value === null || value === priceOf(cell.row, cell.band)) return discard(key);
    // A price out of range stays in its cell with the reason beside it.
    if (priceProblem(value)) return;
    saving.value.add(key);
    let isDone = true;
    try {
      // Two cells of one product share a revision, so their saves take turns.
      const previous: Promise<unknown> = queues.get(cell.row.id) ?? Promise.resolve();
      const turn = previous.then(() => (isOwner() ? write(cell, value) : true));
      queues.set(
        cell.row.id,
        turn.catch(() => undefined),
      );
      isDone = await turn;
    } finally {
      saving.value.delete(key);
      if (isDone) discard(key);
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
    for (const any of Object.values(QuantityBand)) hold(keyOf(row.id, any));
    put({ row, band, over: (cells.get(keyOf(row.id, band)) ?? { over: priceOf(row, band) }).over }, value);
  }

  function put(cell: PriceCell, value: number | null) {
    const key = keyOf(cell.row.id, cell.band);
    cells.set(key, cell);
    drafts.value[key] = value;
  }

  /** Saves every waiting price at once, while the person who typed them is the one signed in. */
  function flush() {
    if (isOwner()) for (const key of Object.keys(drafts.value)) void run(key);
  }

  /** Stops the wait of every typed price the session ended on; an emptied cell shows the stored price again. */
  function holdAll() {
    for (const [key, value] of Object.entries(drafts.value)) {
      // A price that waits for a choice is asked about already.
      if (saving.value.has(key) || key in conflicts.value) continue;
      if (value === null) discard(key);
      else held.value.add(key);
      hold(key);
    }
  }

  /** The cells of one product that wait for a choice. */
  const conflicted = (productId: string) =>
    Object.values(QuantityBand)
      .map((band) => keyOf(productId, band))
      .filter((key) => key in conflicts.value);

  /** Some typed prices as plain data. */
  const typedIn = (isWanted: (key: string) => boolean): TypedPrice[] =>
    Object.entries(drafts.value).flatMap(([key, value]) => {
      const cell = cells.get(key);
      if (!cell || value === null || !isWanted(key)) return [];
      return [{ productId: cell.row.id, band: cell.band, value, over: cell.over }];
    });

  /** Whether a cell without a price is saved as 0, because the product's other price is being changed. */
  function isDerived(row: ProductSummary, band: QuantityBand): boolean {
    const other = drafts.value[keyOf(row.id, otherOf(band))];
    if (keyOf(row.id, band) in drafts.value || priceOf(row, band) !== null) return false;
    return other != null && other !== priceOf(row, otherOf(band));
  }

  watch(canEdit, (can) => {
    if (!can) holdAll();
  });
  onScopeDispose(() => {
    isDisposed = true;
    flush();
  });

  return {
    /** Whether any price is typed but not yet stored. */
    unsettled: computed(() => saving.value.size > 0 || Object.keys(drafts.value).length > 0),
    /** Whether a typed price is out of range or waits for an answer, so leaving would not save it. */
    isHeldBack: computed(() =>
      Object.entries(drafts.value).some(([key, value]) => isAsked(key) || (value !== null && !!priceProblem(value))),
    ),
    edit,
    /** The prices left unsaved in their cells, which only the person's own answer saves. */
    held: computed(() => typedIn((key) => held.value.has(key))),
    /** Saves the held prices, each over the stored price it was typed over. */
    saveHeld() {
      const keys = [...held.value];
      held.value.clear();
      for (const key of keys) void run(key);
    },
    discardHeld: () => [...held.value].forEach(discard),
    /** Puts back a price kept from an earlier visit and saves it, over the stored price it was typed over then. */
    restore(row: ProductSummary, { band, value, over }: TypedPrice) {
      put({ row, band, over }, value);
      schedule(row.id);
    },
    /** The product's typed prices that wait for a choice, each beside the stored one. */
    conflicts: (row: ProductSummary): PriceConflict[] =>
      Object.values(QuantityBand).flatMap((band) => {
        const key = keyOf(row.id, band);
        const mine = drafts.value[key];
        return key in conflicts.value && mine != null ? [{ band, mine, theirs: conflicts.value[key] ?? null }] : [];
      }),
    /** Saves the product's typed prices over the stored ones they were compared with. */
    async keepMine(productId: string): Promise<void> {
      const keys = conflicted(productId);
      for (const key of keys) {
        const cell = cells.get(key);
        if (cell) cells.set(key, { ...cell, over: conflicts.value[key] ?? null });
        delete conflicts.value[key];
      }
      await Promise.all(keys.map(run));
    },
    /** Drops the product's typed prices that wait for a choice, so its cells show what is stored now. */
    takeTheirs(productId: string): void {
      conflicted(productId).forEach(discard);
      // The stored price may have changed again since the two were compared.
      void catalogueApi.getProduct(productId).then((current) => current.ok && adopt(current.value));
    },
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
    /** Whether a cell takes no typing: its price is being saved or waits for an answer. */
    isLocked: (row: ProductSummary, band: QuantityBand) =>
      saving.value.has(keyOf(row.id, band)) || isAsked(keyOf(row.id, band)),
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
    typed: () => typedIn(() => true),
  };
}

/** Defines the sheet its page and its companions work with. */
export type PriceSheetControls = ReturnType<typeof usePriceSheet>;
