import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { catalogueApi } from '../src/integration/catalogue';
import { confirmation, resolveConfirmation } from '../src/application/common/UseFeedback';
import { button, closeProducts, field, ok, openProducts, refused, savedProduct, summary } from './helpers/ProductsHost';

const rows = [summary('nimcha-v01'), summary('nimcha-v02', 90000)];
const search = 'input[placeholder="Search by name, ID, fabric or tag"]';
const percentage = 'input[aria-label="Percentage"]';

/** Opens the list with both products selected. */
async function openSelected() {
  const host = await openProducts('/');
  await button(host.wrapper, 'Select all')!.trigger('click');
  return host;
}

async function press(wrapper: VueWrapper, text: string) {
  await button(wrapper, text)!.trigger('click');
  await flushPromises();
}

beforeEach(() => {
  sessionStorage.clear();
  vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ok(rows));
  vi.spyOn(catalogueApi, 'listCollections').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'revisions').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'getProduct').mockResolvedValue(ok(savedProduct(3)));
});
afterEach(() => {
  resolveConfirmation(false);
  closeProducts();
  vi.useRealTimers();
});

describe('bulk changes ask first (CF-16)', () => {
  it('starts with no percentage, and sends a price change only after naming it', async () => {
    const reprice = vi.spyOn(catalogueApi, 'bulkPricing').mockResolvedValue(ok({ changed: 2, skipped: [] }));
    const { wrapper } = await openSelected();
    expect(field(wrapper, percentage)).toBe('');
    expect(button(wrapper, 'Apply (round to 1,000)')!.attributes('disabled')).toBeDefined();

    await wrapper.get(percentage).setValue('10');
    await press(wrapper, 'Apply (round to 1,000)');
    expect(reprice).not.toHaveBeenCalled();
    expect(confirmation.value).toEqual({
      title: 'Change prices',
      confirmLabel: 'Change prices',
      message:
        'Change the price of 2 products by +10% (All bands), rounded to 1 000 UZS? ' +
        'For example, nimcha-v01 goes from 130 000 UZS to 143 000 UZS.',
    });

    resolveConfirmation(false);
    await flushPromises();
    expect(reprice).not.toHaveBeenCalled();

    await press(wrapper, 'Apply (round to 1,000)');
    resolveConfirmation(true);
    await flushPromises();
    expect(reprice).toHaveBeenCalledWith(['nimcha-v01', 'nimcha-v02'], 'percent', 10, 1000, null);
  });

  it('asks before archiving, and not before activating', async () => {
    const status = vi.spyOn(catalogueApi, 'bulkStatus').mockResolvedValue(ok({ changed: 2, skipped: [] }));
    const { wrapper } = await openSelected();

    await press(wrapper, 'Archive');
    expect(status).not.toHaveBeenCalled();
    expect(confirmation.value).toEqual({
      title: 'Archive products',
      confirmLabel: 'Archive',
      message: 'Archive 2 products?',
    });
    resolveConfirmation(true);
    await flushPromises();
    expect(status).toHaveBeenLastCalledWith(['nimcha-v01', 'nimcha-v02'], 'archived');

    await press(wrapper, 'Activate');
    expect(confirmation.value).toBeNull();
    expect(status).toHaveBeenLastCalledWith(['nimcha-v01', 'nimcha-v02'], 'active');
  });

  it('lists what a command left unchanged until it is closed', async () => {
    vi.spyOn(catalogueApi, 'bulkStatus').mockResolvedValue(
      ok({ changed: 1, skipped: ['nimcha-v02: an active product needs a name'] }),
    );
    const { wrapper } = await openSelected();
    await press(wrapper, 'Activate');

    const refusals = wrapper.get('[role="alert"]');
    expect(refusals.text()).toContain('1 products updated. These were left as they were:');
    expect(refusals.findAll('li').map((item) => item.text())).toEqual(['nimcha-v02: an active product needs a name']);
    await refusals.get('button[aria-label="Close"]').trigger('click');
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });

  it.each([
    ['a field map', { errors: { 'nimcha-v02': ['no price recorded'] } }],
    ['a field list', { errors: [{ property: 'nimcha-v02', message: 'no price recorded' }] }],
  ])('shows each product an all-or-nothing refusal names, sent as %s', async (_shape, problem) => {
    vi.spyOn(catalogueApi, 'bulkPricing').mockResolvedValue(refused(422, problem));
    const { wrapper } = await openSelected();
    await wrapper.get(percentage).setValue('-5');
    await press(wrapper, 'Apply (round to 1,000)');
    resolveConfirmation(true);
    await flushPromises();

    const refusals = wrapper.get('[role="alert"]');
    expect(refusals.text()).toContain('No product was changed:');
    expect(refusals.text()).toContain('nimcha-v02: no price recorded');
    expect(catalogueApi.listProducts).toHaveBeenCalledTimes(2);
  });
});

