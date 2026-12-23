import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { catalogueApi } from '../src/integration/catalogue';
import { confirmation, resolveConfirmation } from '../src/application/common/UseFeedback';
import { personalKey } from './helpers/IdentitySessions';
import {
  button,
  closeProducts,
  field,
  ok,
  openProducts,
  refused,
  savedProduct,
  stale,
  summary,
} from './helpers/ProductsHost';

const ProductPath = '/products/nimcha-v01';
const CopyKey = personalKey('product:nimcha-v01');
const copySection = '[aria-labelledby="copy-heading"]';

/** The name input of the copy section: its first text field. */
function nameInput(wrapper: VueWrapper) {
  return wrapper.get(copySection).findAll('input:not([type="checkbox"])')[0]!;
}

async function save(wrapper: VueWrapper) {
  await button(wrapper, 'Save')!.trigger('click');
  await flushPromises();
}

beforeEach(() => {
  sessionStorage.clear();
  vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ok([summary('nimcha-v01')]));
  vi.spyOn(catalogueApi, 'listCollections').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'revisions').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'getProduct').mockResolvedValue(ok(savedProduct(3)));
});
afterEach(() => {
  resolveConfirmation(false);
  closeProducts();
});

/** Makes the person's edits, then has the save meet revision 4, which changed other fields and one of theirs. */
async function meetConflict() {
  const theirs = () =>
    savedProduct(4, (document) => {
      document.notes = 'Their note';
      document.sortOrder = 9;
      document.locales.ru.name = 'Новый жилет';
    });
  const read = vi.mocked(catalogueApi.getProduct);
  read.mockResolvedValueOnce(ok(savedProduct(3))).mockResolvedValue(ok(theirs()));
  const update = vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValueOnce(stale());
  const host = await openProducts(ProductPath);
  const { wrapper } = host;
  await wrapper.get('#design').setValue('family-a');
  await wrapper.get('#sort').setValue('5');
  await nameInput(wrapper).setValue('My waistcoat');
  await save(wrapper);
  return { ...host, update };
}

describe('a save that met another (CF-09)', () => {
  it('keeps the edits and names the fields that differ, with who changed each', async () => {
    const { wrapper, update } = await meetConflict();

    expect(catalogueApi.getProduct).toHaveBeenCalledTimes(2);
    expect(field(wrapper, '#design')).toBe('family-a');
    expect((nameInput(wrapper).element as HTMLInputElement).value).toBe('My waistcoat');
    const panel = wrapper.get('.product-conflict');
    expect(panel.text()).toContain('now at revision 4');
    const rows = panel.findAll('li').map((row) => row.text().replace(/\s+/g, ' '));
    expect(rows).toEqual([
      'Display order: changed by both',
      'Design family: changed by you',
      'Internal note (not printed): changed by them',
      'Product text · Русский: changed by them',
      'Product text · English: changed by you',
    ]);
    // Saving again cannot succeed, so the choice comes first.
    expect(button(wrapper, 'Save')!.attributes('disabled')).toBeDefined();
    expect(update).toHaveBeenCalledOnce();
  });

  it('saves mine on the new revision and leaves the fields only they changed as they saved them', async () => {
    const { wrapper, update } = await meetConflict();
    update.mockResolvedValue(ok(savedProduct(5)));

    await button(wrapper, 'Keep mine')!.trigger('click');
    await flushPromises();

    expect(update).toHaveBeenCalledTimes(2);
    const sent = update.mock.calls[1]![1];
    expect(sent.expectedRevision).toBe(4);
    expect(sent.designId).toBe('family-a');
    expect(sent.sortOrder).toBe(5);
    expect(sent.locales.en).toMatchObject({ name: 'My waistcoat', status: 'draft' });
    expect(sent.notes).toBe('Their note');
    expect(sent.locales.ru.name).toBe('Новый жилет');
    expect(wrapper.find('.product-conflict').exists()).toBe(false);
  });

  it('takes theirs without writing', async () => {
    const { wrapper, update } = await meetConflict();

    await button(wrapper, 'Take theirs')!.trigger('click');
    await flushPromises();

    expect(update).toHaveBeenCalledOnce();
    expect(field(wrapper, '#design')).toBe('');
    expect(field(wrapper, '#sort')).toBe('9');
    expect(wrapper.text()).toContain('Revision 4');
    expect(wrapper.text()).toContain('All changes saved');
    expect(sessionStorage.getItem(CopyKey)).toBeNull();
  });

  it('offers no choice when the refusal brought no newer revision', async () => {
    vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(
      refused(409, { detail: 'Another save is finishing. Reload and retry.', reason: 'busy' }),
    );
    const { wrapper } = await openProducts(ProductPath);
    await wrapper.get('#design').setValue('family-a');
    await save(wrapper);

    expect(wrapper.find('.product-conflict').exists()).toBe(false);
    expect(field(wrapper, '#design')).toBe('family-a');
    expect(button(wrapper, 'Save')!.attributes('disabled')).toBeUndefined();
  });
});

describe('looking at another content language (CF-13)', () => {
  it('writes nothing until text is entered', async () => {
    const update = vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(ok(savedProduct(4)));
    const { wrapper } = await openProducts(ProductPath);

    await wrapper.get('select[aria-label="Content language"]').setValue('kk');
    await flushPromises();
    expect((nameInput(wrapper).element as HTMLInputElement).value).toBe('');
    expect(wrapper.text()).toContain('All changes saved');
    expect(button(wrapper, 'Save')!.attributes('disabled')).toBeDefined();

    await nameInput(wrapper).setValue('Жилет');
    await save(wrapper);
    expect(update.mock.calls[0]![1].locales.additional?.kk).toMatchObject({ name: 'Жилет', status: 'draft' });
  });
});

