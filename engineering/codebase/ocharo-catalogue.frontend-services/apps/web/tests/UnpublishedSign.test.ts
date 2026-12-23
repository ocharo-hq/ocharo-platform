import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCatalogueStore } from '../src/application/catalogue';
import { useCollectionForm } from '../src/application/catalogue/UseCollectionForm';
import { useCollections } from '../src/application/catalogue/UseCollections';
import { usePriceSheet } from '../src/application/catalogue/UsePriceSheet';
import { useProductEditor } from '../src/application/catalogue/UseProductEditor';
import { useProductList } from '../src/application/catalogue/UseProductList';
import { useCatalogueAdmin } from '../src/application/catalogue/UseCatalogueAdmin';
import { useStockSheet } from '../src/application/catalogue/UseStockSheet';
import { useReleaseChanges } from '../src/application/releases/UseReleaseChanges';
import { catalogueApi } from '../src/integration/catalogue';
import { productReleaseApi } from '../src/integration/releases/ProductReleaseApi';
import CollectionsPage from '../src/presentation/catalogue/CollectionsPage.vue';
import CopyPage from '../src/presentation/catalogue/CopyPage.vue';
import PricingPage from '../src/presentation/catalogue/PricingPage.vue';
import SettingsPage from '../src/presentation/catalogue/SettingsPage.vue';
import StockPage from '../src/presentation/catalogue/StockPage.vue';
import { sourceFixture } from './NativeDesignFixture';
import { storedCollection } from './helpers/Collections';
import { runInApp } from './helpers/HookHost';
import { closeProducts, ok, openProducts, refused, savedProduct, summary } from './helpers/ProductsHost';
import { releaseChange, releaseChanges } from './helpers/Releases';
import { openPage } from './helpers/SheetPages';

const waiting = () =>
  releaseChanges({
    hasChanges: true,
    products: {
      added: [releaseChange('abaya-v07', 'Abaya')],
      changed: [releaseChange('nimcha-v01', 'Nimcha', { fields: ['pricing'] })],
      removed: [],
    },
    feed: ['priceNote'],
  });
const sign = (page: VueWrapper) => page.find('.unpublished-sign');
const changes = () => vi.mocked(productReleaseApi.changes);
let stop = () => {};

beforeEach(() => {
  useCatalogueStore().error.value = null;
  vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ok([summary('nimcha-v01')]));
  vi.spyOn(catalogueApi, 'listCollections').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'stockRows').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'copyRows').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'revisions').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'getProduct').mockResolvedValue(ok(savedProduct(4)));
});
afterEach(() => {
  closeProducts();
  stop();
  stop = () => {};
});

describe('the sign that a save is not public yet', () => {
  it.each([
    ['prices', PricingPage],
    ['stock', StockPage],
    ['collections', CollectionsPage],
    ['texts', CopyPage],
    ['settings', SettingsPage],
  ])('stands on the page of %s and leads to the releases', async (_name, page) => {
    changes().mockResolvedValue(ok(waiting()));
    const { wrapper } = await openPage(page);
    expect(sign(wrapper).text()).toBe('Changes not public yet: 3');
    expect(sign(wrapper).attributes('href')).toBe('/releases');
    wrapper.unmount();
  });

  it('stands on the list of products and in the open product, over one read', async () => {
    changes().mockResolvedValue(ok(waiting()));
    const { wrapper, router } = await openProducts('/');
    expect(sign(wrapper).text()).toBe('Changes not public yet: 3');
    await router.push('/products/nimcha-v01');
    await flushPromises();
    expect(wrapper.findAll('.unpublished-sign').at(-1)!.text()).toBe('Changes not public yet: 3');
    expect(changes()).toHaveBeenCalledOnce();
  });

  it('is not there while everything saved is public, nor while nobody could tell', async () => {
    const { wrapper } = await openPage(StockPage);
    expect(sign(wrapper).exists()).toBe(false);
    wrapper.unmount();
    const errors = useCatalogueStore().error;
    changes().mockResolvedValue(ResultExtensions.fail(ApiFailureFactory.create('transport')));
    const { wrapper: next } = await openPage(StockPage);
    expect([sign(next).exists(), errors.value]).toEqual([false, null]);
    next.unmount();
  });

  it('says that nothing is public while there is no live release, and still counts what waits', async () => {
    changes().mockResolvedValue(ok({ ...waiting(), liveRelease: null }));
    const { wrapper } = await openPage(StockPage);
    expect(sign(wrapper).text()).toBe('Nothing is public now. Changes waiting: 3');
    wrapper.unmount();
  });
});

