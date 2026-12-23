import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { PriceCommitDelayMs } from '../src/application/catalogue/UsePriceSheet';
import { resolveConfirmation } from '../src/application/common/UseFeedback';
import type { CatalogueSettings, ProductDetail, ProductLocale } from '../src/domain/catalogue/CatalogueModels';
import { catalogueApi } from '../src/integration/catalogue';
import { designApi } from '../src/integration/design/DesignApi';
import '../src/presentation/design/CatalogueGalleryPage.vue';
import { mountCatalogue, SelectStub } from './helpers/CatalogueApp';
import { storedCollection } from './helpers/Collections';
import { OtherUser, OwnerUser, publishSession } from './helpers/IdentitySessions';
import { savedProduct, summary } from './helpers/ProductsHost';
import { stale } from './helpers/SheetPages';
import { documentFixture, productFixture } from './NativeDesignFixture';

/** One page that keeps work: how it is opened, what is typed there, and what the server holds at each revision. */
interface KeptPage {
  readonly name: string;
  readonly path: string;
  /** The buttons that lead to the field. */
  readonly open?: () => HTMLElement | null | undefined;
  readonly field: string;
  readonly typed: string;
  /** What the choice says of the colleague's change. */
  readonly choice: string;
  /** Has the server hold revision 3, or 7 with a colleague's two changes: the field typed in and another one. */
  readonly serve: (revision: 3 | 7) => void;
  /** The write the page sends. */
  readonly write: () => Mock;
  /** What Keep mine sends: the newest revision, the typed value and the colleague's other change. */
  readonly kept: (call: unknown[]) => unknown;
  readonly expected: unknown;
}

const ok = ResultExtensions.ok;
const settings: CatalogueSettings = {
  ...{ brandName: 'Ocharo', currency: 'UZS', priceNote: null },
  ...{ sizePreset: ['S', 'M'], contactLines: [], garmentTypes: [] },
};
const envelope = (revision: number, change: Partial<CatalogueSettings> = {}) =>
  ok({ settings: { ...settings, ...change }, revision, sourceRoot: null, savedBy: null });
const stockRow = (revision: number, stock: Record<string, number>) => ({
  ...{ id: 'nimcha-v01', garmentType: 'nimcha', status: 'active' as const, revision, names: { uz: 'Nimcha' } },
  ...{ previewUrl: null, sizes: ['S', 'M'], stock, madeToOrder: false, availability: 'in-stock' as const },
});
const copyRow = (revision: number, uz: string, en: string) => {
  const text = (name: string): ProductLocale => ({
    ...{ status: 'approved', name, fabric: null, decoration: null, description: null },
  });
  return {
    ...{ id: 'nimcha-v01', garmentType: 'nimcha', status: 'draft' as const, revision, previewUrl: null },
    locales: { uz: text(uz), ru: text('Жилет'), en: text(en) },
  };
};
const priced = (revision: number, retail: number, wholesale: number): ProductDetail =>
  savedProduct(revision, ({ pricing }) => {
    pricing!.tiers[0]!.unitPrice = retail;
    pricing!.tiers[1]!.unitPrice = wholesale;
  });

