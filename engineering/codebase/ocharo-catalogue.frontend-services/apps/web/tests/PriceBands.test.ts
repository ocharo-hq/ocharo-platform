import { enableAutoUnmount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import { PriceCommitDelayMs } from '../src/application/catalogue/UsePriceSheet';
import { confirmation, resolveConfirmation } from '../src/application/common/UseFeedback';
import type { PriceTier, ProductDetail } from '../src/domain/catalogue/CatalogueModels';
import { catalogueApi } from '../src/integration/catalogue';
import PricingPage from '../src/presentation/catalogue/PricingPage.vue';
import { productFixture } from './NativeDesignFixture';
import { summary } from './helpers/ProductsHost';
import { openPage } from './helpers/SheetPages';

enableAutoUnmount(afterEach);
afterEach(() => {
  resolveConfirmation(false);
  vi.useRealTimers();
});

const ok = ResultExtensions.ok;
const bands = (retail: number, wholesale: number): PriceTier[] => [
  { minimumQuantity: 1, maximumQuantity: 9, unitPrice: retail },
  { minimumQuantity: 10, maximumQuantity: null, unitPrice: wholesale },
];
const oneBand = (price: number): PriceTier[] => [{ minimumQuantity: 1, maximumQuantity: null, unitPrice: price }];
const DerivedNote = 'Saved as 0 UZS unless you type a price.';

/** The stored product, which every save changes the way the API does. */
let stored: ProductDetail;
let update: MockInstance<typeof catalogueApi.updateProduct>;

/** Opens the sheet on one product with `tiers`, or none, listed as the API's summary lists them. */
async function openPrices(tiers: PriceTier[] | null) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  stored = productFixture('a');
  stored.document.pricing = tiers && { currency: 'UZS', status: 'confirmed', wording: null, tiers };
  const from = (quantity: number) => tiers?.find((tier) => tier.minimumQuantity === quantity)?.unitPrice ?? null;
  const row = { ...summary('a'), retailPrice: from(1), wholesalePrice: from(10) };
  vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ok([row]));
  return openPage(PricingPage);
}

const cell = (wrapper: VueWrapper, tier: 'Retail' | 'Wholesale') =>
  wrapper.get<HTMLInputElement>(`input[aria-label="${tier} price for a"]`);
const shown = (wrapper: VueWrapper) => [
  cell(wrapper, 'Retail').element.value,
  cell(wrapper, 'Wholesale').element.value,
];
/** Types without leaving the cell. */
async function type(wrapper: VueWrapper, tier: 'Retail' | 'Wholesale', value: string) {
  cell(wrapper, tier).element.value = value;
  await cell(wrapper, tier).trigger('input');
  await flushPromises();
}
async function leave(wrapper: VueWrapper, tier: 'Retail' | 'Wholesale') {
  await cell(wrapper, tier).trigger('change');
  await cell(wrapper, tier).trigger('blur');
}
async function wait() {
  await vi.advanceTimersByTimeAsync(PriceCommitDelayMs);
  await flushPromises();
}
const sent = () => update.mock.calls.map(([, input]) => input.pricing);

beforeEach(() => {
  vi.spyOn(catalogueApi, 'getProduct').mockImplementation(async () => ok(structuredClone(stored)));
  update = vi.spyOn(catalogueApi, 'updateProduct').mockImplementation(async (_id, input) => {
    stored = { ...stored, revision: stored.revision + 1, document: { ...stored.document, pricing: input.pricing } };
    return ok(structuredClone(stored));
  });
});

