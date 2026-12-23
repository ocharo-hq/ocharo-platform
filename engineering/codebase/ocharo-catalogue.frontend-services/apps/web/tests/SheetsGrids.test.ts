import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { confirmation, feedbackBus, resolveConfirmation } from '../src/application/common/UseFeedback';
import { useCatalogueStore } from '../src/application/catalogue';
import type { ProductCopyRow, ProductDetail, StockRow } from '../src/domain/catalogue/CatalogueModels';
import { catalogueApi } from '../src/integration/catalogue';
import CollectionsPage from '../src/presentation/catalogue/CollectionsPage.vue';
import CopyPage from '../src/presentation/catalogue/CopyPage.vue';
import StockPage from '../src/presentation/catalogue/StockPage.vue';
import { productFixture } from './NativeDesignFixture';
import { button, closesWithQuestion, openPage, refusal, stale } from './helpers/SheetPages';

enableAutoUnmount(afterEach);
afterEach(() => resolveConfirmation(false));

function copyRow(id = 'nimcha-v01'): ProductCopyRow {
  const locale = (name: string) => ({
    status: 'approved' as const,
    name,
    fabric: null,
    decoration: null,
    description: null,
  });
  return {
    id,
    garmentType: 'nimcha',
    status: 'draft',
    revision: 2,
    previewUrl: null,
    locales: { uz: locale('Nimcha'), ru: locale('Жилет'), en: locale('Waistcoat') },
  };
}

function stockRow(id = 'nimcha-v01'): StockRow {
  return {
    id,
    garmentType: 'nimcha',
    status: 'active',
    revision: 2,
    names: { uz: 'Nimcha' },
    previewUrl: null,
    sizes: ['S', 'M'],
    stock: { S: 4, M: 6 },
    madeToOrder: false,
    availability: 'in-stock',
  };
}

/** The stored product another person left, at revision 9. */
function storedDetail(edit: (document: ProductDetail['document']) => void): ProductDetail {
  const detail = productFixture();
  const row = copyRow();
  detail.revision = 9;
  detail.document.locales = structuredClone(row.locales);
  detail.document.stock = { S: 4, M: 6 };
  edit(detail.document);
  return detail;
}

const uz = 'input[aria-label="nimcha-v01 Uzbek"]';
const en = 'input[aria-label="nimcha-v01 English"]';
const quantity = (size: string) => `input[aria-label="Quantity for nimcha-v01, size ${size}"]`;
const value = (wrapper: VueWrapper, selector: string) => (wrapper.get(selector).element as HTMLInputElement).value;

beforeEach(() => {
  useCatalogueStore().error.value = null;
  useCatalogueStore().notice.value = null;
  vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ResultExtensions.ok([]));
  vi.spyOn(catalogueApi, 'listCollections').mockResolvedValue(ResultExtensions.ok([]));
  vi.spyOn(catalogueApi, 'copyRows').mockResolvedValue(ResultExtensions.ok([copyRow()]));
  vi.spyOn(catalogueApi, 'stockRows').mockResolvedValue(ResultExtensions.ok([stockRow()]));
});

describe('leaving a sheet with unsaved edits (CF-04)', () => {
  it.each([
    { name: 'copy', component: CopyPage, field: uz, typed: 'Yangi nom' },
    { name: 'stock', component: StockPage, field: quantity('S'), typed: '8' },
  ])('asks before the $name sheet drops an edited cell', async ({ component, field, typed }) => {
    const { wrapper, router } = await openPage(component);
    expect(closesWithQuestion()).toBe(false);
    await wrapper.get(field).setValue(typed);
    expect(closesWithQuestion()).toBe(true);
    await router.push('/elsewhere');
    await flushPromises();
    expect(confirmation.value?.message).toBe('Discard unsaved changes?');
    resolveConfirmation(false);
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/sheet');
    expect(value(wrapper, field)).toBe(typed);
  });

  it('asks before an open, edited collection is left', async () => {
    const { wrapper, router } = await openPage(CollectionsPage);
    await button(wrapper, 'New collection').trigger('click');
    await router.push('/elsewhere');
    expect(confirmation.value).toBeNull();
    await router.push('/sheet');
    await flushPromises();
    await button(wrapper, 'New collection').trigger('click');
    await wrapper.get('#c-uz').setValue('Kuz');
    await router.push('/elsewhere');
    await flushPromises();
    expect(confirmation.value).not.toBeNull();
    expect(router.currentRoute.value.path).toBe('/sheet');
  });
});

