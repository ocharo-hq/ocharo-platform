import { enableAutoUnmount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import { useCatalogueStore } from '../src/application/catalogue';
import { PriceCommitDelayMs } from '../src/application/catalogue/UsePriceSheet';
import { resolveConfirmation } from '../src/application/common/UseFeedback';
import type { ProductDetail } from '../src/domain/catalogue/CatalogueModels';
import { catalogueApi } from '../src/integration/catalogue';
import PricingPage from '../src/presentation/catalogue/PricingPage.vue';
import { OtherUser, personalKey, publishSession } from './helpers/IdentitySessions';
import { savedProduct, summary } from './helpers/ProductsHost';
import { button, deferred, openPage, refusal, stale } from './helpers/SheetPages';

enableAutoUnmount(afterEach);

type Saved = Awaited<ReturnType<typeof catalogueApi.updateProduct>>;

const ok = ResultExtensions.ok;
const lost = () => ResultExtensions.fail(ApiFailureFactory.create('transport'));
const Ids = ['nimcha-v01', 'nimcha-v02', 'nimcha-v03'] as const;
/** The products as the server holds them. */
let stored: Map<string, ProductDetail>;
let read: MockInstance<typeof catalogueApi.getProduct>;
let update: MockInstance<typeof catalogueApi.updateProduct>;

/** Has a colleague save a product's two prices. */
function serve(id: string, retail: number, wholesale = 100000) {
  const detail = savedProduct((stored.get(id)?.revision ?? 2) + 1, ({ pricing }) => {
    pricing!.tiers[0]!.unitPrice = retail;
    pricing!.tiers[1]!.unitPrice = wholesale;
  });
  stored.set(id, { ...detail, document: { ...detail.document, id } });
}
const open = () => openPage(PricingPage, true);
const cell = (page: VueWrapper, id: string = Ids[0], band = 'Retail') =>
  page.get<HTMLInputElement>(`input[aria-label="${band} price for ${id}"]`);
async function wait() {
  await vi.advanceTimersByTimeAsync(PriceCommitDelayMs);
  await flushPromises();
}
async function press(page: VueWrapper, name: string) {
  await button(page, name).trigger('click');
  await wait();
}
/** The prices this tab keeps, each as its cell and value. */
const kept = () =>
  (JSON.parse(sessionStorage.getItem(personalKey('prices')) ?? '[]') as Record<string, unknown>[]).map(
    ({ productId, band, value }) => [productId, band, value],
  );
/** The saves sent, each as the revision it went over and the unit price. */
const sent = () => update.mock.calls.map(([, input]) => [input.expectedRevision, input.pricing?.tiers[0]?.unitPrice]);
const save = async (id: string, input: Parameters<typeof catalogueApi.updateProduct>[1]): Promise<Saved> => {
  const before = stored.get(id)!;
  stored.set(id, {
    ...before,
    revision: before.revision + 1,
    document: { ...before.document, pricing: input.pricing },
  });
  return ok(structuredClone(stored.get(id)!));
};

beforeEach(() => {
  sessionStorage.clear();
  useCatalogueStore().error.value = null;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  stored = new Map();
  for (const id of Ids) serve(id, 150000);
  vi.spyOn(catalogueApi, 'listProducts').mockImplementation(async () =>
    ok(
      Ids.map((id) => {
        const { document, revision } = stored.get(id)!;
        const [retail, wholesale] = document.pricing!.tiers.map(({ unitPrice }) => unitPrice);
        return { ...summary(id, retail), wholesalePrice: wholesale!, revision };
      }),
    ),
  );
  read = vi.spyOn(catalogueApi, 'getProduct').mockImplementation(async (id) => ok(structuredClone(stored.get(id)!)));
  update = vi.spyOn(catalogueApi, 'updateProduct').mockImplementation(save);
});
afterEach(() => {
  resolveConfirmation(false);
  vi.useRealTimers();
});

describe('a price whose save gets no answer', () => {
  it('stays kept with every other that waited when the page is reloaded', async () => {
    const answers = [deferred<Saved>(), deferred<Saved>()];
    update.mockReturnValueOnce(answers[0]!.promise).mockReturnValueOnce(answers[1]!.promise);
    const { wrapper } = await open();
    const typed = [
      [Ids[0], 'Retail', '200000'],
      [Ids[0], 'Wholesale', '90000'],
      [Ids[1], 'Retail', '210000'],
    ] as const;
    for (const [id, band, value] of typed) {
      await cell(wrapper, id, band).setValue(value);
      await wait();
    }
    // A reload aborts what is on its way, and nothing after it is answered either.
    read.mockResolvedValue(lost());
    for (const answer of answers) answer.resolve(lost());
    await wait();
    const all = [
      [Ids[0], 'retail', 200000],
      [Ids[0], 'wholesale', 90000],
      [Ids[1], 'retail', 210000],
    ];
    expect(kept()).toEqual(all);
    window.dispatchEvent(new Event('pagehide'));
    wrapper.unmount();
    read.mockImplementation(async (id) => ok(structuredClone(stored.get(id)!)));
    const { wrapper: reloaded } = await open();
    const offer = reloaded.get('[role="alert"]').text();
    for (const amount of ['200 000 UZS', '90 000 UZS', '210 000 UZS']) expect(offer).toContain(amount);
  });

  it('is not called changed elsewhere when it did reach the server', async () => {
    update.mockImplementationOnce(async (id, input) => {
      await save(id, input);
      return lost();
    });
    const { wrapper } = await open();
    await cell(wrapper).setValue('200000');
    await cell(wrapper, Ids[0], 'Wholesale').setValue('90000');
    await wait();
    expect(wrapper.get('[role="alert"]').text()).not.toContain('Changed elsewhere');
    await press(wrapper, 'Restore changes');
    expect([update.mock.calls.length, kept()]).toEqual([2, []]);
  });

  it.each([502, 503])('stays kept when Restore changes meets a %i, and the next press saves it', async (status) => {
    sessionStorage.setItem(
      personalKey('prices'),
      JSON.stringify([{ productId: Ids[0], band: 'retail', value: 200000, over: 150000 }]),
    );
    read.mockResolvedValue(refusal(status));
    const { wrapper } = await open();
    await press(wrapper, 'Restore changes');
    expect([cell(wrapper).element.value, kept()]).toEqual(['200000', [[Ids[0], 'retail', 200000]]]);
    expect(useCatalogueStore().error.value).toContain(`Price for ${Ids[0]} was not saved.`);
    read.mockImplementation(async (id) => ok(structuredClone(stored.get(id)!)));
    await press(wrapper, 'Restore changes');
    expect([sent(), kept()]).toEqual([[[3, 200000]], []]);
  });
});

describe('a save refused as stale', () => {
  it('saves the price over a later save that left it alone, without a question', async () => {
    update.mockImplementationOnce(async () => {
      serve(Ids[0], 150000, 90000);
      return stale();
    });
    const { wrapper } = await open();
    await cell(wrapper).setValue('200000');
    await wait();
    expect(sent()).toEqual([
      [3, 200000],
      [4, 200000],
    ]);
    expect([cell(wrapper).element.value, cell(wrapper, Ids[0], 'Wholesale').element.value]).toEqual([
      '200000',
      '90000',
    ]);
  });

  it('is not sent again once another person holds the tab', async () => {
    update.mockImplementationOnce(async () => {
      publishSession(OtherUser);
      serve(Ids[0], 150000, 90000);
      return stale();
    });
    const { wrapper } = await open();
    await cell(wrapper).setValue('200000');
    await wait();
    expect(update).toHaveBeenCalledOnce();
  });
});

describe('Take theirs', () => {
  it('shows the price stored now, not the one the choice was made of', async () => {
    const { wrapper } = await open();
    serve(Ids[0], 175000);
    await cell(wrapper).setValue('200000');
    await wait();
    serve(Ids[0], 180000);
    await press(wrapper, 'Take theirs');
    expect([cell(wrapper).element.value, sent()]).toEqual(['180000', []]);
  });
});
