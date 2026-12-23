import { flushPromises } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCatalogueStore } from '../src/application/catalogue';
import { useCatalogueAdmin } from '../src/application/catalogue/UseCatalogueAdmin';
import { useCollectionForm } from '../src/application/catalogue/UseCollectionForm';
import { useCollections } from '../src/application/catalogue/UseCollections';
import { useProductEditor } from '../src/application/catalogue/UseProductEditor';
import { useProductList } from '../src/application/catalogue/UseProductList';
import { useStockSheet } from '../src/application/catalogue/UseStockSheet';
import { useCatalogueGallery } from '../src/application/design/UseCatalogueGallery';
import { catalogueApi } from '../src/integration/catalogue';
import { designApi } from '../src/integration/design/DesignApi';
import { documentFixture, sourceFixture } from './NativeDesignFixture';
import { storedCollection } from './helpers/Collections';
import { runInApp } from './helpers/HookHost';
import { ok, refused, savedProduct, stale } from './helpers/ProductsHost';

const store = useCatalogueStore();
const Busy = 'Another save was just finishing, so nothing was changed. Try again.';
/** A refusal about something else than the revision, while the server does hold a newer one. */
const other = (reason: string, detail: string) => refused(409, { status: 409, detail, reason });
let stop = () => {};

function run<T>(setup: () => T): T {
  const host = runInApp(setup);
  stop = host.stop;
  return host.result;
}

beforeEach(() => {
  store.error.value = null;
  vi.spyOn(catalogueApi, 'revisions').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'listCollections').mockResolvedValue(ok([storedCollection(4)]));
});
afterEach(() => stop());

describe('a refusal that names another reason than an older revision', () => {
  it('leaves a product’s edits alone and says the API’s sentence, whatever revision the server holds', async () => {
    const read = vi.spyOn(catalogueApi, 'getProduct').mockResolvedValue(ok(savedProduct(4)));
    vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(other('already_exists', 'The product id is taken.'));
    const editor = run(() => useProductEditor());
    await editor.load('nimcha-v01');
    editor.update({ designId: 'family-a' });
    read.mockResolvedValue(ok(savedProduct(5)));
    await editor.save();
    expect([editor.conflict.value, store.error.value]).toEqual([null, 'The product id is taken.']);
    expect(read).toHaveBeenCalledOnce();
  });

  it('does not reload the product for an image it shows already', async () => {
    const read = vi.spyOn(catalogueApi, 'getProduct').mockResolvedValue(ok(savedProduct(4)));
    vi.spyOn(catalogueApi, 'uploadImage').mockResolvedValue(
      other('duplicate_image', 'This image is already on the product.'),
    );
    const editor = run(() => useProductEditor());
    await editor.load('nimcha-v01');
    read.mockResolvedValue(ok(savedProduct(5)));
    await editor.upload([new File(['x'], 'a.png')], 'photo');
    expect(store.error.value).toBe('a.png: This image is already on the product.');
    expect(editor.detail.value?.revision).toBe(4);
  });

  it('keeps a collection form open without a choice', async () => {
    const read = vi.spyOn(catalogueApi, 'getCollection').mockResolvedValue(ok(storedCollection(5)));
    vi.spyOn(catalogueApi, 'saveCollection').mockResolvedValue(other('already_exists', 'The collection exists.'));
    const form = run(() => useCollectionForm(useCollections()));
    form.edit(storedCollection(4));
    form.draft.value!.description = 'Mine';
    await form.save();
    expect([form.conflict.value, store.error.value]).toEqual([null, 'The collection exists.']);
    expect(read).not.toHaveBeenCalled();
  });

  it('asks for the same save again when two writes met', async () => {
    const document = savedProduct(3).document;
    const row = { ...document, revision: 3, names: { uz: 'Nimcha' }, previewUrl: null, stock: { S: 1 } };
    vi.spyOn(catalogueApi, 'stockRows').mockResolvedValue(ok([row]));
    vi.spyOn(catalogueApi, 'saveStock').mockResolvedValue(other('busy', 'Another save is finishing.'));
    const read = vi.spyOn(catalogueApi, 'getProduct');
    const sheet = run(() => useStockSheet());
    await sheet.load();
    const [item] = sheet.rows.value;
    sheet.setQuantity(item!, 'S', 9);
    await sheet.save(item!);
    expect([item!.conflict, item!.error, item!.row.stock?.S]).toEqual([null, Busy, 9]);
    expect(read).not.toHaveBeenCalled();
  });

  it('says of the settings what the API says', async () => {
    vi.spyOn(catalogueApi, 'saveSettings').mockResolvedValue(other('busy', 'Another save is finishing.'));
    const admin = run(() => useCatalogueAdmin());
    await flushPromises();
    expect(await admin.saveSettings(sourceFixture().settings, 1)).toBeNull();
    expect(store.error.value).toBe(Busy);
  });

  it('says of a bulk change that nothing was changed', async () => {
    vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ok([]));
    vi.spyOn(catalogueApi, 'bulkStatus').mockResolvedValue(other('busy', 'Another save is finishing.'));
    const list = run(() => useProductList());
    await list.setStatus('active');
    expect(store.error.value).toBe(Busy);
  });
});

describe('a refusal that names an older revision', () => {
  it('offers the choice in the product editor', async () => {
    const read = vi.spyOn(catalogueApi, 'getProduct').mockResolvedValue(ok(savedProduct(4)));
    vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(stale());
    const editor = run(() => useProductEditor());
    await editor.load('nimcha-v01');
    editor.update({ designId: 'family-a' });
    read.mockResolvedValue(ok(savedProduct(5)));
    await editor.save();
    expect(editor.conflict.value?.theirs.revision).toBe(5);
  });

  it('reads the gallery again, so that the next try is about the catalogue as it is now', async () => {
    const { snapshot, ...summary } = documentFixture();
    const listed = { ...summary, locale: snapshot.locale };
    const list = vi.spyOn(designApi, 'list').mockResolvedValue(ResultExtensions.ok([listed]));
    const archive = vi.spyOn(designApi, 'archive').mockResolvedValue(stale());
    const gallery = run(() => useCatalogueGallery());
    await gallery.load();
    list.mockResolvedValue(ResultExtensions.ok([{ ...listed, revision: 9 }]));
    await gallery.remove(listed);
    await flushPromises();
    expect(gallery.documents.value[0]?.revision).toBe(9);

    archive.mockResolvedValue(refused(500));
    await gallery.remove(gallery.documents.value[0]!);
    await flushPromises();
    expect(list).toHaveBeenCalledTimes(2);
  });
});
