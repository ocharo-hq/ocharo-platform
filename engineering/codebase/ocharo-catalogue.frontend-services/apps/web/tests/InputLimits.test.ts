import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { useCatalogueStore } from '../src/application/catalogue';
import { useProductEditor } from '../src/application/catalogue/UseProductEditor';
import { resolveConfirmation } from '../src/application/common/UseFeedback';
import type { CatalogueSettings, GarmentType } from '../src/domain/catalogue/CatalogueModels';
import { catalogueApi } from '../src/integration/catalogue';
import SettingsPage from '../src/presentation/catalogue/SettingsPage.vue';
import { productFixture } from './NativeDesignFixture';
import { runInApp } from './helpers/HookHost';
import { button, openPage } from './helpers/SheetPages';

enableAutoUnmount(afterEach);
afterEach(() => resolveConfirmation(false));
beforeEach(() => {
  useCatalogueStore().error.value = null;
});

const garment = (index: number): GarmentType => ({ key: `type-${index}`, uz: 'Nom', ru: '', en: '' });
async function openSettings(change: Partial<CatalogueSettings> = {}) {
  vi.mocked(catalogueApi.getSettings).mockResolvedValue(
    ResultExtensions.ok({
      settings: {
        brandName: 'Ocharo',
        currency: 'UZS',
        priceNote: null,
        sizePreset: ['S', 'M'],
        contactLines: [],
        garmentTypes: [garment(0)],
        ...change,
      },
      revision: 7,
      sourceRoot: null,
      savedBy: null,
    }),
  );
  return (await openPage(SettingsPage)).wrapper;
}
const maxLength = (wrapper: VueWrapper, selector: string) => Number(wrapper.get(selector).attributes('maxlength'));

describe('the settings’ limits', () => {
  it('takes no longer text than the API', async () => {
    const wrapper = await openSettings();
    expect({
      brand: maxLength(wrapper, '#brand'),
      note: maxLength(wrapper, '#note'),
      size: maxLength(wrapper, 'input[aria-label="Default sizes"]'),
      contact: maxLength(wrapper, 'input[aria-label="Catalogue contact lines"]'),
      key: maxLength(wrapper, 'input[aria-label="Garment type key"]'),
      name: maxLength(wrapper, 'input[aria-label="Garment type in Russian"]'),
    }).toEqual({ brand: 80, note: 600, size: 12, contact: 200, key: 40, name: 120 });
  });

  it('adds no ninth contact line and says why', async () => {
    const wrapper = await openSettings({ contactLines: Array.from({ length: 7 }, (_, index) => `Line ${index}`) });
    const field = wrapper.get('input[aria-label="Catalogue contact lines"]');
    for (const line of ['Line 7', 'Line 8']) {
      await field.setValue(line);
      await field.trigger('keydown', { key: 'Enter' });
    }
    expect(wrapper.text()).toContain('Line 7');
    expect(wrapper.text()).not.toContain('Line 8');
    expect(wrapper.text()).toContain('No more than 8 entries.');
  });

  it('adds no garment type past the fiftieth', async () => {
    const wrapper = await openSettings({ garmentTypes: Array.from({ length: 49 }, (_, index) => garment(index)) });
    await button(wrapper, 'Add garment type').trigger('click');
    expect(button(wrapper, 'Add garment type').attributes('disabled')).toBeDefined();
  });

  it('shows which field the API refused', async () => {
    const detail = "Garment key 'Bad Key' must be a lowercase slug (max 40).";
    vi.spyOn(catalogueApi, 'saveSettings').mockResolvedValue(
      ResultExtensions.fail(ApiFailureFactory.create('http', new Response(null, { status: 400 }), { detail })),
    );
    const wrapper = await openSettings();
    await wrapper.get('#brand').setValue('Edited');
    await button(wrapper, 'Save').trigger('click');
    await flushPromises();
    expect(useCatalogueStore().error.value).toBe(detail);
  });
});

describe('a product’s stock when a size goes', () => {
  it('leaves out the stock of a size no longer offered', async () => {
    const product = productFixture();
    product.document.stock = { S: 4, M: 6 };
    vi.spyOn(catalogueApi, 'getProduct').mockResolvedValue(ResultExtensions.ok(product));
    vi.spyOn(catalogueApi, 'revisions').mockResolvedValue(ResultExtensions.ok([]));
    const save = vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(ResultExtensions.ok(product));
    const { result: editor, stop } = runInApp(() => useProductEditor());
    await editor.load(product.document.id);
    editor.update({ sizes: ['S'] });
    await editor.save();
    expect(save.mock.lastCall![1].stock).toEqual({ S: 4 });
    stop();
  });
});
