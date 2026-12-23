import { enableAutoUnmount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import { useCatalogueStore } from '../src/application/catalogue';
import { PriceCommitDelayMs } from '../src/application/catalogue/UsePriceSheet';
import { confirmation, resolveConfirmation } from '../src/application/common/UseFeedback';
import type { ProductDetail } from '../src/domain/catalogue/CatalogueModels';
import { catalogueApi } from '../src/integration/catalogue';
import PricingPage from '../src/presentation/catalogue/PricingPage.vue';
import { OwnerUser, personalKey, publishSession } from './helpers/IdentitySessions';
import { savedProduct, summary } from './helpers/ProductsHost';
import { button, openPage, refusal } from './helpers/SheetPages';

enableAutoUnmount(afterEach);

const ok = ResultExtensions.ok;
const Kept = personalKey('prices');
/** The product as the server holds it, which every save changes the way the API does. */
let stored: ProductDetail;
let update: MockInstance<typeof catalogueApi.updateProduct>;

/** Has a colleague save the two prices. */
function serve(retail: number, wholesale = 100000) {
  stored = savedProduct((stored?.revision ?? 2) + 1, ({ pricing }) => {
    pricing!.tiers[0]!.unitPrice = retail;
    pricing!.tiers[1]!.unitPrice = wholesale;
  });
}
/** Leaves a price an earlier visit typed over `over`. */
const leave = (value: number, over?: number | null) =>
  sessionStorage.setItem(Kept, JSON.stringify([{ productId: 'nimcha-v01', band: 'retail', value, over }]));
const open = () => openPage(PricingPage, true);
const cell = (page: VueWrapper, band = 'Retail') =>
  page.get<HTMLInputElement>(`input[aria-label="${band} price for nimcha-v01"]`);
async function wait() {
  await vi.advanceTimersByTimeAsync(PriceCommitDelayMs);
  await flushPromises();
}
async function press(page: VueWrapper, name: string) {
  await button(page, name).trigger('click');
  await wait();
}
const sent = () => update.mock.calls.map(([, input]) => [input.expectedRevision, input.pricing?.tiers[0]?.unitPrice]);
const choice = (page: VueWrapper) => page.findAll('tbody [role="alert"]').map((item) => item.text());

beforeEach(() => {
  sessionStorage.clear();
  useCatalogueStore().error.value = null;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  stored = savedProduct(2);
  serve(150000);
  vi.spyOn(catalogueApi, 'listProducts').mockImplementation(async () => {
    const [retail, wholesale] = stored.document.pricing!.tiers.map(({ unitPrice }) => unitPrice);
    return ok([{ ...summary('nimcha-v01', retail), wholesalePrice: wholesale!, revision: stored.revision }]);
  });
  vi.spyOn(catalogueApi, 'getProduct').mockImplementation(async () => ok(structuredClone(stored)));
  update = vi.spyOn(catalogueApi, 'updateProduct').mockImplementation(async (_id, input) => {
    stored = { ...stored, revision: stored.revision + 1, document: { ...stored.document, pricing: input.pricing } };
    return ok(structuredClone(stored));
  });
});
afterEach(() => {
  resolveConfirmation(false);
  vi.useRealTimers();
});

describe('a price kept from an earlier visit', () => {
  it('is saved by the press of its author while nobody changed the stored one', async () => {
    leave(200000, 150000);
    const { wrapper } = await open();
    expect(wrapper.get('[role="alert"]').text()).toContain(
      'Restoring saves them as draft prices: Nimcha · 1 piece · 200 000 UZS',
    );
    await wait();
    expect(update).not.toHaveBeenCalled();
    await press(wrapper, 'Restore changes');
    expect(sent()).toEqual([[3, 200000]]);
    expect(cell(wrapper).element.value).toBe('200000');
  });

  it('names both amounts when a colleague changed it since, and Take theirs saves nothing', async () => {
    leave(200000, 150000);
    serve(175000);
    const { wrapper } = await open();
    expect(wrapper.get('[role="alert"]').text()).toContain(
      'Changed elsewhere since, so you choose after restoring: Nimcha · 1 piece: yours 200 000 UZS, now 175 000 UZS',
    );
    await press(wrapper, 'Restore changes');
    expect(choice(wrapper)).toEqual([expect.stringMatching(/1 piece\s*Yours: 200 000 UZS\s*Theirs: 175 000 UZS/)]);
    expect(cell(wrapper).element.disabled).toBe(true);
    await press(wrapper, 'Take theirs');
    expect(update).not.toHaveBeenCalled();
    expect([cell(wrapper).element.value, choice(wrapper)]).toEqual(['175000', []]);
    expect(cell(wrapper).element.disabled).toBe(false);
    expect(document.activeElement).toBe(cell(wrapper).element);
  });

  it('asks again when the stored price changes once more before Keep mine', async () => {
    leave(200000, 150000);
    serve(175000);
    const { wrapper } = await open();
    await press(wrapper, 'Restore changes');
    serve(180000, 90000);
    await press(wrapper, 'Keep mine');
    expect(update).not.toHaveBeenCalled();
    expect(choice(wrapper)[0]).toContain('Theirs: 180 000 UZS');
    await press(wrapper, 'Keep mine');
    expect(sent()).toEqual([[5, 200000]]);
    expect(document.activeElement).toBe(cell(wrapper).element);
    expect(cell(wrapper, 'Wholesale').element.value).toBe('90000');
  });

  it('that names no earlier price asks for the choice as well', async () => {
    leave(200000);
    const { wrapper } = await open();
    await press(wrapper, 'Restore changes');
    expect(update).not.toHaveBeenCalled();
    expect(choice(wrapper)[0]).toContain('Theirs: 150 000 UZS');
  });
});

describe('a price typed on the open page', () => {
  /** Types a price and has the session end before it is stored. */
  async function typeAndEnd() {
    const { wrapper, router } = await open();
    await cell(wrapper).setValue('200000');
    publishSession(null);
    await wait();
    publishSession(OwnerUser);
    await wait();
    return { wrapper, router };
  }

  it('waits for a press after the same person signed in again, then meets a colleague’s price', async () => {
    const { wrapper } = await typeAndEnd();
    serve(175000);
    expect(update).not.toHaveBeenCalled();
    expect(wrapper.get('[role="alert"]').text()).toContain('200 000 UZS');
    await press(wrapper, 'Restore changes');
    expect(update).not.toHaveBeenCalled();
    expect(choice(wrapper)[0]).toMatch(/Yours: 200 000 UZS\s*Theirs: 175 000 UZS/);
  });

  it('is saved by that press while the stored one is as it was, or dropped by the other', async () => {
    const { wrapper } = await typeAndEnd();
    await press(wrapper, 'Discard changes');
    expect([cell(wrapper).element.value, sent()]).toEqual(['150000', []]);
    await cell(wrapper).setValue('210000');
    publishSession(null);
    await flushPromises();
    publishSession(OwnerUser);
    await wait();
    await press(wrapper, 'Restore changes');
    expect(sent()).toEqual([[3, 210000]]);
  });

  it('waits as well when the save itself was refused for the ended session', async () => {
    update.mockResolvedValueOnce(refusal(401));
    const { wrapper } = await open();
    await cell(wrapper).setValue('200000');
    await wait();
    publishSession(null);
    await flushPromises();
    publishSession(OwnerUser);
    await wait();
    expect(update).toHaveBeenCalledOnce();
    expect(useCatalogueStore().error.value).toBeNull();
    await press(wrapper, 'Restore changes');
    expect(sent()).toEqual([
      [3, 200000],
      [3, 200000],
    ]);
  });

  it('is asked about before the page is left, and leaving saves nothing', async () => {
    const { router } = await typeAndEnd();
    void router.push('/elsewhere');
    await flushPromises();
    expect(confirmation.value).not.toBeNull();
    resolveConfirmation(true);
    await wait();
    expect(router.currentRoute.value.path).toBe('/elsewhere');
    expect(update).not.toHaveBeenCalled();
  });

  it('meets a colleague’s price in the same choice', async () => {
    const { wrapper } = await open();
    serve(175000);
    await cell(wrapper).setValue('200000');
    await wait();
    expect(update).not.toHaveBeenCalled();
    expect(choice(wrapper)[0]).toMatch(/Yours: 200 000 UZS\s*Theirs: 175 000 UZS/);
  });

  it('keeps that choice over an ended session, without a second question', async () => {
    const { wrapper } = await open();
    serve(175000);
    await cell(wrapper).setValue('200000');
    await wait();
    publishSession(null);
    await flushPromises();
    publishSession(OwnerUser);
    await wait();
    expect(wrapper.findAll('button').map((item) => item.text())).not.toContain('Restore changes');
    await press(wrapper, 'Keep mine');
    expect(sent()).toEqual([[4, 200000]]);
  });

  it('is not saved over it after the page was left either, and a notice says so', async () => {
    const { wrapper, router } = await open();
    serve(190000);
    await cell(wrapper).setValue('200000');
    await router.push('/elsewhere');
    await wait();
    expect(update).not.toHaveBeenCalled();
    expect(useCatalogueStore().error.value).toBe(
      'Price for nimcha-v01 was not saved. It changed elsewhere to 190 000 UZS.',
    );
  });
});