describe('pricing a product without both bands on the sheet (CF-24, review 3)', () => {
  it('prices an unpriced product in both bands and shows the derived one before it is saved', async () => {
    const { wrapper } = await openPrices(null);
    expect(shown(wrapper)).toEqual(['', '']);
    await type(wrapper, 'Retail', '120000');
    expect(shown(wrapper)).toEqual(['120000', '0']);
    expect(wrapper.text()).toContain(DerivedNote);
    await leave(wrapper, 'Retail');
    expect(update).not.toHaveBeenCalled();

    await wait();
    expect(sent()).toEqual([{ currency: 'UZS', status: 'draft', wording: null, tiers: bands(120000, 0) }]);
    expect(shown(wrapper)).toEqual(['120000', '0']);
    expect(wrapper.text()).not.toContain(DerivedNote);
  });

  it('keeps a typed 10+ price in its cell, though the 1-piece price is still 0', async () => {
    const { wrapper } = await openPrices(null);
    await type(wrapper, 'Wholesale', '110000');
    expect(shown(wrapper)).toEqual(['0', '110000']);
    await leave(wrapper, 'Wholesale');
    await wait();
    expect(sent()[0]?.tiers).toEqual(bands(0, 110000));
    expect(shown(wrapper)).toEqual(['0', '110000']);
  });

  it('reprices a one-band product in both bands', async () => {
    const { wrapper } = await openPrices(oneBand(90000));
    expect(shown(wrapper)).toEqual(['90000', '']);
    await type(wrapper, 'Retail', '95000');
    expect(shown(wrapper)).toEqual(['95000', '0']);
    await leave(wrapper, 'Retail');
    await wait();
    expect(sent()[0]?.tiers).toEqual(bands(95000, 0));
  });

  it('shows a 10+ price equal to the 1-piece price as the list sends it, and keeps it', async () => {
    const { wrapper } = await openPrices(bands(90000, 90000));
    expect(shown(wrapper)).toEqual(['90000', '90000']);
    await type(wrapper, 'Retail', '95000');
    expect(shown(wrapper)).toEqual(['95000', '90000']);
    expect(wrapper.text()).not.toContain(DerivedNote);
    expect(catalogueApi.getProduct).not.toHaveBeenCalled();
    await leave(wrapper, 'Retail');
    await wait();
    expect(sent()[0]?.tiers).toEqual(bands(95000, 90000));
  });

  it('takes the 10+ price of a one-band product when it equals the 1-piece price', async () => {
    const { wrapper } = await openPrices(oneBand(90000));
    await type(wrapper, 'Wholesale', '90000');
    await leave(wrapper, 'Wholesale');
    await wait();
    expect(sent()[0]?.tiers).toEqual(bands(90000, 90000));
    expect(shown(wrapper)).toEqual(['90000', '90000']);
  });

  it('waits while the other price is being typed, then saves the two together', async () => {
    const { wrapper } = await openPrices(null);
    await type(wrapper, 'Retail', '120000');
    await leave(wrapper, 'Retail');
    await type(wrapper, 'Wholesale', '11');
    await wait();
    expect(update).not.toHaveBeenCalled();
    await type(wrapper, 'Wholesale', '110000');
    await leave(wrapper, 'Wholesale');
    await wait();
    expect(sent().map((pricing) => pricing?.tiers)).toEqual([bands(120000, 110000)]);
  });
});

describe('a price the API would refuse (review 10)', () => {
  it('stays typed with its reason, is not sent, and is asked about before the page is left', async () => {
    const { wrapper, router } = await openPrices(bands(150000, 100000));
    expect(cell(wrapper, 'Retail').attributes('max')).toBe('1000000000');
    await type(wrapper, 'Retail', '2000000000');
    await leave(wrapper, 'Retail');
    await wait();
    expect(update).not.toHaveBeenCalled();
    expect(shown(wrapper)).toEqual(['2000000000', '100000']);
    expect(wrapper.get('tbody [role="alert"]').text()).toBe('Enter a whole price from 0 to 1 000 000 000 UZS.');

    await router.push('/elsewhere');
    await flushPromises();
    expect(confirmation.value).not.toBeNull();
    resolveConfirmation(false);
    await flushPromises();
    await type(wrapper, 'Retail', '200000');
    await leave(wrapper, 'Retail');
    await wait();
    expect(sent()[0]?.tiers).toEqual(bands(200000, 100000));
  });
});
