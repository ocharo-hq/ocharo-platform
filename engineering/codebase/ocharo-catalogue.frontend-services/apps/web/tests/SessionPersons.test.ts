import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCatalogueStore } from '../src/application/catalogue';
import { confirmation, requestConfirmation, resolveConfirmation } from '../src/application/common/UseFeedback';
import type { ProductCopyRow, StockRow } from '../src/domain/catalogue/CatalogueModels';
import { catalogueApi } from '../src/integration/catalogue';
import { designApi } from '../src/integration/design/DesignApi';
import { documentFixture, productFixture, sourceFixture } from './NativeDesignFixture';
import { mountCatalogue, SelectStub } from './helpers/CatalogueApp';
import { OtherUser, OwnerUser, publishSession } from './helpers/IdentitySessions';
import { summary } from './helpers/ProductsHost';
import { deferred, refusal } from './helpers/SheetPages';

vi.mock('../src/integration/design/DesignApi', async (original) => {
  const actual = await original<typeof import('../src/integration/design/DesignApi')>();
  return { ...actual, designApi: Object.fromEntries(Object.keys(actual.designApi).map((key) => [key, vi.fn()])) };
});

let wrapper: VueWrapper;
const ok = ResultExtensions.ok;

function copyRow(id = 'nimcha-v01', name = 'Nimcha', revision = 3): ProductCopyRow {
  const { garmentType, status, locales } = productFixture(id).document;
  locales.uz.name = name;
  return { id, garmentType, status, revision, previewUrl: null, locales };
}
function stockRow(id = 'nimcha-v01', stock: StockRow['stock'] = { S: 4, M: 6 }, revision = 3): StockRow {
  const { garmentType, status, sizes } = productFixture(id).document;
  const names = { nameUz: 'Nimcha', nameRu: null, nameEn: null };
  const shared = { previewUrl: null, madeToOrder: false, availability: 'in-stock' as const };
  return { id, garmentType, status, revision, ...names, sizes, stock, ...shared };
}

async function open(path: string) {
  wrapper = (await mountCatalogue(path, { stubs: { CatalogueSelect: SelectStub } })).wrapper;
  await flushPromises();
}
async function signIn(user: typeof OwnerUser | null) {
  publishSession(user);
  await flushPromises();
}
/** The field in the page or in a dialog over it. */
function field(selector: string): HTMLInputElement {
  const found = document.querySelector<HTMLInputElement>(selector);
  if (!found) throw new Error(`No field ${selector}.`);
  return found;
}
async function type(selector: string, value: string) {
  const input = field(selector);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await flushPromises();
}
const buttons = () => [...document.querySelectorAll('button')].map((button) => button.textContent?.trim() ?? '');
async function press(text: string) {
  const found = [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === text);
  if (!found) throw new Error(`No button “${text}”.`);
  found.click();
  await flushPromises();
}