describe('the duplicate button (CF-25)', () => {
  it('shows without hover on a touch screen', async () => {
    const { wrapper } = await openProducts('/');

    expect(wrapper.get('button[aria-label="Duplicate nimcha-v01"]').classes()).toContain('pointer-coarse:opacity-100');
  });
});

describe('the list as it was left (CG-05)', () => {
  it('reads its filters from the address and writes them back', async () => {
    const { wrapper, router } = await openProducts('/?q=vest&status=active');
    expect(catalogueApi.listProducts).toHaveBeenLastCalledWith({ q: 'vest', status: 'active' }, expect.anything());
    expect(field(wrapper, search)).toBe('vest');

    await wrapper.get('select[aria-label="Status"]').setValue('draft');
    await vi.waitFor(() => expect(router.currentRoute.value.query).toEqual({ q: 'vest', status: 'draft' }));

    await router.push('/');
    await flushPromises();
    expect(field(wrapper, search)).toBe('');
  });

  it('steps back from a product to the same filters and rows, shown before they are read again', async () => {
    const { wrapper, router } = await openProducts('/?q=vest');
    await wrapper.get('a[href="/products/nimcha-v01"]').trigger('click', { button: 0 });
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/products/nimcha-v01'));
    await flushPromises();
    // The next read never answers, so what shows afterwards is what was kept.
    vi.mocked(catalogueApi.listProducts).mockReturnValue(new Promise(() => {}));

    await wrapper.get('.catalogue-product-body a').trigger('click', { button: 0 });
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/?q=vest'));
    await flushPromises();

    expect(field(wrapper, search)).toBe('vest');
    expect(wrapper.findAll('.catalogue-products-grid > li')).toHaveLength(2);
    // Stepping back, not opening the list anew, is what lets the router restore the scroll.
    expect(window.history.state.forward).toBe('/products/nimcha-v01');
  });

  it('asks before stepping back with unsaved edits, and returns to the same filters once confirmed', async () => {
    const { wrapper, router } = await openProducts('/?q=vest');
    await wrapper.get('a[href="/products/nimcha-v01"]').trigger('click', { button: 0 });
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/products/nimcha-v01'));
    await flushPromises();
    await wrapper.get('#design').setValue('family-a');
    const back = () => wrapper.get('.catalogue-product-body a').trigger('click', { button: 0 });

    await back();
    await vi.waitFor(() => expect(confirmation.value).not.toBeNull());
    resolveConfirmation(false);
    await vi.waitFor(() => expect(window.location.pathname).toBe('/products/nimcha-v01'));
    expect(field(wrapper, '#design')).toBe('family-a');

    await back();
    await vi.waitFor(() => expect(confirmation.value).not.toBeNull());
    resolveConfirmation(true);
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/?q=vest'));
    await flushPromises();
    expect(field(wrapper, search)).toBe('vest');
    expect(sessionStorage.getItem('ocharo-catalogue-product:nimcha-v01')).toBeNull();
  });
});