describe('saving a copy row (CO-04, CF-10)', () => {
  it('adopts the saved row and reads no list again', async () => {
    const stored = copyRow();
    stored.revision = 3;
    stored.locales.uz = { ...stored.locales.uz, name: 'Yangi', status: 'draft' };
    const save = vi.spyOn(catalogueApi, 'saveCopy').mockResolvedValue(ResultExtensions.ok(stored));
    const { wrapper } = await openPage(CopyPage);
    await wrapper.get(uz).setValue('Yangi ');
    await button(wrapper, 'Save').trigger('click');
    await flushPromises();
    expect(catalogueApi.copyRows).toHaveBeenCalledTimes(1);
    expect(value(wrapper, uz)).toBe('Yangi');
    await wrapper.get(uz).setValue('Yana');
    await button(wrapper, 'Save').trigger('click');
    expect(save.mock.calls[1]![1]).toBe(3);
  });

  it('warns that new wording sends an approved translation back to draft', async () => {
    const { wrapper } = await openPage(CopyPage);
    const warning = 'Saving new wording returns this approved translation to draft.';
    expect(wrapper.text()).not.toContain(warning);
    await wrapper.get(uz).setValue('Yangi nom');
    expect(wrapper.text()).toContain(warning);
    await wrapper.get(uz).setValue('Nimcha');
    expect(wrapper.text()).not.toContain(warning);
  });
});

describe('a copy save refused as stale (CF-09)', () => {
  /** Edits two names while another person renames the English one, then saves into the refusal. */
  async function refusedSave() {
    const save = vi.spyOn(catalogueApi, 'saveCopy').mockResolvedValueOnce(stale());
    const read = vi.spyOn(catalogueApi, 'getProduct').mockResolvedValue(
      ResultExtensions.ok(
        storedDetail((document) => {
          document.locales.en.name = 'Vest';
          document.locales.ru.fabric = 'Адрас';
        }),
      ),
    );
    const { wrapper } = await openPage(CopyPage);
    await wrapper.get(uz).setValue('Yangi nom');
    await wrapper.get(en).setValue('Gilet');
    await button(wrapper, 'Save').trigger('click');
    await flushPromises();
    return { wrapper, save, read };
  }

  it('reads that row only, keeps the typed text and shows both values', async () => {
    const { wrapper, save, read } = await refusedSave();
    expect(read).toHaveBeenCalledOnce();
    expect(catalogueApi.copyRows).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(value(wrapper, en)).toBe('Gilet');
    expect(value(wrapper, uz)).toBe('Yangi nom');
    expect(wrapper.text()).toContain('Yours: Gilet');
    expect(wrapper.text()).toContain('Theirs: Vest');
    expect(button(wrapper, 'Save').attributes('disabled')).toBeDefined();
  });

  it('saves the operator’s text on the new revision, leaving the other person’s other edits', async () => {
    const { wrapper, save } = await refusedSave();
    save.mockResolvedValue(ResultExtensions.ok({ ...copyRow(), revision: 10 }));
    await button(wrapper, 'Keep mine').trigger('click');
    await flushPromises();
    const [, revision, locales] = save.mock.calls[1]!;
    expect(revision).toBe(9);
    expect(locales.uz.name).toBe('Yangi nom');
    expect(locales.en.name).toBe('Gilet');
    expect(locales.ru.fabric).toBe('Адрас');
    expect(wrapper.text()).not.toContain('Keep mine');
  });

  it('takes the stored text without writing anything', async () => {
    const { wrapper, save } = await refusedSave();
    await button(wrapper, 'Take theirs').trigger('click');
    expect(value(wrapper, en)).toBe('Vest');
    expect(value(wrapper, uz)).toBe('Nimcha');
    expect(save).toHaveBeenCalledTimes(1);
    expect(button(wrapper, 'Save').attributes('disabled')).toBeDefined();
    expect(closesWithQuestion()).toBe(false);
  });

  it('never moves an approval onto wording nobody approved', async () => {
    const row = copyRow();
    row.locales.uz.status = 'draft';
    vi.mocked(catalogueApi.copyRows).mockResolvedValue(ResultExtensions.ok([row]));
    vi.spyOn(catalogueApi, 'saveCopy').mockResolvedValue(stale());
    vi.spyOn(catalogueApi, 'getProduct').mockResolvedValue(
      ResultExtensions.ok(
        storedDetail((document) => {
          document.locales.uz = { ...document.locales.uz, name: 'Boshqa', status: 'draft' };
        }),
      ),
    );
    const { wrapper } = await openPage(CopyPage);
    await wrapper.findAll('tbody button[aria-pressed="false"]')[0]!.trigger('click');
    await button(wrapper, 'Save').trigger('click');
    await flushPromises();
    expect(value(wrapper, uz)).toBe('Boshqa');
    expect(wrapper.findAll('tbody button[aria-pressed="false"]')).toHaveLength(1);
    expect(wrapper.text()).toContain('Status (not kept)');
  });
});