describe('the recovery copy of a product (CG-02)', () => {
  it('offers the edits a reload or a crash left, and drops the copy once they are saved', async () => {
    const update = vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(ok(savedProduct(4)));
    const first = await openProducts(ProductPath);
    await first.wrapper.get('#design').setValue('family-a');
    closeProducts(first);
    expect(sessionStorage.getItem(CopyKey)).toContain('family-a');

    const { wrapper } = await openProducts(ProductPath);
    expect(wrapper.get('.product-recovery').text()).toContain('were not saved');
    // The editor waits for the answer, so typing cannot overwrite the kept copy.
    expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined();
    await button(wrapper, 'Restore changes')!.trigger('click');
    await flushPromises();
    expect(field(wrapper, '#design')).toBe('family-a');
    expect(wrapper.text()).toContain('Unsaved changes');

    await save(wrapper);
    expect(update.mock.calls[0]![1].designId).toBe('family-a');
    expect(sessionStorage.getItem(CopyKey)).toBeNull();
  });

  it('writes the copy when the tab is hidden for good', async () => {
    const { wrapper } = await openProducts(ProductPath);
    await wrapper.get('#design').setValue('family-a');
    await flushPromises();
    window.dispatchEvent(new Event('pagehide'));
    expect(sessionStorage.getItem(CopyKey)).toContain('family-a');
  });

  it('shows what differs when the product was saved after the kept edits began', async () => {
    const first = await openProducts(ProductPath);
    await first.wrapper.get('#design').setValue('family-a');
    closeProducts(first);
    vi.mocked(catalogueApi.getProduct).mockResolvedValue(
      ok(
        savedProduct(4, (document) => {
          document.notes = 'Their note';
        }),
      ),
    );
    const update = vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(ok(savedProduct(5)));

    const { wrapper } = await openProducts(ProductPath);
    await button(wrapper, 'Restore changes')!.trigger('click');
    await flushPromises();
    expect(wrapper.get('.product-conflict').text()).toContain('Design family: changed by you');
    await button(wrapper, 'Keep mine')!.trigger('click');
    await flushPromises();
    expect(update.mock.calls[0]![1]).toMatchObject({
      expectedRevision: 4,
      designId: 'family-a',
      notes: 'Their note',
    });
  });

  it('recovers a product that was never saved', async () => {
    const first = await openProducts('/products/new');
    await nameInput(first.wrapper).setValue('New waistcoat');
    closeProducts(first);

    const { wrapper } = await openProducts('/products/new');
    await button(wrapper, 'Restore changes')!.trigger('click');
    await flushPromises();
    expect((nameInput(wrapper).element as HTMLInputElement).value).toBe('New waistcoat');
  });

  it('leaves no copy behind once a new product is created, and moves to its address unasked', async () => {
    const create = vi.spyOn(catalogueApi, 'createProduct').mockResolvedValue(ok(savedProduct(1)));
    const { wrapper, router } = await openProducts('/products/new');
    await nameInput(wrapper).setValue('New waistcoat');
    await save(wrapper);

    expect(create).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe(ProductPath));
    await flushPromises();
    expect(confirmation.value).toBeNull();
    expect(sessionStorage.length).toBe(0);
    expect(wrapper.find('.product-recovery').exists()).toBe(false);
  });

  it('forgets the edits once the person confirms leaving them, and keeps them when they stay', async () => {
    const { wrapper, router } = await openProducts(ProductPath);
    await wrapper.get('#design').setValue('family-a');
    await flushPromises();
    window.dispatchEvent(new Event('pagehide'));

    await router.push('/elsewhere');
    await flushPromises();
    expect(confirmation.value?.message).toBe('Discard unsaved changes?');
    resolveConfirmation(false);
    await flushPromises();
    expect(router.currentRoute.value.path).toBe(ProductPath);
    expect(sessionStorage.getItem(CopyKey)).toContain('family-a');

    await router.push('/elsewhere');
    await flushPromises();
    resolveConfirmation(true);
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/elsewhere'));
    await flushPromises();
    expect(sessionStorage.getItem(CopyKey)).toBeNull();
  });
});

describe('the list behind a product (CO-08)', () => {
  it('reads no list or collections for a product opened by its address', async () => {
    const { wrapper } = await openProducts(ProductPath);

    expect(catalogueApi.listProducts).not.toHaveBeenCalled();
    expect(catalogueApi.listCollections).not.toHaveBeenCalled();
    expect(wrapper.find('.catalogue-products-grid').exists()).toBe(false);
  });

  it('shows the list it was opened from without reading it again', async () => {
    const { wrapper, router } = await openProducts('/');
    expect(catalogueApi.listProducts).toHaveBeenCalledOnce();

    await wrapper.get(`a[href="${ProductPath}"]`).trigger('click', { button: 0 });
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe(ProductPath));
    await flushPromises();

    expect(wrapper.get('[inert] .catalogue-products-grid').text()).toContain('nimcha-v01');
    expect(catalogueApi.listProducts).toHaveBeenCalledOnce();
    expect(catalogueApi.listCollections).toHaveBeenCalledOnce();
  });
});
