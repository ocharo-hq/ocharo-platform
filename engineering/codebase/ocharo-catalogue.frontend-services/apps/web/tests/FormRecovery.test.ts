import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PriceCommitDelayMs } from '../src/application/catalogue/UsePriceSheet';
import { useCatalogueStore } from '../src/application/catalogue';
import { resolveConfirmation } from '../src/application/common/UseFeedback';
import type { CatalogueSettings } from '../src/domain/catalogue/CatalogueModels';
import type { DesignDocument } from '../src/domain/design/EditorModels';
import { catalogueApi } from '../src/integration/catalogue';
import { designApi } from '../src/integration/design/DesignApi';
import '../src/presentation/design/CatalogueGalleryPage.vue';
import { mountCatalogue, SelectStub } from './helpers/CatalogueApp';
import { storedCollection } from './helpers/Collections';
import { OtherUser, OwnerUser, publishSession } from './helpers/IdentitySessions';
import { summary } from './helpers/ProductsHost';
import { refusal, stale } from './helpers/SheetPages';
import { documentFixture, productFixture } from './NativeDesignFixture';

let wrapper: VueWrapper;
const ok = ResultExtensions.ok;
const defaults: CatalogueSettings = {
  brandName: 'Ocharo',
  currency: 'UZS',
  priceNote: null,
  sizePreset: ['S', 'M'],
  contactLines: [],
  garmentTypes: [],
};
const envelope = (revision: number, change: Partial<CatalogueSettings> = {}) =>
  ok({ settings: { ...defaults, ...change }, revision, sourceRoot: null, savedBy: null });

async function open(path: string) {
  wrapper = (await mountCatalogue(path, { stubs: { CatalogueSelect: SelectStub } })).wrapper;
  await flushPromises();
}
async function signIn(user: typeof OwnerUser | null) {
  publishSession(user);
  await flushPromises();
}
/** Has another person sign in at the tab, then the first one again. */
async function returnAfterAnother() {
  await signIn(null);
  await signIn(OtherUser);
  await signIn(OwnerUser);
}
const field = (selector: string) => document.querySelector<HTMLInputElement>(selector);
const text = () => document.body.textContent ?? '';
async function type(selector: string, value: string) {
  const input = field(selector)!;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await flushPromises();
}
const button = (name: string, within: ParentNode = document) =>
  [...within.querySelectorAll('button')].find((item) => item.textContent?.trim() === name);
async function press(name: string, within: ParentNode = document) {
  const found = button(name, within);
  if (!found) throw new Error(`No button “${name}”.`);
  found.click();
  await flushPromises();
}

beforeEach(() => {
  sessionStorage.clear();
  useCatalogueStore().notice.value = null;
  vi.mocked(catalogueApi.getSettings).mockResolvedValue(envelope(7));
  vi.spyOn(catalogueApi, 'getProduct').mockImplementation(async (id) => ok(productFixture(id)));
  vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ok([summary('nimcha-v01', 150000)]));
  vi.spyOn(catalogueApi, 'listCollections').mockResolvedValue(ok([storedCollection(4)]));
});
afterEach(() => {
  resolveConfirmation(false);
  wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the settings form after another person’s visit (review 3)', () => {
  it('saves the restored text over the revision it began from', async () => {
    await open('/settings');
    await type('#brand', 'Typed brand');
    await returnAfterAnother();
    await press('Restore changes');
    const save = vi.spyOn(catalogueApi, 'saveSettings').mockResolvedValue(envelope(8, { brandName: 'Typed brand' }));
    vi.mocked(catalogueApi.getSettings).mockResolvedValue(envelope(8, { brandName: 'Typed brand' }));
    await press('Save');
    expect(save).toHaveBeenCalledWith({ ...defaults, brandName: 'Typed brand' }, 7);
    expect(sessionStorage.length).toBe(0);
  });

  it('leaves the choice when the other person saved something else meanwhile', async () => {
    await open('/settings');
    await type('#brand', 'Typed brand');
    vi.mocked(catalogueApi.getSettings).mockResolvedValue(envelope(8, { brandName: 'Theirs', priceNote: 'New' }));
    await returnAfterAnother();
    expect(field('#brand')?.value).toBe('Theirs');
    await press('Restore changes');
    expect(field('#brand')?.value).toBe('Typed brand');
    expect(text()).toContain('Theirs: Theirs');
    const save = vi.spyOn(catalogueApi, 'saveSettings').mockResolvedValue(envelope(9));
    await press('Keep mine');
    expect(save).toHaveBeenCalledWith({ ...defaults, brandName: 'Typed brand', priceNote: 'New' }, 8);
  });

  it('offers nothing the stored settings already hold, and nothing given up', async () => {
    await open('/settings');
    await type('#brand', 'Typed brand');
    vi.mocked(catalogueApi.getSettings).mockResolvedValue(envelope(8, { brandName: 'Typed brand' }));
    await returnAfterAnother();
    expect(button('Restore changes')).toBeUndefined();

    await type('#brand', 'Second brand');
    await returnAfterAnother();
    await press('Discard changes');
    expect(field('#brand')?.value).toBe('Typed brand');
    expect(field('#brand')?.matches('fieldset[disabled] *')).toBe(false);
    expect(sessionStorage.length).toBe(0);
  });
});

