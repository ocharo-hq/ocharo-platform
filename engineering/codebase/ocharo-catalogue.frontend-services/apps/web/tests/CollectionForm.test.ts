import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { useCatalogueStore } from '../src/application/catalogue';
import { resolveConfirmation } from '../src/application/common/UseFeedback';
import { CatalogueLimits } from '../src/domain/catalogue/CatalogueLimits';
import { createCatalogueApi, catalogueApi } from '../src/integration/catalogue';
import CollectionsPage from '../src/presentation/catalogue/CollectionsPage.vue';
import { storedCollection } from './helpers/Collections';
import { button, closesWithQuestion, openPage, refusal } from './helpers/SheetPages';
import { httpOver } from './helpers/TestHttp';

enableAutoUnmount(afterEach);
afterEach(() => resolveConfirmation(false));

const problem = (status: number, detail: string) =>
  ResultExtensions.fail(ApiFailureFactory.create('http', new Response(null, { status }), { status, detail }));
const value = (wrapper: VueWrapper, selector: string) => wrapper.get<HTMLInputElement>(selector).element.value;
const alert = (wrapper: VueWrapper) => wrapper.find('[role="alert"]');

/** Opens the stored collection, at revision 4, in its form. */
async function openCollection() {
  const { wrapper } = await openPage(CollectionsPage);
  await wrapper.get('li button').trigger('click');
  return wrapper;
}
async function deleteIt(wrapper: VueWrapper) {
  await button(wrapper, 'Delete').trigger('click');
  resolveConfirmation(true);
  await flushPromises();
}

beforeEach(() => {
  useCatalogueStore().error.value = null;
  useCatalogueStore().notice.value = null;
  vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ResultExtensions.ok([]));
  vi.spyOn(catalogueApi, 'listCollections').mockResolvedValue(ResultExtensions.ok([storedCollection(4)]));
});

describe('a collection save refused as stale (CF-09)', () => {
  const theirs = storedCollection(5, {
    names: { uz: 'Kuz 2026', ru: 'Осень', en: 'Autumn' },
    description: 'Written elsewhere',
  });

  async function saveStale() {
    const save = vi.spyOn(catalogueApi, 'saveCollection').mockResolvedValueOnce(refusal(409));
    vi.spyOn(catalogueApi, 'getCollection').mockResolvedValue(ResultExtensions.ok(theirs));
    const wrapper = await openCollection();
    await wrapper.get('#c-uz').setValue('Kuzgi');
    await button(wrapper, 'Save').trigger('click');
    await flushPromises();
    return { wrapper, save };
  }

  it('keeps the edit, takes what only they changed, and saves over their revision on request', async () => {
    const { wrapper, save } = await saveStale();
    expect([value(wrapper, '#c-uz'), value(wrapper, '#c-ru'), value(wrapper, '#c-desc')]).toEqual([
      'Kuzgi',
      'Осень',
      'Written elsewhere',
    ]);
    expect(alert(wrapper).text()).toContain('Yours: Kuzgi');
    expect(alert(wrapper).text()).toContain('Theirs: Kuz 2026');
    expect(alert(wrapper).text()).not.toContain('Written elsewhere');
    expect(button(wrapper, 'Save').attributes('disabled')).toBeDefined();

    save.mockResolvedValue(ResultExtensions.ok(storedCollection(6)));
    await button(wrapper, 'Keep mine').trigger('click');
    await flushPromises();
    const [id, body] = save.mock.lastCall!;
    expect([id, body.expectedRevision, body.names.uz, body.names.ru, body.description]).toEqual([
      'kuz',
      5,
      'Kuzgi',
      'Осень',
      'Written elsewhere',
    ]);
    expect(wrapper.find('#c-uz').exists()).toBe(false);
  });

  it('shows their version when the operator takes it', async () => {
    const { wrapper, save } = await saveStale();
    await button(wrapper, 'Take theirs').trigger('click');
    expect(value(wrapper, '#c-uz')).toBe('Kuz 2026');
    expect(alert(wrapper).exists()).toBe(false);
    expect(closesWithQuestion()).toBe(false);
    expect(save).toHaveBeenCalledOnce();
  });

  it('asks nothing when the stored collection already holds the edit', async () => {
    vi.spyOn(catalogueApi, 'saveCollection').mockResolvedValue(refusal(409));
    vi.spyOn(catalogueApi, 'getCollection').mockResolvedValue(
      ResultExtensions.ok(storedCollection(5, { names: { uz: 'Kuzgi', ru: null, en: 'Autumn' } })),
    );
    const wrapper = await openCollection();
    await wrapper.get('#c-uz').setValue('Kuzgi');
    await button(wrapper, 'Save').trigger('click');
    await flushPromises();
    expect(wrapper.find('#c-uz').exists()).toBe(false);
    expect(wrapper.get('li').text()).toContain('Kuzgi');
    expect(useCatalogueStore().error.value).toBeNull();
  });
});