const pages: KeptPage[] = [
  {
    name: 'prices',
    path: '/pricing',
    field: 'input[aria-label="Retail price for nimcha-v01"]',
    typed: '200000',
    choice: 'Theirs: 175 000 UZS',
    serve(revision) {
      const [retail, wholesale] = revision === 3 ? [150000, 100000] : [175000, 90000];
      vi.mocked(catalogueApi.listProducts).mockResolvedValue(
        ok([{ ...summary('nimcha-v01', retail), wholesalePrice: wholesale, revision }]),
      );
      vi.mocked(catalogueApi.getProduct).mockImplementation(async () => ok(priced(revision, retail, wholesale)));
    },
    write: () => vi.mocked(catalogueApi.updateProduct),
    kept: ([, input]) => {
      const { expectedRevision, pricing } = input as {
        expectedRevision: number;
        pricing: ProductDetail['document']['pricing'];
      };
      return [expectedRevision, ...pricing!.tiers.map(({ unitPrice }) => unitPrice)];
    },
    expected: [7, 200000, 90000],
  },
  {
    name: 'stock',
    path: '/stock',
    field: 'input[aria-label="Quantity for nimcha-v01, size S"]',
    typed: '9',
    choice: 'Theirs: 1',
    serve: (revision) =>
      vi
        .mocked(catalogueApi.stockRows)
        .mockResolvedValue(ok([stockRow(revision, revision === 3 ? { S: 4, M: 6 } : { S: 1, M: 2 })])),
    write: () => vi.mocked(catalogueApi.saveStock),
    kept: ([, revision, stock]) => [revision, stock],
    expected: [7, { S: 9, M: 2 }],
  },
  {
    name: 'texts',
    path: '/copy',
    field: 'input[aria-label="nimcha-v01 Uzbek"]',
    typed: 'Yangi nimcha',
    choice: 'Theirs: Boshqa nimcha',
    serve: (revision) =>
      vi
        .mocked(catalogueApi.copyRows)
        .mockResolvedValue(
          ok([revision === 3 ? copyRow(3, 'Nimcha', 'Waistcoat') : copyRow(7, 'Boshqa nimcha', 'Vest')]),
        ),
    write: () => vi.mocked(catalogueApi.saveCopy),
    kept: ([, revision, locales]) => {
      const { uz, en } = locales as Record<string, ProductLocale>;
      return [revision, uz!.name, en!.name];
    },
    expected: [7, 'Yangi nimcha', 'Vest'],
  },
  {
    name: 'a product',
    path: '/products/nimcha-v01',
    field: '#design',
    typed: 'family-mine',
    choice: 'Design family: changed by both',
    serve: (revision) =>
      vi.mocked(catalogueApi.getProduct).mockImplementation(async () =>
        ok(
          revision === 3
            ? productFixture()
            : savedProduct(7, (document) => {
                document.designId = 'family-theirs';
                document.sortOrder = 5;
              }),
        ),
      ),
    write: () => vi.mocked(catalogueApi.updateProduct),
    kept: ([, input]) => {
      const { expectedRevision, designId, sortOrder } = input as Record<string, unknown>;
      return [expectedRevision, designId, sortOrder];
    },
    expected: [7, 'family-mine', 5],
  },
  {
    name: 'a collection',
    path: '/collections',
    open: () => document.querySelector<HTMLElement>('main li button'),
    field: '#c-uz',
    typed: 'Kuzgi',
    choice: 'Theirs: Kuz 2026',
    serve: (revision) =>
      vi
        .mocked(catalogueApi.listCollections)
        .mockResolvedValue(
          ok([storedCollection(revision, revision === 3 ? {} : { names: { uz: 'Kuz 2026', ru: 'Осень', en: null } })]),
        ),
    write: () => vi.mocked(catalogueApi.saveCollection),
    kept: ([, input]) => {
      const { expectedRevision, names } = input as Record<string, unknown>;
      return [expectedRevision, names];
    },
    expected: [7, { uz: 'Kuzgi', ru: 'Осень', en: null }],
  },
  {
    name: 'the settings',
    path: '/settings',
    field: '#brand',
    typed: 'Typed brand',
    choice: 'Theirs: Theirs',
    serve: (revision) =>
      vi
        .mocked(catalogueApi.getSettings)
        .mockResolvedValue(envelope(revision, revision === 3 ? {} : { brandName: 'Theirs', priceNote: 'New' })),
    write: () => vi.mocked(catalogueApi.saveSettings),
    kept: ([sent, revision]) => [revision, sent],
    expected: [7, { ...settings, brandName: 'Typed brand', priceNote: 'New' }],
  },
  {
    name: 'the settings of a catalogue',
    path: '/catalogues',
    open: () => button('Settings', document.querySelector('.catalogue-grid')!),
    field: '.catalogue-settings-modal input[maxlength="160"]',
    typed: 'Typed name',
    choice: 'Theirs: Their name',
    serve(revision) {
      const held = { ...documentFixture(), revision, ...(revision === 7 ? { title: 'Their name' } : {}) };
      const { snapshot, ...listed } = held;
      vi.mocked(designApi.list).mockResolvedValue(ok([{ ...listed, locale: snapshot.locale }]));
      vi.mocked(designApi.get).mockImplementation(async () => ok(structuredClone(held)));
    },
    write: () => vi.mocked(designApi.save),
    kept: ([, title, , revision]) => [revision, title],
    expected: [7, 'Typed name'],
  },
];

