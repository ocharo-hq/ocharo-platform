import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProductNameExtensions } from '../src/domain/catalogue/ProductNameExtensions';
import { createCatalogueApi, catalogueApi } from '../src/integration/catalogue';
import CollectionsPage from '../src/presentation/catalogue/CollectionsPage.vue';
import PricingPage from '../src/presentation/catalogue/PricingPage.vue';
import StockPage from '../src/presentation/catalogue/StockPage.vue';
import { storedCollection } from './helpers/Collections';
import { button, closeProducts, ok, openProducts, summary } from './helpers/ProductsHost';
import { openPage } from './helpers/SheetPages';
import { httpOver } from './helpers/TestHttp';

const Arabic = 'معطف';
/** A product named in Arabic only, as the API's list carries it. */
const listed = () => ({ ...summary('abaya-v07'), names: { ar: Arabic }, primaryPreviewUrl: '/preview.webp' });
let sheet: VueWrapper | undefined;

beforeEach(() => {
  vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ok([listed()]));
});
afterEach(() => {
  closeProducts();
  sheet?.unmount();
  sheet = undefined;
});

describe('a product named in none of the core languages', () => {
  it('is named on its card and for its picture', async () => {
    const { wrapper } = await openProducts('/');
    expect(wrapper.get('li img').attributes('alt')).toBe(Arabic);
    expect(wrapper.get('li p').text()).toBe(Arabic);
  });

  it('is named on the price sheet', async () => {
    sheet = (await openPage(PricingPage)).wrapper;
    expect(sheet.get('a[href="/products/abaya-v07"]').text()).toContain(Arabic);
  });

  it('is named on the stock sheet', async () => {
    const { id, garmentType, status, revision, names } = listed();
    vi.spyOn(catalogueApi, 'stockRows').mockResolvedValue(
      ok([
        {
          ...{ id, garmentType, status, revision, names, previewUrl: null, sizes: ['S'], stock: null },
          ...{ madeToOrder: false, availability: 'unknown' as const },
        },
      ]),
    );
    sheet = (await openPage(StockPage)).wrapper;
    expect(sheet.get('a[href="/products/abaya-v07"]').text()).toContain(Arabic);
  });

  it('is named in a collection', async () => {
    vi.spyOn(catalogueApi, 'listCollections').mockResolvedValue(
      ok([storedCollection(1, { productIds: ['abaya-v07'] })]),
    );
    sheet = (await openPage(CollectionsPage)).wrapper;
    await sheet.get('li button').trigger('click');
    await flushPromises();
    expect(sheet.get('ol li').text()).toContain(Arabic);
    expect(button(sheet, 'Save')).toBeDefined();
  });
});

describe('names on the wire', () => {
  it('are taken as sent, and none stands for a product nobody named', async () => {
    const answer = { ...summary('abaya-v07'), names: { fr: 'Gilet' } };
    const { names, ...unnamed } = answer;
    const fetch = (async () => Response.json({ data: [answer, unnamed] })) as typeof globalThis.fetch;
    const read = await createCatalogueApi(httpOver(fetch)).listProducts({});
    expect(read.ok && read.value.map((row) => row.names)).toEqual([names, {}]);
  });

  it('stand in the chosen language, else in the first one the catalogue lists', () => {
    const names = { ar: Arabic, fr: 'Gilet', ru: 'Жилет' };
    expect(ProductNameExtensions.resolveListed({ names }, 'fr')).toBe('Gilet');
    expect(ProductNameExtensions.resolveListed({ names }, 'en')).toBe('Жилет');
    expect(ProductNameExtensions.resolveListed({ names: {} })).toBeNull();
  });
});