describe('the collection form after another person’s visit (review 3)', () => {
  const openStored = async () => {
    await open('/collections');
    document.querySelector<HTMLButtonElement>('main li button')!.click();
    await flushPromises();
  };

  it('is never shown to them, and opens again with the text for its author', async () => {
    await openStored();
    await type('#c-uz', 'Kuzgi');
    await signIn(null);
    await signIn(OtherUser);
    expect(field('#c-uz')).toBeNull();
    expect(button('Restore changes')).toBeUndefined();
    expect(button('New collection')?.disabled).toBe(false);

    await signIn(OwnerUser);
    expect(text()).toContain('Kuzgi');
    // The page waits for the answer, so another collection cannot take the kept text's place.
    expect(button('New collection')?.disabled).toBe(true);
    expect(document.querySelector<HTMLButtonElement>('main li button')?.disabled).toBe(true);
    await press('Restore changes');
    expect(field('#c-uz')?.value).toBe('Kuzgi');
    const save = vi.spyOn(catalogueApi, 'saveCollection').mockResolvedValue(ok(storedCollection(5)));
    await press('Save');
    expect(save.mock.calls[0]![1]).toMatchObject({ expectedRevision: 4, names: { uz: 'Kuzgi' } });
    expect(sessionStorage.length).toBe(0);
  });

  it('keeps a new collection too', async () => {
    await open('/collections');
    await press('New collection');
    await type('#c-uz', 'Yangi');
    await returnAfterAnother();
    await press('Restore changes');
    expect(field('#c-uz')?.value).toBe('Yangi');
    const save = vi.spyOn(catalogueApi, 'saveCollection').mockResolvedValue(ok(storedCollection(1)));
    await press('Save');
    expect(save).toHaveBeenCalledWith(null, expect.objectContaining({ names: { uz: 'Yangi', ru: null, en: null } }));
  });

  it('leaves the choice when the collection was saved meanwhile', async () => {
    await openStored();
    await type('#c-uz', 'Kuzgi');
    const theirs = storedCollection(5, { names: { uz: 'Kuz 2026', ru: 'Осень', en: 'Autumn' } });
    vi.mocked(catalogueApi.listCollections).mockResolvedValue(ok([theirs]));
    await returnAfterAnother();
    await press('Restore changes');
    expect(field('#c-uz')?.value).toBe('Kuzgi');
    expect(field('#c-ru')?.value).toBe('Осень');
    expect(text()).toContain('Theirs: Kuz 2026');
    const save = vi.spyOn(catalogueApi, 'saveCollection').mockResolvedValue(ok(storedCollection(6)));
    await press('Keep mine');
    expect(save.mock.calls[0]![1]).toMatchObject({ expectedRevision: 5, names: { uz: 'Kuzgi', ru: 'Осень' } });
  });

  it('keeps the choice a refused save had already left', async () => {
    const theirs = storedCollection(5, { names: { uz: 'Kuz 2026', ru: null, en: 'Autumn' } });
    vi.spyOn(catalogueApi, 'saveCollection').mockResolvedValue(stale());
    vi.spyOn(catalogueApi, 'getCollection').mockResolvedValue(ok(theirs));
    await openStored();
    await type('#c-uz', 'Kuzgi');
    await press('Save');
    vi.mocked(catalogueApi.listCollections).mockResolvedValue(ok([theirs]));
    await returnAfterAnother();
    await press('Restore changes');
    expect(text()).toContain('Theirs: Kuz 2026');
    expect(button('Save')?.disabled).toBe(true);
  });
});

