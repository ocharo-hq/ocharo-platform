import { flushPromises } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmation, feedbackBus, resolveConfirmation } from '../src/application/common/UseFeedback';
import type { ProductDetail, ProductDocument } from '../src/domain/catalogue/CatalogueModels';
import { createDesignApi } from '../src/integration/design/DesignApi';
import { api, catalogueDocument } from './helpers/DesignerHost';
import { openScreen, type DesignerScreen } from './helpers/DesignerScreen';
import { httpOver } from './helpers/TestHttp';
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
/** Opens an English web catalogue whose preparation leaves `excluded` out, and prepares it. */
async function prepare(excluded: string[]) {
  const value = catalogueDocument();
  value.snapshot.catalogue!.outputs = { web: true, pdf: false };
  value.snapshot.catalogue!.web.pages = [
    { id: 'looks', title: 'Looks', layout: 'spread', isActive: true, productIds: ['nimcha-v01', ...excluded] },
  ];
  api.releases.mockResolvedValue(ResultExtensions.ok([]));
  screen = await openScreen(value, 'web', '', products);
  api.preparation.mockResolvedValue(
    ResultExtensions.ok({
      designRevision: 2,
      fingerprint: 'f'.repeat(64),
      pdfPageIds: [],
      excludedProductIds: excluded,
    }),
  );
  api.prepare.mockResolvedValue(
    ResultExtensions.ok({
      id: 'release-next',
      designId: value.id,
      designRevision: 2,
      slug: 'woven-days',
      locale: 'en',
      title: 'Woven days',
      createdAtUtc: '2026-12-20T09:00:00Z',
      pages: [],
    }),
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
    await prepare(['nimcha-v02', 'nimcha-v03', 'nimcha-v04']);
    expect(notice()).toBe('Prepared for review. Publish when ready. Products left out: 3.');
    expect(screen.page.get('.publication-excluded').text()).toContain(
      'Left out of this release, because they are not confirmed for English:',
    );
    expect(leftOut()).toEqual([
      'Ikat scarf (nimcha-v02): the English text is not confirmed',
      'Nimcha (nimcha-v03): not active, the English text is not confirmed, no active image',
      'Silk dress (nimcha-v04): an open question',
    ]);
    await screen.button('Publish catalogue').trigger('click');
    await flushPromises();
    expect(confirmation.value?.message).toContain('Products left out: 3.');
  });

  it('are named by their id when this designer does not know them, with the reason the API has', async () => {
    await prepare(['nimcha-v77', 'nimcha-v01']);
    expect(leftOut()).toEqual([
      'nimcha-v77: not confirmed for English',
      'Waistcoat (nimcha-v01): not confirmed for English',
    ]);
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
    await prepare(['nimcha-v05']);
    expect(leftOut()).toEqual(['سترة (nimcha-v05): the English text is not confirmed']);
  });

  it('are gone with the release they belong to', async () => {
    await prepare(['nimcha-v02']);
    await screen.enter('Name', 'Renamed');
    expect(leftOut()).toEqual([]);
  });

  it('say nothing when every product is in', async () => {
    await prepare([]);
    expect(notice()).toBe('Prepared for review. Publish when ready.');
    expect(screen.page.find('.publication-excluded').exists()).toBe(false);
  });
});

describe('the preparation answer', () => {
  it('is refused without the list of products left out', async () => {
    const answer = (data: unknown) =>
      createDesignApi(httpOver((async () => Response.json({ data })) as typeof globalThis.fetch)).preparation('design');
    const complete = { designRevision: 2, fingerprint: 'f', pdfPageIds: [], excludedProductIds: ['nimcha-v02'] };
    const read = await answer(complete);
    expect(read.ok && read.value.excludedProductIds).toEqual(['nimcha-v02']);
    expect((await answer({ ...complete, excludedProductIds: undefined })).ok).toBe(false);
  });
});
