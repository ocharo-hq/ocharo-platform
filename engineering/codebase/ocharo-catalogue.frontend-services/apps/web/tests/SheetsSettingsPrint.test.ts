import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { defineComponent } from 'vue';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { confirmation, resolveConfirmation } from '../src/application/common/UseFeedback';
import { useCatalogueSettings } from '../src/application/catalogue';
import type { CatalogueSettings, LocaleCode, PublicCatalogue } from '../src/domain/catalogue/CatalogueModels';
import { catalogueApi } from '../src/integration/catalogue';
import PrintPage from '../src/presentation/catalogue/PrintPage.vue';
import SettingsPage from '../src/presentation/catalogue/SettingsPage.vue';
import { button, deferred, openPage, refusal, stale } from './helpers/SheetPages';

vi.mock('../src/integration/brand', () => ({ fetchBrandKit: vi.fn(async () => null) }));

enableAutoUnmount(afterEach);
afterEach(() => resolveConfirmation(false));

const defaults: CatalogueSettings = {
  brandName: 'Ocharo',
  currency: 'UZS',
  priceNote: null,
  sizePreset: ['S', 'M'],
  contactLines: [],
  garmentTypes: [],
};
const envelope = (revision: number, change: Partial<CatalogueSettings> = {}) =>
  ResultExtensions.ok({
    settings: { ...structuredClone(defaults), ...change },
    revision,
    sourceRoot: null,
    savedBy: null,
  });
type Envelope = Awaited<ReturnType<typeof catalogueApi.getSettings>>;

/** Opens the settings page beside a reader of the same cached settings, which the test can re-read. */
async function openSettings() {
  let settings!: ReturnType<typeof useCatalogueSettings>;
  mount(
    defineComponent({
      setup() {
        settings = useCatalogueSettings();
        return () => null;
      },
    }),
  );
  await flushPromises();
  const page = await openPage(SettingsPage);
  return { ...page, settings };
}

const brand = (wrapper: VueWrapper) => wrapper.get<HTMLInputElement>('#brand').element.value;

describe('the settings form (CF-04, CF-12)', () => {
  beforeEach(() => {
    vi.mocked(catalogueApi.getSettings).mockResolvedValue(envelope(7));
  });

  it('asks before an edited form is left', async () => {
    const { wrapper, router } = await openSettings();
    await wrapper.get('#brand').setValue('Edited');
    await router.push('/elsewhere');
    await flushPromises();
    expect(confirmation.value).not.toBeNull();
    expect(router.currentRoute.value.path).toBe('/sheet');
  });

  it('keeps text typed before a newer read answers, and saves it over that read on request', async () => {
    const { wrapper, settings } = await openSettings();
    await wrapper.get('#brand').setValue('Mine');
    vi.mocked(catalogueApi.getSettings).mockResolvedValue(envelope(8, { brandName: 'Theirs', priceNote: 'New note' }));
    await settings.reload();
    await flushPromises();
    expect(brand(wrapper)).toBe('Mine');
    expect(wrapper.text()).toContain('Theirs: Theirs');
    expect(button(wrapper, 'Save').attributes('disabled')).toBeDefined();

    const save = vi
      .spyOn(catalogueApi, 'saveSettings')
      .mockResolvedValue(envelope(9, { brandName: 'Mine', priceNote: 'New note' }));
    await button(wrapper, 'Keep mine').trigger('click');
    await flushPromises();
    expect(save).toHaveBeenCalledWith({ ...defaults, brandName: 'Mine', priceNote: 'New note' }, 8);
  });

  it('disables the fields while saving', async () => {
    const answer = deferred<Envelope>();
    vi.spyOn(catalogueApi, 'saveSettings').mockReturnValue(answer.promise);
    const { wrapper } = await openSettings();
    await wrapper.get('#brand').setValue('Mine');
    await button(wrapper, 'Save').trigger('click');
    expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined();
    vi.mocked(catalogueApi.getSettings).mockResolvedValue(envelope(8, { brandName: 'Mine' }));
    answer.resolve(envelope(8, { brandName: 'Mine' }));
    await flushPromises();
    expect(wrapper.get('fieldset').attributes('disabled')).toBeUndefined();
    expect(wrapper.text()).not.toContain('Keep mine');
  });

  it('offers the stored values after a save refused as stale', async () => {
    const save = vi.spyOn(catalogueApi, 'saveSettings').mockResolvedValue(stale());
    const { wrapper } = await openSettings();
    await wrapper.get('#brand').setValue('Mine');
    vi.mocked(catalogueApi.getSettings).mockResolvedValue(envelope(8, { brandName: 'Theirs' }));
    await button(wrapper, 'Save').trigger('click');
    await flushPromises();
    expect(brand(wrapper)).toBe('Mine');
    await button(wrapper, 'Take theirs').trigger('click');
    expect(brand(wrapper)).toBe('Theirs');
    expect(save).toHaveBeenCalledOnce();
  });
});

