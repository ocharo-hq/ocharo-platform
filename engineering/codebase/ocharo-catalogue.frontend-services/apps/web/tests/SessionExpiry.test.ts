import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveConfirmation } from '../src/application/common/UseFeedback';
import type { CatalogueSettings } from '../src/domain/catalogue/CatalogueModels';
import { catalogueApi } from '../src/integration/catalogue';
import { designApi } from '../src/integration/design/DesignApi';
import { productReleaseApi } from '../src/integration/releases/ProductReleaseApi';
import '../src/presentation/design/CatalogueGalleryPage.vue';
import { documentFixture, productFixture } from './NativeDesignFixture';
import { mountCatalogue, SelectStub } from './helpers/CatalogueApp';
import { storedCollection } from './helpers/Collections';
import { OtherUser, OwnerUser, publishSession } from './helpers/IdentitySessions';
import { summary } from './helpers/ProductsHost';
import { productRelease, releaseChanges, releasePages } from './helpers/Releases';

let wrapper: VueWrapper;
const ok = ResultExtensions.ok;
const envelope = (revision: number, change: Partial<CatalogueSettings> = {}) =>
  ok({
    settings: {
      brandName: 'Ocharo',
      currency: 'UZS',
      priceNote: null,
      sizePreset: ['S', 'M'],
      contactLines: [],
      garmentTypes: [],
      ...change,
    },
    revision,
    sourceRoot: null,
    savedBy: null,
  });

async function open(path: string) {
  wrapper = (await mountCatalogue(path, { stubs: { CatalogueSelect: SelectStub } })).wrapper;
  await flushPromises();
}
async function signIn(user: typeof OwnerUser | null) {
  publishSession(user);
  await flushPromises();
}
const field = (selector: string) => document.querySelector<HTMLInputElement>(selector);
async function type(selector: string, value: string) {
  const input = field(selector)!;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await flushPromises();
}
async function press(text: string, within: ParentNode = document) {
  const found = [...within.querySelectorAll('button')].find((button) => button.textContent?.trim() === text);
  if (!found) throw new Error(`No button “${text}”.`);
  found.click();
  await flushPromises();
}

beforeEach(() => {
  sessionStorage.clear();
  vi.mocked(catalogueApi.getSettings).mockResolvedValue(envelope(7));
  vi.spyOn(catalogueApi, 'getProduct').mockImplementation(async (id) => ok(productFixture(id)));
  vi.spyOn(catalogueApi, 'revisions').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ok([summary('nimcha-v01')]));
  vi.spyOn(catalogueApi, 'listCollections').mockResolvedValue(ok([storedCollection(4)]));
});
afterEach(() => {
  resolveConfirmation(false);
  wrapper.unmount();
  window.history.replaceState(null, '', '/');
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('the settings form in a session that ended (review 1)', () => {
  it('keeps what was typed until the person is back, and saves it over the revision it began from', async () => {
    await open('/settings');
    await type('#brand', 'Typed brand');
    await signIn(null);
    expect(field('#brand')?.value).toBe('Typed brand');

    await signIn(OwnerUser);
    expect(field('#brand')?.value).toBe('Typed brand');
    const save = vi.spyOn(catalogueApi, 'saveSettings').mockResolvedValue(envelope(8, { brandName: 'Typed brand' }));
    await press('Save');
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ brandName: 'Typed brand' }), 7);
  });

  it('offers the choice when the settings changed meanwhile', async () => {
    await open('/settings');
    await type('#brand', 'Typed brand');
    await signIn(null);
    vi.mocked(catalogueApi.getSettings).mockResolvedValue(envelope(8, { brandName: 'Theirs' }));
    await signIn(OwnerUser);
    expect(field('#brand')?.value).toBe('Typed brand');
    expect(document.body.textContent).toContain('Theirs: Theirs');
  });

  it('shows another person the stored settings', async () => {
    await open('/settings');
    await type('#brand', 'Typed brand');
    await signIn(null);
    await signIn(OtherUser);
    expect(field('#brand')?.value).toBe('Ocharo');
  });
});

describe('the way back to a session over an open dialog (review 8)', () => {
  const dialog = () => document.querySelector('[role="dialog"]')!;
  const signInLink = () => dialog().querySelector<HTMLAnchorElement>('a[target="_blank"]');

  it('is inside the product editor, and the edits stay there', async () => {
    window.history.replaceState(null, '', '/products/nimcha-v01');
    await open('/products/nimcha-v01');
    expect(signInLink()).toBeNull();
    await type('#design', 'family-a');
    await signIn(null);
    expect(signInLink()?.textContent).toBe('Sign in to Ocharo');
    expect(signInLink()?.getAttribute('href')).toContain('returnUrl=%2Fproducts%2Fnimcha-v01');
    expect(field('#design')?.value).toBe('family-a');

    // The answer of the session route signs the same person in again.
    await press('Check connection', dialog());
    expect(signInLink()).toBeNull();
    expect(field('#design')?.value).toBe('family-a');
    const save = vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(ok(productFixture()));
    await press('Save', dialog());
    expect(save.mock.calls[0]![1].designId).toBe('family-a');
  });

  it('is inside the return of an older release, and the note stays there', async () => {
    const live = productRelease(2);
    vi.spyOn(productReleaseApi, 'list').mockImplementation(releasePages([live, productRelease(1, { isLive: false })]));
    const waiting = releaseChanges({ liveRelease: live, hasChanges: true });
    vi.mocked(productReleaseApi.changes).mockResolvedValue(ok(waiting));
    vi.spyOn(productReleaseApi, 'returnChanges').mockResolvedValue(ok(waiting));
    await open('/releases');
    document.querySelector<HTMLButtonElement>('.release-history button')!.click();
    await flushPromises();
    await type('.release-return textarea', 'The new prices were wrong');
    await signIn(null);
    expect(signInLink()?.textContent).toBe('Sign in to Ocharo');
    await press('Check connection', dialog());
    expect(signInLink()).toBeNull();
    expect(dialog().querySelector('textarea')?.value).toBe('The new prices were wrong');
  });

  it('is inside the collection form', async () => {
    await open('/collections');
    document.querySelector<HTMLButtonElement>('main li button')!.click();
    await flushPromises();
    await type('#c-uz', 'Kuzgi');
    await signIn(null);
    expect(signInLink()?.textContent).toBe('Sign in to Ocharo');
    expect(field('#c-uz')?.value).toBe('Kuzgi');
  });

  it('is inside the catalogue settings, and what was typed is saved after it', async () => {
    const { snapshot, ...listed } = documentFixture();
    vi.spyOn(designApi, 'list').mockResolvedValue(ok([{ ...listed, locale: snapshot.locale }]));
    vi.spyOn(designApi, 'get').mockResolvedValue(ok(documentFixture()));
    await open('/catalogues');
    await press('Settings', document.querySelector('.catalogue-grid')!);
    const name = '.catalogue-settings-modal input[maxlength="160"]';
    expect(signInLink()).toBeNull();
    await type(name, 'Typed name');
    await signIn(null);
    expect(signInLink()?.textContent).toBe('Sign in to Ocharo');
    expect(signInLink()?.closest('fieldset')).toBeNull();
    expect(field(name)?.value).toBe('Typed name');

    await press('Check connection', dialog());
    expect(signInLink()).toBeNull();
    const save = vi.spyOn(designApi, 'save').mockResolvedValue(ok({ ...documentFixture(), title: 'Typed name' }));
    await press('Save catalogue', dialog());
    expect(save.mock.calls[0]![1]).toBe('Typed name');
  });
});