beforeEach(() => {
  sessionStorage.clear();
  useCatalogueStore().notice.value = null;
  vi.spyOn(catalogueApi, 'copyRows').mockImplementation(async () => ok([copyRow(), copyRow('nimcha-v02')]));
  vi.spyOn(catalogueApi, 'stockRows').mockImplementation(async () => ok([stockRow(), stockRow('nimcha-v02')]));
  vi.spyOn(catalogueApi, 'getProduct').mockImplementation(async (id) => ok(productFixture(id)));
  // A restored price is saved as its page closes.
  vi.spyOn(catalogueApi, 'updateProduct').mockImplementation(async (id) => ok(productFixture(id)));
  vi.spyOn(catalogueApi, 'revisions').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ok([summary('nimcha-v01')]));
  vi.spyOn(catalogueApi, 'listCollections').mockResolvedValue(ok([]));
  vi.mocked(designApi.get).mockImplementation(async () => ok(documentFixture()));
  vi.mocked(designApi.source).mockImplementation(async () => ok(sourceFixture()));
  vi.mocked(designApi.revisions).mockResolvedValue(ok([]));
  vi.mocked(designApi.releases).mockResolvedValue(ok([]));
});
afterEach(() => {
  resolveConfirmation(false);
  wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

const uz = 'input[aria-label="nimcha-v01 Uzbek"]';
const size = 'input[aria-label="Quantity for nimcha-v01, size S"]';
const price = 'input[aria-label="Retail price for nimcha-v01"]';
const pages = [
  { page: 'copy', path: '/copy', selector: uz, typed: 'Mening nomim', stored: 'Nimcha' },
  { page: 'stock', path: '/stock', selector: size, typed: '9', stored: '4' },
  { page: 'product', path: '/products/nimcha-v01', selector: '#design', typed: 'family-a', stored: '' },
  { page: 'settings', path: '/settings', selector: '#brand', typed: 'Mening brendim', stored: 'Ocharo' },
  { page: 'price', path: '/pricing', selector: price, typed: '200000', stored: '130000' },
];

describe('another person signing in in the same tab (CF-12, review 9)', () => {
  it.each(pages)(
    'sees none of the open $page edits, and is offered none',
    async ({ path, selector, typed, stored }) => {
      await open(path);
      await type(selector, typed);
      await signIn(null);
      expect(field(selector).value).toBe(typed);

      await signIn(OtherUser);
      expect(field(selector).value).toBe(stored);
      expect(field(selector).matches('fieldset[disabled] *, [disabled]')).toBe(false);
      expect(buttons()).not.toContain('Restore changes');
    },
  );

  it.each(pages)('leaves the $page edits to the first person’s return', async ({ path, selector, typed, stored }) => {
    await open(path);
    await type(selector, typed);
    await signIn(OtherUser);
    await signIn(OwnerUser);
    expect(field(selector).value).toBe(stored);
    // The page waits for the answer, so typing cannot overwrite the kept copy.
    expect(field(selector).matches('fieldset[disabled] *, [disabled]')).toBe(true);
    await press('Restore changes');
    expect(field(selector).value).toBe(typed);
    expect(buttons()).not.toContain('Restore changes');
  });

  it('sees the stored catalogue in the designer', async () => {
    await open(`/catalogues/${documentFixture().id}/web`);
    await type('input[maxlength="160"]', 'Typed title');
    await signIn(null);
    expect(field('input[maxlength="160"]').value).toBe('Typed title');
    await signIn(OtherUser);
    expect(field('input[maxlength="160"]').value).toBe('Woven days');
  });

  it('is another one in another organization too', async () => {
    await open('/copy');
    await type(uz, 'Mening nomim');
    await signIn({ ...OwnerUser, organization: { ...OwnerUser.organization!, id: 'another-organization' } });
    expect(field(uz).value).toBe('Nimcha');
    expect(buttons()).not.toContain('Restore changes');
  });

  it('answers no question and reads no notice the first person left', async () => {
    await open('/copy');
    useCatalogueStore().succeed('Saved copy for 1 products.');
    const answer = requestConfirmation('Discard unsaved changes?');
    await signIn(OtherUser);
    expect(await answer).toBe(false);
    expect(confirmation.value).toBeNull();
    expect(document.body.textContent).not.toContain('Saved copy for');
  });

  it('gets none of the first person’s waiting saves under their name', async () => {
    const first = deferred<Awaited<ReturnType<typeof catalogueApi.saveStock>>>();
    const save = vi.spyOn(catalogueApi, 'saveStock').mockReturnValue(first.promise);
    await open('/stock');
    await type(size, '9');
    await type('input[aria-label="Quantity for nimcha-v02, size S"]', '8');
    await press('Save changes (2)');
    await signIn(OtherUser);
    first.resolve(refusal(500));
    await flushPromises();
    expect(save).toHaveBeenCalledOnce();
  });

  it('gets no price the first person was still typing', async () => {
    await open('/pricing');
    await type(price, '200000');
    await signIn(OtherUser);
    expect(field(price).value).toBe('130000');
    expect(catalogueApi.updateProduct).not.toHaveBeenCalled();
  });
});

describe('a sheet’s kept edits', () => {
  /** Leaves an edit behind the way a reload does. */
  async function leaveEdits(path: string, selector: string, typed: string) {
    await open(path);
    await type(selector, typed);
    wrapper.unmount();
    document.body.innerHTML = '';
  }

  it('are dropped once the person discards them, or leaves the sheet by choice', async () => {
    await leaveEdits('/copy', uz, 'Mening nomim');
    await open('/copy');
    await press('Discard changes');
    expect(field(uz).value).toBe('Nimcha');
    expect(sessionStorage.length).toBe(0);
  });

  it('are not offered when the stored row already holds them', async () => {
    await leaveEdits('/copy', uz, 'Mening nomim');
    vi.mocked(catalogueApi.copyRows).mockResolvedValue(ok([copyRow('nimcha-v01', 'Mening nomim', 4)]));
    await open('/copy');
    expect(buttons()).not.toContain('Restore changes');
    expect(sessionStorage.length).toBe(0);
  });

  it('meet a newer stored row as a conflict, size by size', async () => {
    await leaveEdits('/stock', size, '9');
    vi.mocked(catalogueApi.stockRows).mockResolvedValue(ok([stockRow('nimcha-v01', { S: 3, M: 1 }, 4)]));
    const save = vi.spyOn(catalogueApi, 'saveStock').mockResolvedValue(ok(stockRow('nimcha-v01', { S: 9, M: 1 }, 5)));
    await open('/stock');
    await press('Restore changes');
    expect(document.body.textContent).toContain('Yours: 9');
    expect(document.body.textContent).toContain('Theirs: 3');
    await press('Keep mine');
    expect(save).toHaveBeenCalledWith('nimcha-v01', 4, { S: 9, M: 1 }, false);
  });
});
