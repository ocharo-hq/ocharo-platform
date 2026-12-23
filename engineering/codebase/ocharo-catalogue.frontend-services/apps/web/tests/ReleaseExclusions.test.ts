import { flushPromises } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmation, feedbackBus, resolveConfirmation } from '../src/application/common/UseFeedback';
import type { ProductDetail, ProductDocument } from '../src/domain/catalogue/CatalogueModels';
import { api, catalogueDocument } from './helpers/DesignerHost';
import { openScreen, type DesignerScreen } from './helpers/DesignerScreen';
import { preparedEdition } from './helpers/Releases';
import { productFixture } from './NativeDesignFixture';

vi.mock('../src/integration/design/DesignApi', async (original) => {
  const actual = await original<typeof import('../src/integration/design/DesignApi')>();
  return { ...actual, designApi: Object.fromEntries(Object.keys(actual.designApi).map((key) => [key, vi.fn()])) };
});

let screen: DesignerScreen;
let products: ProductDetail[] = [];

function product(id: string, write: (document: ProductDocument) => void = () => {}): ProductDetail {
  const value = productFixture(id);
  write(value.document);
  return value;
}
/** Opens an English web catalogue whose preparation leaves `excluded` out, each for its reason, and prepares it. */
async function prepare(excluded: Record<string, string>) {
  const value = catalogueDocument();
  value.snapshot.catalogue!.outputs = { web: true, pdf: false };
  value.snapshot.catalogue!.web.pages = [
    {
      id: 'looks',
      title: 'Looks',
      layout: 'spread',
      isActive: true,
      productIds: ['nimcha-v01', ...Object.keys(excluded)],
    },
  ];
  api.releases.mockResolvedValue(ResultExtensions.ok([]));
  screen = await openScreen(value, 'web', '', products);
  api.preparation.mockResolvedValue(
    ResultExtensions.ok({ designRevision: 2, fingerprint: 'f'.repeat(64), pdfPageIds: [] }),
  );
  api.prepare.mockResolvedValue(
    ResultExtensions.ok(
      preparedEdition({
        designId: value.id,
        excludedProducts: Object.entries(excluded).map(([id, reason]) => ({ id, reason })),
      }),
    ),
  );
  await screen.button('Prepare release').trigger('click');
  await flushPromises();
}
const leftOut = () => screen.page.findAll('.publication-excluded li').map((item) => item.text());
const notice = () => screen.page.get('[role="status"]').text();

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  feedbackBus.reset();
  products = [
    product('nimcha-v01'),
    product('nimcha-v02', (item) => (item.locales.en = { ...item.locales.en, status: 'draft', name: 'Ikat scarf' })),
    product('nimcha-v03', (item) => {
      item.locales.en.name = null;
      item.status = 'archived';
      item.media = [];
    }),
    product('nimcha-v04', (item) => {
      item.locales.en.name = 'Silk dress';
      item.issues = [{ id: 'question', field: 'fabric', status: 'open', question: 'Which silk?' }];
    }),
  ];
});
afterEach(() => {
  resolveConfirmation(false);
  screen.page.unmount();
});

describe('products a release leaves out', () => {
  it('are named with their reason before anything is published', async () => {
    await prepare({
      'nimcha-v02': 'language_not_approved',
      'nimcha-v03': 'not_active',
      'nimcha-v04': 'open_question',
      'nimcha-v01': 'no_active_image',
    });
    expect(notice()).toBe('Prepared for review. Publish when ready. Products left out: 4.');
    expect(screen.page.get('.publication-excluded').text()).toContain('Left out of the English edition:');
    expect(leftOut()).toEqual([
      'Ikat scarf (nimcha-v02): the English text is not confirmed',
      'Nimcha (nimcha-v03): not active',
      'Silk dress (nimcha-v04): an open question',
      'Waistcoat (nimcha-v01): no active image',
    ]);
    await screen.button('Publish catalogue').trigger('click');
    await flushPromises();
    expect(confirmation.value?.message).toContain('Products left out: 4.');
  });

  it('take the API’s reason over what this designer sees, and say so for a rule it does not know', async () => {
    await prepare({ 'nimcha-v77': 'not_active', 'nimcha-v01': 'a_rule_of_tomorrow' });
    expect(leftOut()).toEqual(['nimcha-v77: not active', 'Waistcoat (nimcha-v01): not confirmed for English']);
  });

  it('are named in whatever language has a name', async () => {
    products.push(
      product('nimcha-v05', (item) => {
        for (const code of ['uz', 'ru', 'en'] as const) item.locales[code] = { ...item.locales[code], name: null };
        item.locales.additional = {
          ar: { status: 'approved', name: 'سترة', fabric: null, decoration: null, description: null },
        };
      }),
    );
    await prepare({ 'nimcha-v05': 'language_not_approved' });
    expect(leftOut()).toEqual(['سترة (nimcha-v05): the English text is not confirmed']);
  });

  it('are gone with the release they belong to', async () => {
    await prepare({ 'nimcha-v02': 'language_not_approved' });
    await screen.enter('Name', 'Renamed');
    expect(leftOut()).toEqual([]);
  });

  it('say nothing when every product is in', async () => {
    await prepare({});
    expect(notice()).toBe('Prepared for review. Publish when ready.');
    expect(screen.page.find('.publication-excluded').exists()).toBe(false);
  });
});