function feed(locale: LocaleCode): PublicCatalogue {
  return {
    brand: 'Ocharo',
    currency: 'UZS',
    locale,
    generatedAt: '2026-01-01T00:00:00Z',
    release: { id: 'r1', publishedAtUtc: '2026-01-01T00:00:00Z', isWithdrawn: false },
    priceNote: null,
    garmentTypes: [],
    collections: [],
    products: [
      {
        id: 'nimcha-v01',
        garmentType: 'nimcha',
        garmentName: 'Nimcha',
        variantCode: 'v01',
        name: `Name ${locale}`,
        fabric: null,
        decoration: null,
        description: null,
        localeStatus: 'approved',
        sizes: ['2XL', 'M', 'XXS'],
        pricing: null,
        images: [{ role: 'cutout', url: '/a.png', previewUrl: null, width: 1, height: 1, alt: null, sha256: 'a' }],
        tags: [],
        availability: 'unknown',
        availableSizes: null,
      },
    ],
  };
}
type Feed = Awaited<ReturnType<typeof catalogueApi.publicCatalogue>>;

/** Answers each language's read when the test says so. */
function heldFeeds() {
  const answers = new Map<string, ReturnType<typeof deferred<Feed>>>();
  vi.spyOn(catalogueApi, 'publicCatalogue').mockImplementation((locale) => {
    const answer = deferred<Feed>();
    answers.set(locale, answer);
    return answer.promise;
  });
  return async (locale: LocaleCode, result: Feed = ResultExtensions.ok(feed(locale))) => {
    answers.get(locale)!.resolve(result);
    await flushPromises();
  };
}

const language = (wrapper: VueWrapper) => wrapper.get('select[aria-label="Content language"]');

describe('the print sheet (CF-11, CP-02, CX-07)', () => {
  it('says that Brand is not connected when a production build names no Brand address', async () => {
    const answer = heldFeeds();
    const note = 'Brand is not connected here, so the sheet prints without its logo and links.';
    const { wrapper } = await openPage(PrintPage);
    await answer('uz');
    expect(wrapper.text()).not.toContain(note);
    wrapper.unmount();

    vi.stubEnv('DEV', false);
    const { wrapper: deployed } = await openPage(PrintPage);
    await answer('uz');
    expect(deployed.text()).toContain(note);
    expect(button(deployed, 'Print').attributes('disabled')).toBeUndefined();
    vi.unstubAllEnvs();
  });

  it('shows the chosen language when an earlier choice answers last', async () => {
    const answer = heldFeeds();
    const { wrapper } = await openPage(PrintPage);
    await language(wrapper).setValue('ru');
    await language(wrapper).setValue('en');
    await answer('en');
    await answer('ru');
    expect(wrapper.text()).toContain('Name en');
    expect(wrapper.text()).not.toContain('Name ru');
  });

  it('drops the previous language and cannot print after a failed load', async () => {
    const answer = heldFeeds();
    const { wrapper } = await openPage(PrintPage);
    await answer('uz');
    await language(wrapper).setValue('ru');
    await answer('ru', refusal(500));
    expect(wrapper.text()).not.toContain('Name uz');
    expect(button(wrapper, 'Print').attributes('disabled')).toBeDefined();
  });

  it('prints only once the images are decoded', async () => {
    const decoded = deferred<void>();
    vi.spyOn(HTMLImageElement.prototype, 'decode').mockReturnValue(decoded.promise);
    const print = vi.fn();
    vi.stubGlobal('print', print);
    const answer = heldFeeds();
    const { wrapper } = await openPage(PrintPage);
    await answer('uz');
    await button(wrapper, 'Print').trigger('click');
    await flushPromises();
    expect(print).not.toHaveBeenCalled();
    decoded.resolve();
    await flushPromises();
    expect(print).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it('orders the order sheet’s sizes the way the catalogue does', async () => {
    const answer = heldFeeds();
    const { wrapper } = await openPage(PrintPage);
    await answer('uz');
    await button(wrapper, 'Order sheet').trigger('click');
    const header = wrapper.findAll('thead th').map((cell) => cell.text());
    expect(header.slice(3, 6)).toEqual(['XXS', 'M', '2XL']);
  });
});