describe('a stock save refused as stale (CF-09)', () => {
  it('keeps the edited size and takes the size sold elsewhere', async () => {
    const save = vi.spyOn(catalogueApi, 'saveStock').mockResolvedValueOnce(stale());
    vi.spyOn(catalogueApi, 'getProduct').mockResolvedValue(
      ResultExtensions.ok(
        storedDetail((document) => {
          document.stock = { S: 4, M: 2 };
        }),
      ),
    );
    const { wrapper } = await openPage(StockPage);
    await wrapper.get(quantity('S')).setValue('8');
    await button(wrapper, 'Save').trigger('click');
    await flushPromises();
    expect(value(wrapper, quantity('S'))).toBe('8');
    expect(value(wrapper, quantity('M'))).toBe('2');
    expect(wrapper.text()).toContain('Yours: 8');
    expect(wrapper.text()).toContain('Theirs: 4');
    expect(catalogueApi.stockRows).toHaveBeenCalledTimes(1);

    save.mockResolvedValue(ResultExtensions.ok({ ...stockRow(), revision: 10, stock: { S: 8, M: 2 } }));
    await button(wrapper, 'Keep mine').trigger('click');
    await flushPromises();
    expect(save).toHaveBeenLastCalledWith('nimcha-v01', 9, { S: 8, M: 2 }, false);
  });
});

describe('saving every changed row (CF-09)', () => {
  it('names the row that failed, keeps it dirty and reads no list again', async () => {
    vi.mocked(catalogueApi.stockRows).mockResolvedValue(
      ResultExtensions.ok([stockRow('nimcha-v01'), stockRow('abaya-v01')]),
    );
    vi.spyOn(catalogueApi, 'saveStock').mockImplementation(async (id) =>
      id === 'abaya-v01' ? refusal(500) : ResultExtensions.ok({ ...stockRow(id), revision: 3, stock: { S: 1, M: 6 } }),
    );
    const { wrapper } = await openPage(StockPage);
    const notices = vi.fn();
    const unsubscribe = feedbackBus.subscribe(notices);
    await wrapper.get(quantity('S')).setValue('1');
    await wrapper.get('input[aria-label="Quantity for abaya-v01, size S"]').setValue('2');
    await button(wrapper, 'Save changes (2)').trigger('click');
    await flushPromises();
    unsubscribe();
    expect(notices).toHaveBeenCalledOnce();
    expect(useCatalogueStore().error.value).toContain('Not saved: abaya-v01');
    expect(button(wrapper, 'Save changes (1)').exists()).toBe(true);
    expect(wrapper.findAll('tbody [role="alert"]')).toHaveLength(1);
    expect(value(wrapper, 'input[aria-label="Quantity for abaya-v01, size S"]')).toBe('2');
    expect(catalogueApi.stockRows).toHaveBeenCalledTimes(1);
  });
});

describe('stock size columns (CX-07)', () => {
  it('orders sizes the way the catalogue does, numeric and large sizes included', async () => {
    vi.mocked(catalogueApi.stockRows).mockResolvedValue(
      ResultExtensions.ok([{ ...stockRow(), sizes: ['2XL', 'XXS', '44', '42', 'M'], stock: null }]),
    );
    const { wrapper } = await openPage(StockPage);
    expect(wrapper.findAll('thead th').map((cell) => cell.text())).toEqual([
      'Product',
      'Tracking',
      'XXS',
      'M',
      '2XL',
      '42',
      '44',
      'Status',
      '',
    ]);
  });
});

describe('saving a collection', () => {
  it('takes the saved row into the list and reads no list again', async () => {
    const saved = {
      revision: 1,
      updatedAt: '2026-01-01T00:00:00Z',
      names: { uz: 'Kuz' },
      savedBy: null,
      document: {
        id: 'kuz',
        names: { uz: 'Kuz', ru: null, en: null },
        description: null,
        productIds: [],
        isPublished: false,
        sortOrder: 0,
      },
    };
    vi.spyOn(catalogueApi, 'saveCollection').mockResolvedValue(ResultExtensions.ok(saved));
    const { wrapper } = await openPage(CollectionsPage);
    await button(wrapper, 'New collection').trigger('click');
    await wrapper.get('#c-uz').setValue('Kuz');
    await button(wrapper, 'Save').trigger('click');
    await flushPromises();
    expect(catalogueApi.listCollections).toHaveBeenCalledTimes(1);
    expect(wrapper.find('li').text()).toContain('Kuz');
    expect(closesWithQuestion()).toBe(false);
  });
});