describe('what is not public yet', () => {
  /** Runs `setup` beside a reader of the changes, as a page with the sign does. */
  async function beside<T>(setup: () => T): Promise<T> {
    const host = runInApp(() => {
      useReleaseChanges();
      return setup();
    });
    stop = host.stop;
    await flushPromises();
    expect(changes()).toHaveBeenCalledOnce();
    return host.result;
  }
  const rereads = async () => {
    await flushPromises();
    return changes().mock.calls.length - 1;
  };

  it('is read again after a product is saved, and not after a refusal', async () => {
    const editor = await beside(() => useProductEditor());
    await editor.load('nimcha-v01');
    editor.update({ designId: 'family-a' });
    const save = vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(refused(400));
    await editor.save();
    expect(await rereads()).toBe(0);
    save.mockResolvedValue(ok(savedProduct(5)));
    await editor.save();
    expect(await rereads()).toBe(1);
  });

  it('is read again after a price, a bulk change and a new collection', async () => {
    vi.useFakeTimers();
    const { sheet, list, form } = await beside(() => ({
      sheet: usePriceSheet(),
      list: useProductList(),
      form: useCollectionForm(useCollections()),
    }));
    vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(ok(savedProduct(5)));
    sheet.commit(summary('nimcha-v01', 150_000), 'retail', 999_000);
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    expect(await rereads()).toBe(1);

    vi.spyOn(catalogueApi, 'bulkStatus').mockResolvedValue(ok({ changed: 1, skipped: [] }));
    await list.setStatus('active');
    expect(await rereads()).toBe(2);
    vi.mocked(catalogueApi.bulkStatus).mockResolvedValue(ok({ changed: 0, skipped: ['nimcha-v01: no image'] }));
    await list.setStatus('active');
    expect(await rereads()).toBe(2);

    vi.spyOn(catalogueApi, 'saveCollection').mockResolvedValue(ok(storedCollection(1)));
    form.create();
    form.draft.value!.names.uz = 'Kuz';
    await form.save();
    expect(await rereads()).toBe(3);
  });

  it('is read again after a collection is deleted', async () => {
    vi.mocked(catalogueApi.listCollections).mockResolvedValue(ok([storedCollection(4)]));
    const form = await beside(() => useCollectionForm(useCollections()));
    const remove = vi.spyOn(catalogueApi, 'deleteCollection').mockResolvedValue(refused(500));
    form.edit(storedCollection(4));
    await form.remove();
    expect(await rereads()).toBe(0);
    remove.mockResolvedValue(ok(undefined));
    await form.remove();
    expect(await rereads()).toBe(1);
  });

  it('is read again after an import, and not after a refused one', async () => {
    const admin = await beside(() => useCatalogueAdmin());
    const run = vi.spyOn(catalogueApi, 'importWorkspace').mockResolvedValue(refused(400));
    await admin.importWorkspace(true, false);
    expect(await rereads()).toBe(0);
    run.mockResolvedValue(
      ok({ sourceRoot: 'photos', scanned: 1, created: 1, updated: 0, unchanged: 0, imagesStored: 0, warnings: [] }),
    );
    await admin.importWorkspace(true, false);
    expect(await rereads()).toBe(1);
  });

  it('is read again after the settings', async () => {
    const admin = await beside(() => useCatalogueAdmin());
    vi.spyOn(catalogueApi, 'saveSettings').mockResolvedValue(
      ok({ settings: sourceFixture().settings, revision: 2, sourceRoot: null, savedBy: null }),
    );
    await admin.saveSettings(sourceFixture().settings, 1);
    expect(await rereads()).toBe(1);
  });

  it('is read once after a run over every row of a sheet', async () => {
    const { garmentType, status } = savedProduct(3).document;
    const row = (id: string) => ({
      ...{ id, garmentType, status, revision: 3, names: {}, previewUrl: null, sizes: ['S'] },
      ...{ stock: { S: 1 }, madeToOrder: false, availability: 'in-stock' as const },
    });
    vi.mocked(catalogueApi.stockRows).mockResolvedValue(ok([row('nimcha-v01'), row('nimcha-v02')]));
    vi.spyOn(catalogueApi, 'saveStock').mockImplementation(async (id, revision, stock) =>
      ok({ ...row(id), stock, revision: revision + 1 }),
    );
    const sheet = await beside(() => useStockSheet());
    await sheet.load();
    for (const item of sheet.rows.value) sheet.setQuantity(item, 'S', 7);
    await sheet.saveAll();
    expect(await rereads()).toBe(1);
    sheet.setQuantity(sheet.rows.value[0]!, 'S', 8);
    await sheet.save(sheet.rows.value[0]!);
    expect(await rereads()).toBe(2);
  });
});
