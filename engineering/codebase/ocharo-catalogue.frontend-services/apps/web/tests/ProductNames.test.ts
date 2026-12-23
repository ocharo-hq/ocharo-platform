import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveConfirmation } from '../src/application/common/UseFeedback';
import type { ProductDocument, ProductSummary } from '../src/domain/catalogue/CatalogueModels';
import { catalogueApi } from '../src/integration/catalogue';
import CollectionsPage from '../src/presentation/catalogue/CollectionsPage.vue';
import CopyPage from '../src/presentation/catalogue/CopyPage.vue';
import PricingPage from '../src/presentation/catalogue/PricingPage.vue';
import StockPage from '../src/presentation/catalogue/StockPage.vue';
import { storedCollection } from './helpers/Collections';
import { button, closeProducts, ok, openProducts, refused, savedProduct, summary } from './helpers/ProductsHost';
import { openPage } from './helpers/SheetPages';

let sheet: VueWrapper | undefined;

/** Leaves `document` with a name in English only, or in French only. */
function namedOnly(document: ProductDocument, language: 'en' | 'fr') {
  document.locales.uz.name = null;
  document.locales.ru.name = null;
  document.locales.uz.status = document.locales.ru.status = 'draft';
  if (language === 'en') delete document.locales.additional;
  else {
    document.locales.en.name = null;
    document.locales.en.status = 'draft';
  }
}
const englishOnly = (id: string): ProductSummary => ({ ...summary(id), nameUz: null, nameRu: null, nameEn: 'Vest' });
const uzbekOnly = (id: string): ProductSummary => ({ ...summary(id), nameUz: 'Kamzul', nameRu: null, nameEn: null });

beforeEach(() => {
  vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ok([englishOnly('nimcha-v01'), uzbekOnly('nimcha-v02')]));
  vi.spyOn(catalogueApi, 'listCollections').mockResolvedValue(ok([{ ...storedCollection(4) }]));
  vi.spyOn(catalogueApi, 'revisions').mockResolvedValue(ok([]));
});
afterEach(() => {
  resolveConfirmation(false);
  closeProducts();
  sheet?.unmount();
  sheet = undefined;
});

describe('an active product named in one language only', () => {
  it.each([
    { language: 'en' as const, name: 'Waistcoat' },
    { language: 'fr' as const, name: 'Gilet' },
  ])('is saved from the editor and called by its $language name', async ({ language, name }) => {
    vi.spyOn(catalogueApi, 'getProduct').mockResolvedValue(
      ok(savedProduct(3, (document) => namedOnly(document, language))),
    );
    const update = vi
      .spyOn(catalogueApi, 'updateProduct')
      .mockResolvedValue(ok(savedProduct(4, (document) => namedOnly(document, language))));
    const { wrapper } = await openProducts('/products/nimcha-v01');
    expect(wrapper.get('.catalogue-product-body h1').text()).toContain(name);
    await wrapper.get('#notes').setValue('changed');
    await button(wrapper, 'Save')!.trigger('click');
    await flushPromises();
    expect(update).toHaveBeenCalledOnce();
    expect(update.mock.calls[0]![1]).toMatchObject({ status: 'active', notes: 'changed' });
  });

  it('is refused without any name', async () => {
    vi.spyOn(catalogueApi, 'getProduct').mockResolvedValue(
      ok(savedProduct(3, (document) => namedOnly(document, 'en'))),
    );
    const update = vi.spyOn(catalogueApi, 'updateProduct');
    const { wrapper } = await openProducts('/products/nimcha-v01');
    await wrapper.get('[aria-labelledby="copy-heading"] input:not([type="checkbox"])').setValue('');
    await button(wrapper, 'Save')!.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('An active product needs a name.');
    expect(update).not.toHaveBeenCalled();
  });
});

describe('the name a product goes by where its usual language has none', () => {
  it('stands on its card in the list', async () => {
    const { wrapper } = await openProducts('/');
    expect(wrapper.get('a[href="/products/nimcha-v01"]').text()).toContain('Vest');
    expect(wrapper.get('a[href="/products/nimcha-v02"]').text()).toContain('Kamzul');
  });

  it('stands on the price and the copy sheet', async () => {
    sheet = (await openPage(PricingPage)).wrapper;
    expect(sheet.get('a[href="/products/nimcha-v01"]').text()).toContain('Vest');
    sheet.unmount();

    const { document, revision } = savedProduct(3, (stored) => namedOnly(stored, 'en'));
    const { id, garmentType, status, locales } = document;
    vi.spyOn(catalogueApi, 'copyRows').mockResolvedValue(
      ok([{ id, garmentType, status, revision, previewUrl: null, locales }]),
    );
    sheet = (await openPage(CopyPage)).wrapper;
    expect(sheet.get('a[href="/products/nimcha-v01"]').text()).toContain('Waistcoat');
  });

  it('stands on the stock sheet, before and after a save', async () => {
    const row = {
      ...{ id: 'nimcha-v01', garmentType: 'nimcha', status: 'active' as const, revision: 3, previewUrl: null },
      ...{ nameUz: null, nameRu: null, nameEn: 'Vest' },
      ...{ sizes: ['S'], stock: { S: 1 }, madeToOrder: false, availability: 'in-stock' as const },
    };
    vi.spyOn(catalogueApi, 'stockRows').mockResolvedValue(ok([row]));
    sheet = (await openPage(StockPage)).wrapper;
    expect(sheet.get('a[href="/products/nimcha-v01"]').text()).toContain('Vest');

    // The row of a product read on its own carries the same names.
    vi.spyOn(catalogueApi, 'saveStock').mockResolvedValue(refused(409));
    vi.spyOn(catalogueApi, 'getProduct').mockResolvedValue(
      ok(
        savedProduct(4, (stored) => {
          Object.assign(stored, { sizes: ['S'], stock: { S: 5 } });
          namedOnly(stored, 'en');
        }),
      ),
    );
    await sheet.get('input[aria-label="Quantity for nimcha-v01, size S"]').setValue('2');
    await button(sheet, 'Save')!.trigger('click');
    await flushPromises();
    expect(sheet.text()).toContain('Theirs: 5');
    expect(sheet.get('a[href="/products/nimcha-v01"]').text()).toContain('Waistcoat');
  });

  it('stands in the collection’s picker and its order', async () => {
    sheet = (await openPage(CollectionsPage)).wrapper;
    await sheet.get('main li button, li button').trigger('click');
    await flushPromises();
    expect(sheet.text()).toContain('Vest');
    expect(sheet.html()).toContain('Kamzul — nimcha-v02');
  });
});