let wrapper: VueWrapper | undefined;
const input = (selector: string) => document.querySelector<HTMLInputElement>(selector);
const text = () => document.body.textContent ?? '';
const button = (name: string, within: ParentNode = document) =>
  [...within.querySelectorAll('button')].find((item) => item.textContent?.trim() === name);
/** Lets what the page started end, a price's wait among it. */
async function settle() {
  await flushPromises();
  await vi.advanceTimersByTimeAsync(PriceCommitDelayMs);
  await flushPromises();
}
async function press(name: string) {
  const found = button(name);
  if (!found) throw new Error(`No button “${name}”.`);
  found.click();
  await settle();
}
async function signIn(user: typeof OwnerUser | null) {
  publishSession(user);
  await flushPromises();
}
/** Opens the page and types into its field, as somebody whose session is about to end. */
async function typeInto({ path, open, field, typed }: KeptPage) {
  wrapper = (await mountCatalogue(path, { stubs: { CatalogueSelect: SelectStub } })).wrapper;
  await flushPromises();
  open?.()!.click();
  await flushPromises();
  const target = input(field)!;
  target.value = typed;
  target.dispatchEvent(new Event('input', { bubbles: true }));
  await flushPromises();
}
/** Ends the session and has another person use the tab before the first one is back. */
async function returnAfterAnother() {
  for (const user of [null, OtherUser, OwnerUser]) await signIn(user);
  await settle();
}

beforeEach(() => {
  sessionStorage.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.mocked(catalogueApi.getSettings).mockResolvedValue(envelope(3));
  vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ok([summary('nimcha-v01')]));
  vi.spyOn(catalogueApi, 'listCollections').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'getProduct').mockImplementation(async () => ok(productFixture()));
  vi.spyOn(catalogueApi, 'revisions').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'stockRows').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'copyRows').mockResolvedValue(ok([]));
  vi.spyOn(designApi, 'list').mockResolvedValue(ok([]));
  vi.spyOn(designApi, 'get');
  // Every write is refused as the API refuses one over an older revision, until a test accepts it.
  for (const write of ['updateProduct', 'saveStock', 'saveCopy', 'saveCollection', 'saveSettings'] as const)
    vi.spyOn(catalogueApi, write).mockResolvedValue(stale());
  vi.spyOn(designApi, 'save').mockResolvedValue(stale());
});
afterEach(() => {
  resolveConfirmation(false);
  wrapper?.unmount();
  wrapper = undefined;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('work kept past a session is saved against the revision it was typed over', () => {
  it.each(pages)('$name: a colleague’s later change ends in the choice, also after a second end', async (page) => {
    page.serve(3);
    await typeInto(page);
    page.serve(7);
    for (const visit of ['first', 'second']) {
      await returnAfterAnother();
      await press('Restore changes');
      expect([visit, button('Keep mine') !== undefined, input(page.field)?.value]).toEqual([visit, true, page.typed]);
      expect(text()).toContain(page.choice);
      expect(page.write()).not.toHaveBeenCalled();
    }
    await press('Keep mine');
    expect(page.write()).toHaveBeenCalledOnce();
    expect(page.kept(page.write().mock.calls[0]!)).toEqual(page.expected);
  });

  it.each(pages)('$name: nothing is sent by itself when the same person signs in again', async (page) => {
    page.serve(3);
    await typeInto(page);
    await signIn(null);
    await settle();
    expect(input(page.field)?.value).toBe(page.typed);
    page.serve(7);
    await signIn(OwnerUser);
    await settle();
    expect(input(page.field)?.value).toBe(page.typed);
    expect(page.write()).not.toHaveBeenCalled();
  });
});
