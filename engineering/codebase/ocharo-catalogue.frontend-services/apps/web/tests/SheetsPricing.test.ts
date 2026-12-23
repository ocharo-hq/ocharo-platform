import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { confirmation, resolveConfirmation } from '../src/application/common/UseFeedback';
import { PriceCommitDelayMs } from '../src/application/catalogue/UsePriceSheet';
import type { ProductDetail, ProductSummary } from '../src/domain/catalogue/CatalogueModels';
import { catalogueApi } from '../src/integration/catalogue';
import PricingPage from '../src/presentation/catalogue/PricingPage.vue';
import { productFixture } from './NativeDesignFixture';
import { closesWithQuestion, deferred, openPage, refusal } from './helpers/SheetPages';

enableAutoUnmount(afterEach);
afterEach(() => {
  resolveConfirmation(false);
  vi.useRealTimers();
});

function summary(id: string): ProductSummary {
  return {
    id,
    garmentType: 'nimcha',
    variantCode: 'v01',
    status: 'active',
    sortOrder: 0,
    names: { uz: id },
    retailPrice: 150000,
    wholesalePrice: 100000,
    pricingStatus: 'confirmed',
    localesApproved: 3,
    openIssues: 0,
    mediaCount: 0,
    primaryImageUrl: null,
    primaryPreviewUrl: null,
    tags: [],
    revision: 3,
    updatedAt: '2026-01-01T00:00:00Z',
    availability: 'unknown',
    stockTotal: null,
  };
}

/** The product as stored after a save of its unit price. */
function priced(id: string, retail: number): ProductDetail {
  const detail = productFixture(id);
  detail.revision = 4;
  detail.document.pricing!.status = 'draft';
  detail.document.pricing!.tiers[0]!.unitPrice = retail;
  return detail;
}

const retail = (id: string) => `input[aria-label="Retail price for ${id}"]`;
const wholesale = (id: string) => `input[aria-label="Wholesale price for ${id}"]`;
const input = (wrapper: VueWrapper, selector: string) => wrapper.get<HTMLInputElement>(selector).element;

/** Lets a typed price's wait run out. */
async function wait() {
  await vi.advanceTimersByTimeAsync(PriceCommitDelayMs);
  await flushPromises();
}

async function openPrices() {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  return openPage(PricingPage);
}

beforeEach(() => {
  vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ResultExtensions.ok([summary('a'), summary('b')]));
  vi.spyOn(catalogueApi, 'getProduct').mockImplementation(async (id) => ResultExtensions.ok(productFixture(id)));
});

describe('price cells (CF-24, CO-04)', () => {
  it('disables only the saving cell, then shows the saved price without reading the list again', async () => {
    const answer = deferred<Awaited<ReturnType<typeof catalogueApi.updateProduct>>>();
    vi.spyOn(catalogueApi, 'updateProduct').mockReturnValue(answer.promise);
    const { wrapper } = await openPrices();
    await wrapper.get(retail('a')).setValue('200000');
    await wait();
    expect(input(wrapper, retail('a')).disabled).toBe(true);
    expect(input(wrapper, wholesale('a')).disabled).toBe(false);
    expect(input(wrapper, retail('b')).disabled).toBe(false);
    answer.resolve(ResultExtensions.ok(priced('a', 200000)));
    await flushPromises();
    expect(input(wrapper, retail('a')).disabled).toBe(false);
    expect(input(wrapper, retail('a')).value).toBe('200000');
    expect(wrapper.text()).toContain('200 000 UZS');
    expect(catalogueApi.listProducts).toHaveBeenCalledTimes(1);
  });

  it('saves a run of stepper clicks once', async () => {
    const update = vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(ResultExtensions.ok(priced('a', 153000)));
    const { wrapper } = await openPrices();
    const increment = wrapper
      .get(retail('a'))
      .element.parentElement!.querySelector<HTMLButtonElement>('button[aria-label="Increment"]')!;
    for (let click = 0; click < 3; click++) {
      increment.click();
      await flushPromises();
    }
    expect(update).not.toHaveBeenCalled();
    await wait();
    expect(update).toHaveBeenCalledOnce();
    expect(update.mock.calls[0]![1].pricing?.tiers[0]?.unitPrice).toBe(153000);
  });

  it('keeps the typed price, and offers it, when the answer does not say that it was saved', async () => {
    vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(refusal(500));
    const { wrapper } = await openPrices();
    await wrapper.get(retail('a')).setValue('200000');
    await wait();
    expect(input(wrapper, retail('a')).value).toBe('200000');
    expect(wrapper.text()).toContain('This tab kept prices that were not saved.');
  });

  it('shows the stored price again when the save is refused', async () => {
    vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(refusal(400));
    const { wrapper } = await openPrices();
    await wrapper.get(retail('a')).setValue('200000');
    await wait();
    expect(input(wrapper, retail('a')).value).toBe('150000');
  });

  it('shows the stored price again for an emptied cell and saves nothing', async () => {
    const update = vi.spyOn(catalogueApi, 'updateProduct');
    const { wrapper } = await openPrices();
    await wrapper.get(retail('a')).setValue('');
    await flushPromises();
    expect(input(wrapper, retail('a')).value).toBe('150000');
    await wait();
    expect(update).not.toHaveBeenCalled();
  });

  it('takes the two cells of one product in turn', async () => {
    const first = deferred<Awaited<ReturnType<typeof catalogueApi.updateProduct>>>();
    const update = vi
      .spyOn(catalogueApi, 'updateProduct')
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue(ResultExtensions.ok(priced('a', 200000)));
    const { wrapper } = await openPrices();
    await wrapper.get(retail('a')).setValue('200000');
    await wrapper.get(wholesale('a')).setValue('90000');
    await wait();
    expect(update).toHaveBeenCalledTimes(1);
    first.resolve(ResultExtensions.ok(priced('a', 200000)));
    await flushPromises();
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('saves a waiting price when the page is left, and asks before the tab closes on it', async () => {
    const update = vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(ResultExtensions.ok(priced('a', 200000)));
    const { wrapper, router } = await openPrices();
    await wrapper.get(retail('a')).setValue('200000');
    expect(closesWithQuestion()).toBe(true);
    await router.push('/elsewhere');
    await flushPromises();
    expect(confirmation.value).toBeNull();
    expect(router.currentRoute.value.path).toBe('/elsewhere');
    expect(update).toHaveBeenCalledOnce();
  });
});