describe('a typed price after another person’s visit (review 3)', () => {
  const retail = 'input[aria-label="Retail price for nimcha-v01"]';
  const wait = async () => {
    await vi.advanceTimersByTimeAsync(PriceCommitDelayMs);
    await flushPromises();
  };

  it('is named in the offer and saved only once its author restores it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const saved = productFixture();
    saved.revision = 4;
    saved.document.pricing!.tiers[0]!.unitPrice = 200000;
    const update = vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(ok(saved));
    await open('/pricing');
    await type(retail, '200000');
    await returnAfterAnother();
    await wait();
    expect(update).not.toHaveBeenCalled();
    expect(text()).toContain('Nimcha · 1 piece · 200 000 UZS');

    await press('Restore changes');
    await wait();
    expect(update.mock.calls[0]![1].pricing!.tiers[0]!.unitPrice).toBe(200000);
    expect(field(retail)?.value).toBe('200000');
    expect(sessionStorage.length).toBe(0);
  });

  it('is not offered when the sheet already shows it', async () => {
    await open('/pricing');
    await type(retail, '200000');
    vi.mocked(catalogueApi.listProducts).mockResolvedValue(ok([summary('nimcha-v01', 200000)]));
    await returnAfterAnother();
    expect(button('Restore changes')).toBeUndefined();
    expect(sessionStorage.length).toBe(0);
  });
});

describe('the catalogue settings dialog after another person’s visit (review 3)', () => {
  const name = '.catalogue-settings-modal input[maxlength="160"]';
  const saved = (change: Partial<DesignDocument> = {}) => ok({ ...documentFixture(), ...change });

  beforeEach(() => {
    const { snapshot, ...listed } = documentFixture();
    vi.spyOn(designApi, 'list').mockResolvedValue(ok([{ ...listed, locale: snapshot.locale }]));
    vi.spyOn(designApi, 'get').mockResolvedValue(saved());
  });
  const openSettings = async () => {
    await open('/catalogues');
    await press('Settings', document.querySelector('.catalogue-grid')!);
  };

  it('closes for them and opens again with the text for its author', async () => {
    await openSettings();
    await type(name, 'Typed name');
    await signIn(OtherUser);
    expect(field(name)).toBeNull();
    expect(button('Restore changes')).toBeUndefined();
    await signIn(OwnerUser);
    expect(button('New catalogue')?.disabled).toBe(true);
    await press('Restore changes');
    expect(field(name)?.value).toBe('Typed name');
    const save = vi.spyOn(designApi, 'save').mockResolvedValue(saved({ title: 'Typed name', revision: 3 }));
    await press('Save catalogue');
    expect(save.mock.calls[0]!.slice(0, 2)).toEqual([documentFixture().id, 'Typed name']);
    expect(save.mock.calls[0]![3]).toBe(2);
    expect(sessionStorage.length).toBe(0);
  });

  it('keeps a new catalogue with its language', async () => {
    await open('/catalogues');
    await press('New catalogue');
    await type(name, 'Kuzgi katalog');
    const language = document.querySelector<HTMLSelectElement>('.catalogue-settings-modal select')!;
    language.value = 'ru';
    language.dispatchEvent(new Event('change', { bubbles: true }));
    await returnAfterAnother();
    await press('Restore changes');
    const slug = document.querySelector<HTMLInputElement>('.catalogue-settings-modal input[pattern]');
    expect([field(name)?.value, slug?.value]).toEqual(['Kuzgi katalog', 'kuzgi-katalog']);
    expect(document.querySelector<HTMLSelectElement>('.catalogue-settings-modal select')?.value).toBe('ru');
  });

  it('leaves the choice when the catalogue was saved meanwhile, and the offer when it cannot be read', async () => {
    await openSettings();
    await type(name, 'Typed name');
    await returnAfterAnother();
    vi.mocked(designApi.get).mockResolvedValueOnce(refusal(500));
    await press('Restore changes');
    expect(field(name)).toBeNull();
    expect(button('Restore changes')).toBeDefined();

    vi.mocked(designApi.get).mockResolvedValue(saved({ title: 'Their name', revision: 3 }));
    await press('Restore changes');
    expect(field(name)?.value).toBe('Typed name');
    expect(text()).toContain('Theirs: Their name');
    const save = vi.spyOn(designApi, 'save').mockResolvedValue(saved({ title: 'Typed name', revision: 4 }));
    await press('Keep mine');
    expect(save.mock.calls[0]![3]).toBe(3);
  });
});
