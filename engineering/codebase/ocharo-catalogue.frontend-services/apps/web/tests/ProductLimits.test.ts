import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCatalogueStore } from '../src/application/catalogue';
import { resolveConfirmation } from '../src/application/common/UseFeedback';
import type { StockRow } from '../src/domain/catalogue/CatalogueModels';
import { catalogueApi } from '../src/integration/catalogue';
import StockPage from '../src/presentation/catalogue/StockPage.vue';
import { productFixture } from './NativeDesignFixture';
import { button, closeProducts, ok, openProducts, savedProduct, summary } from './helpers/ProductsHost';
import { openPage } from './helpers/SheetPages';

let sheet: VueWrapper | undefined;

beforeEach(() => {
  sessionStorage.clear();
  vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ok([summary('nimcha-v01')]));
  vi.spyOn(catalogueApi, 'listCollections').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'revisions').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'getProduct').mockResolvedValue(ok(savedProduct(3)));
});
afterEach(() => {
  resolveConfirmation(false);
  closeProducts();
  sheet?.unmount();
  sheet = undefined;
});

/** Opens the editor on a product with `count` images and as many questions. */
async function openFull(count: number) {
  vi.mocked(catalogueApi.getProduct).mockResolvedValue(
    ok(
      savedProduct(3, (document) => {
        const image = document.media[0]!;
        document.media = Array.from({ length: count }, (_, index) => ({ ...image, id: `image-${index}` }));
        document.issues = Array.from({ length: count }, (_, index) => ({
          id: `issue-${index}`,
          field: 'general',
          status: 'resolved',
          question: 'Asked?',
        }));
      }),
    ),
  );
  return (await openProducts('/products/nimcha-v01')).wrapper;
}
async function pick(wrapper: VueWrapper, names: string[]) {
  const input = wrapper.get<HTMLInputElement>('input[type="file"]');
  Object.defineProperty(input.element, 'files', {
    configurable: true,
    value: names.map((name) => new File(['x'], name, { type: 'image/png' })),
  });
  await input.trigger('change');
  await flushPromises();
}

describe('the limits the API sets on a product (review 10)', () => {
  it('names the highest price on both price fields', async () => {
    const { wrapper } = await openProducts('/products/nimcha-v01');
    const prices = wrapper.findAll('input[max="1000000000"]');
    expect(prices.map((input) => (input.element as HTMLInputElement).value)).toEqual(['150000', '100000']);
  });

  it('takes no question past 100', async () => {
    const wrapper = await openFull(100);
    expect(button(wrapper, 'Add question')!.attributes('disabled')).toBeDefined();
    expect(wrapper.text()).toContain('A product holds up to 100 questions.');
  });

  it('takes no image past 100, and names the files it leaves out', async () => {
    const upload = vi.spyOn(catalogueApi, 'uploadImage').mockResolvedValue(ok(productFixture()));
    const wrapper = await openFull(99);
    expect(wrapper.text()).not.toContain('A product holds up to 100 images.');
    await pick(wrapper, ['one.png', 'two.png', 'three.png']);
    expect(upload.mock.calls.map(([, file]) => file.name)).toEqual(['one.png']);
    expect(useCatalogueStore().error.value).toBe('A product holds up to 100 images. Not added: two.png, three.png.');
  });

  it('turns the image command off at 100', async () => {
    const wrapper = await openFull(100);
    expect(wrapper.text()).toContain('A product holds up to 100 images.');
    const images = wrapper.get('[aria-labelledby="images-heading"]');
    const add = images.findAll('button').find((candidate) => candidate.text() === 'Add')!;
    expect(add.attributes('disabled')).toBeDefined();
  });
});

describe('the stock sheet’s limit per size (review 10)', () => {
  const row: StockRow = {
    id: 'nimcha-v01',
    garmentType: 'nimcha',
    status: 'active',
    revision: 3,
    nameUz: 'Nimcha',
    nameRu: null,
    nameEn: null,
    previewUrl: null,
    sizes: ['S'],
    stock: { S: 1 },
    madeToOrder: false,
    availability: 'in-stock',
  };

  it('keeps a number over it typed with its reason, and sends nothing', async () => {
    vi.spyOn(catalogueApi, 'stockRows').mockResolvedValue(ok([row]));
    const save = vi.spyOn(catalogueApi, 'saveStock');
    sheet = (await openPage(StockPage)).wrapper;
    const size = sheet.get<HTMLInputElement>('input[aria-label="Quantity for nimcha-v01, size S"]');
    expect(size.attributes('max')).toBe('100000');
    await size.setValue('100001');
    await button(sheet, 'Save changes (1)')!.trigger('click');
    await flushPromises();
    expect(save).not.toHaveBeenCalled();
    expect(size.element.value).toBe('100001');
    expect(size.attributes('aria-invalid')).toBe('true');
    expect(sheet.text()).toContain('One size holds up to 100,000 pieces.');
  });
});
