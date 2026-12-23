import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCatalogueStore } from '../src/application/catalogue';
import type { PublicCatalogue, PublicPricing } from '../src/domain/catalogue/CatalogueModels';
import { catalogueApi } from '../src/integration/catalogue';
import PrintPage from '../src/presentation/catalogue/PrintPage.vue';
import { ok, refused } from './helpers/ProductsHost';
import { button, openPage } from './helpers/SheetPages';

const store = useCatalogueStore();
let page: VueWrapper;

function feed(...prices: (PublicPricing | null)[]): PublicCatalogue {
  return {
    ...{ brand: 'Ocharo', currency: 'UZS', locale: 'uz', generatedAt: '2026-12-20T09:00:00Z', priceNote: null },
    ...{
      garmentTypes: [],
      collections: [],
      release: { id: 'r2', publishedAtUtc: '2026-12-20T09:00:00Z', isWithdrawn: false },
    },
    products: prices.map((pricing, index) => ({
      ...{ id: `nimcha-v0${index + 1}`, garmentType: 'nimcha', garmentName: 'Nimcha', variantCode: 'v01' },
      ...{ name: 'Nimcha', fabric: null, decoration: null, description: null, localeStatus: 'approved' as const },
      ...{ sizes: ['S'], pricing, images: [], tags: [], availability: 'unknown' as const, availableSizes: null },
    })),
  };
}
async function openOrderSheet(answer: Awaited<ReturnType<typeof catalogueApi.publicCatalogue>>) {
  vi.spyOn(catalogueApi, 'publicCatalogue').mockResolvedValue(answer);
  page = (await openPage(PrintPage)).wrapper;
  await button(page, 'Order sheet').trigger('click');
  await flushPromises();
}
const cells = () =>
  page.findAll('tbody tr').map((row) =>
    row
      .findAll('td')
      .slice(1, 3)
      .map((cell) => cell.text().replace(/\s+/g, ' ')),
  );

beforeEach(() => {
  store.error.value = null;
});
afterEach(() => page.unmount());

describe('a product on the order sheet', () => {
  it('goes by its name, and its id apart from it', async () => {
    await openOrderSheet(ok(feed(null)));
    expect(page.get('tbody td').text()).toBe('Nimcha nimcha-v01');
  });
});

describe('prices on the order sheet', () => {
  it('names the wholesale price from ten pieces on, however many ranges there are', async () => {
    const money = { currency: 'UZS', status: 'confirmed' as const, wording: null };
    await openOrderSheet(
      ok(
        feed(
          {
            ...{ ...money, retail: 250_000, wholesale: 200_000 },
            tiers: [
              { minimumQuantity: 1, maximumQuantity: 9, unitPrice: 250_000 },
              { minimumQuantity: 10, maximumQuantity: 49, unitPrice: 200_000 },
              { minimumQuantity: 50, maximumQuantity: null, unitPrice: 180_000 },
            ],
          },
          // Only one of the two is set: the feed leaves the other out.
          {
            ...{ ...money, wholesale: 190_000 },
            tiers: [{ minimumQuantity: 10, maximumQuantity: null, unitPrice: 190_000 }],
          },
          {
            ...{ ...money, retail: 150_000, wholesale: null },
            tiers: [{ minimumQuantity: 1, maximumQuantity: 9, unitPrice: 150_000 }],
          },
          null,
        ),
      ),
    );
    expect(cells()).toEqual([
      ['250 000 so‘m', '200 000 so‘m 10+'],
      ['—', '190 000 so‘m 10+'],
      ['150 000 so‘m', '—'],
      ['—', '—'],
    ]);
  });
});

describe('a feed with nothing in it', () => {
  it('leads to the releases before the first one, and calls it no error', async () => {
    await openOrderSheet(refused(503, { status: 503, reason: 'no_product_release' }));
    expect(page.text()).toContain('Nothing is published yet. The sheet prints what a release made public.');
    expect(page.get('a[href="/releases"]').text()).toBe('Open releases');
    expect(store.error.value).toBeNull();
    expect(button(page, 'Print').attributes('disabled')).toBeDefined();
  });

  it('says that no product is public after a withdrawal', async () => {
    const empty = feed();
    await openOrderSheet(ok({ ...empty, release: { ...empty.release, isWithdrawn: true } }));
    expect(page.text()).toContain('No product is public now.');
    expect(page.find('a[href="/releases"]').exists()).toBe(true);
  });

  it('names the language when the live release has no product in it', async () => {
    await openOrderSheet(ok(feed()));
    expect(page.text()).toContain('The live release has no product in Uzbek.');
    expect(page.text()).not.toContain('No product is public now.');
    expect(button(page, 'Print').attributes('disabled')).toBeDefined();
  });

  it('still reports any other failure', async () => {
    await openOrderSheet(refused(503, { status: 503 }));
    expect(page.text()).toContain('Content unavailable');
    expect(store.error.value).toBe('The catalogue service returned error 503.');
  });
});
