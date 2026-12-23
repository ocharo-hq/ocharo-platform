import { flushPromises } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { feedbackBus } from '../src/application/common/UseFeedback';
import type { ProductDetail } from '../src/domain/catalogue/CatalogueModels';
import { api, catalogueDocument } from './helpers/DesignerHost';
import { stubDesignCanvas } from './helpers/DesignCanvasStub';
import { openScreen, type DesignerScreen } from './helpers/DesignerScreen';
import { productFixture } from './NativeDesignFixture';

vi.mock('../src/integration/design/DesignApi', async (original) => {
  const actual = await original<typeof import('../src/integration/design/DesignApi')>();
  return { ...actual, designApi: Object.fromEntries(Object.keys(actual.designApi).map((key) => [key, vi.fn()])) };
});

const Arabic = 'سترة';
let screen: DesignerScreen;

/** A product whose only name is Arabic; the catalogue of these tests is English. */
function arabicOnly(): ProductDetail {
  const value = productFixture('nimcha-v02');
  const { locales } = value.document;
  for (const code of ['uz', 'ru', 'en'] as const) locales[code] = { ...locales[code], status: 'draft', name: null };
  locales.additional = {
    ar: { status: 'approved', name: Arabic, fabric: null, decoration: null, description: null },
  };
  return value;
}
async function open(mode: 'web' | 'pdf', productIds: string[] = []) {
  const value = catalogueDocument();
  value.snapshot.catalogue!.outputs = { web: mode === 'web', pdf: mode === 'pdf' };
  value.snapshot.catalogue!.web.pages = [{ id: 'looks', title: 'Looks', layout: 'grid', isActive: true, productIds }];
  screen = await openScreen(value, mode, '', [productFixture(), arabicOnly()]);
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  feedbackBus.reset();
  stubDesignCanvas();
  api.releases.mockResolvedValue(ResultExtensions.ok([]));
});
afterEach(() => screen.page.unmount());

describe('a product named in another language than its catalogue (review 5)', () => {
  it('goes by that name in the web page’s picker and order, beside its id there', async () => {
    await open('web', ['nimcha-v02', 'nimcha-v01', 'nimcha-v77']);
    expect(screen.page.findAll('label').map((item) => item.text())).toContainEqual(expect.stringContaining(Arabic));
    const order = screen.page.findAll('.product-order li').map((item) => item.get('span').text().replace(/\s+/g, ' '));
    expect(order).toEqual([`${Arabic} nimcha-v02`, 'Waistcoat nimcha-v01', 'nimcha-v77']);
  });

  it('goes by that name in the PDF designer’s picker and as its new page’s title', async () => {
    await open('pdf');
    const picker = screen.page.findAll<HTMLSelectElement>('select').find((item) => item.text().includes(Arabic))!;
    expect(picker).toBeDefined();
    await picker.setValue('nimcha-v02');
    await screen.button('+ Add product page').trigger('click');
    await flushPromises();
    expect(screen.page.findAll('.page-name').map((item) => item.text())).toContainEqual(
      expect.stringContaining(Arabic),
    );
  });
});