describe('a collection refused for another reason', () => {
  it('gives the server’s sentence and keeps the edits', async () => {
    vi.spyOn(catalogueApi, 'saveCollection').mockResolvedValue(problem(409, "Collection 'kuz' already exists."));
    const read = vi.spyOn(catalogueApi, 'getCollection');
    const { wrapper } = await openPage(CollectionsPage);
    await button(wrapper, 'New collection').trigger('click');
    await wrapper.get('#c-uz').setValue('Kuz');
    await button(wrapper, 'Save').trigger('click');
    await flushPromises();
    expect(useCatalogueStore().error.value).toBe("Collection 'kuz' already exists.");
    expect(value(wrapper, '#c-uz')).toBe('Kuz');
    expect(read).not.toHaveBeenCalled();
  });
});

describe('deleting a collection', () => {
  it('sends the revision it was opened at', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    await createCatalogueApi(httpOver(fetch as unknown as typeof globalThis.fetch)).deleteCollection('kuz', 4);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect([String(url), init.method]).toEqual(['/api/catalogue/collections/kuz?expectedRevision=4', 'DELETE']);
  });

  it('shows what changed elsewhere before it deletes that too', async () => {
    const remove = vi.spyOn(catalogueApi, 'deleteCollection').mockResolvedValueOnce(refusal(409));
    vi.spyOn(catalogueApi, 'getCollection').mockResolvedValue(
      ResultExtensions.ok(storedCollection(5, { isPublished: true })),
    );
    const wrapper = await openCollection();
    await deleteIt(wrapper);
    expect(remove).toHaveBeenLastCalledWith('kuz', 4);
    expect(alert(wrapper).text()).toContain('Delete it anyway, or take their version.');
    expect(alert(wrapper).text()).toContain('Yours: No');
    expect(alert(wrapper).text()).toContain('Theirs: Yes');

    remove.mockResolvedValue(ResultExtensions.ok(undefined));
    vi.mocked(catalogueApi.listCollections).mockResolvedValue(ResultExtensions.ok([]));
    await button(wrapper, 'Delete anyway').trigger('click');
    await flushPromises();
    expect(remove).toHaveBeenLastCalledWith('kuz', 5);
    expect(wrapper.text()).toContain('No collections yet.');
  });

  it('takes a collection somebody else deleted first as deleted', async () => {
    vi.spyOn(catalogueApi, 'deleteCollection').mockResolvedValue(refusal(404));
    const wrapper = await openCollection();
    vi.mocked(catalogueApi.listCollections).mockResolvedValue(ResultExtensions.ok([]));
    await deleteIt(wrapper);
    expect(useCatalogueStore().error.value).toBeNull();
    expect(wrapper.find('#c-uz').exists()).toBe(false);
    expect(wrapper.text()).toContain('No collections yet.');
  });
});

describe('the collection form’s limits', () => {
  it('takes no longer text and no further place than the API', async () => {
    const wrapper = await openCollection();
    expect(['#c-uz', '#c-ru', '#c-en', '#c-desc'].map((id) => wrapper.get(id).attributes('maxlength'))).toEqual([
      '120',
      '120',
      '120',
      '4000',
    ]);
    await wrapper.get('#c-order').setValue('2000000');
    expect(value(wrapper, '#c-order')).toBe('100000');
  });

  it('says when a collection is full', async () => {
    expect(CatalogueLimits.CollectionProducts).toBe(1000);
    vi.spyOn(CatalogueLimits, 'CollectionProducts', 'get').mockReturnValue(2 as never);
    const productIds = ['nimcha-v01', 'nimcha-v02'];
    vi.mocked(catalogueApi.listCollections).mockResolvedValue(
      ResultExtensions.ok([storedCollection(4, { productIds })]),
    );
    const wrapper = await openCollection();
    expect(wrapper.text()).toContain('A collection holds up to 2 products.');
  });
});
