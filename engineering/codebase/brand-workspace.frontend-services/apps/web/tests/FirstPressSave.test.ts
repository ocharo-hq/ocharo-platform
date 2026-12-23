import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import { createCardTemplate } from '@/domain/design/Templates';
import TypedCopyOffer from '@/presentation/common/TypedCopyOffer.vue';

import { productNamed, savedDraft } from './helpers/Commerce';
import { designId, editorAddress, openDesignDesk, savedDesign, type DesignDeskControls } from './helpers/DesignDesk';
import { chooseDeskValue } from './helpers/DeskSelect';
import { openDesk, Org } from './helpers/DeskShell';
import { pointerEvent, typeInto } from './helpers/Fields';

const Typed = 'Maftuna, typed for the name';
let desk: DesignDeskControls | undefined;
let products: Awaited<ReturnType<typeof openDesk>> | undefined;

beforeAll(async () => {
  await import('@/presentation/design/pages/DesignEditorPage.vue');
  await import('@/presentation/commerce/pages/CommercePage.vue');
}, 60_000);
beforeEach(() => sessionStorage.clear());
afterEach(() => {
  resolveConfirmation(false);
  desk?.close();
  desk = undefined;
  products?.close();
  products = undefined;
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

/**
 * A finger's press as WebKit takes it: a button that is off when the finger lands gets no click, whatever turns it on
 * before the finger lifts.
 */
async function tap(target: Element): Promise<void> {
  const isOff = (target as HTMLButtonElement).disabled;
  for (const type of ['pointerdown', 'pointerup']) {
    target.dispatchEvent(pointerEvent(type, 'touch'));
    await flushPromises();
  }
  if (!isOff) (target as HTMLButtonElement).click();
  await flushPromises();
}
const isOff = (target: Element) => (target as HTMLButtonElement).disabled;

async function openCard(): Promise<DesignDeskControls> {
  desk = await openDesignDesk(editorAddress('business-cards', `design=${designId(1)}`), {
    designs: [savedDesign(1, createCardTemplate('labelled', 'en'), 'Card')],
  });
  await desk.wrapper.findAll('.page-tile')[1]!.trigger('click');
  await chooseDeskValue(desk.wrapper, 'Select page element', 'designer-name');
  return desk;
}
const saveDesign = () => desk!.byText('button', 'Save design').element;

describe('the first press on Save design', () => {
  it('saves words their field has not handed over yet', async () => {
    const card = await openCard();
    await tap(saveDesign());
    expect(card.saves()).toHaveLength(0);
    await typeInto(card.wrapper, 'Text', Typed);
    await tap(saveDesign());

    expect(card.saves()).toHaveLength(1);
    expect(JSON.stringify(card.saves()[0]!.body)).toContain(Typed);
    await tap(saveDesign());
    expect(card.saves()).toHaveLength(1);
  });

  it('saves them when it is pressed with no pointer, as a screen reader presses it', async () => {
    const card = await openCard();
    await typeInto(card.wrapper, 'Text', Typed);
    (saveDesign() as HTMLButtonElement).click();
    await flushPromises();
    expect(card.saves()).toHaveLength(1);
    expect(JSON.stringify(card.saves()[0]!.body)).toContain(Typed);
  });

  it('writes no revision for words that are no part of the design', async () => {
    const card = await openCard();
    await card.wrapper.get('.quiet-button').trigger('click');
    const search = card.wrapper.get<HTMLInputElement>('input[type="search"]').element;
    search.value = 'Card';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await flushPromises();
    await tap(saveDesign());
    expect(card.saves()).toHaveLength(0);
  });
});

async function openProducts() {
  products = await openDesk(`/organizations/${Org}/products`, ({ path, method, body }) => {
    if (path.endsWith('/brands'))
      return Response.json({ data: [{ id: 'brand', organizationId: Org, name: 'Ocharo', timeZone: 'UTC' }] });
    if (!path.endsWith('/commerce')) return undefined;
    const { snapshot } = (body ?? {}) as { snapshot?: object };
    const draft = savedDraft(3, (next) => void next.products.push(productNamed('vest', 'Vest')));
    return Response.json({ data: method === 'PUT' ? { ...draft, revision: 4, snapshot } : draft });
  });
  await flushPromises();
  const { wrapper, requests } = products;
  const find = (label: string) => wrapper.findAll('button').find((item) => item.text().startsWith(label))!.element;
  await wrapper
    .findAll('button')
    .find((item) => item.text().startsWith('Vest'))!
    .trigger('click');
  return { wrapper, find, saves: () => requests.filter(({ method }) => method === 'PUT') };
}

describe('the first press on Save draft', () => {
  it('saves sizes their field has not handed over yet', async () => {
    const page = await openProducts();
    expect(isOff(page.find('Save draft'))).toBe(true);
    await typeInto(page.wrapper, 'Sizes, separated by commas', 'M, L, XL');
    await tap(page.find('Save draft'));

    expect(page.saves()).toHaveLength(1);
    expect(page.saves()[0]!.body).toMatchObject({
      snapshot: { products: [{ document: { sizes: ['M', 'L', 'XL'] } }] },
    });
  });

  it('saves nothing when the typed words change nothing', async () => {
    const page = await openProducts();
    await typeInto(page.wrapper, 'Sizes, separated by commas', 'M, ');
    await tap(page.find('Save draft'));
    expect(page.saves()).toHaveLength(0);
  });

  it('moves nothing when the first edit is handed over', async () => {
    const page = await openProducts();
    const bar = () => page.wrapper.get('[data-save-bar]');
    const inBar = () => [...bar().element.querySelectorAll('button, [data-unsaved]')];
    const hidden = () => inBar().map((element) => element.classList.contains('invisible'));
    const clean = inBar();
    expect(clean.map((element) => element.textContent!.trim())).toEqual([
      '· Unsaved changes',
      'Discard changes',
      'Save draft',
    ]);
    expect(hidden()).toEqual([true, true, false]);

    await typeInto(page.wrapper, 'Product name', 'Vest of silk');
    expect(inBar()).toEqual(clean);
    expect(hidden()).toEqual([false, false, false]);
  });

  it('is not moved by the offer of a kept text, whose words keep their place', async () => {
    const offer = mount(TypedCopyOffer, {
      props: { copies: [], savedRevision: 1, typing: false, disabled: false },
    });
    const sentence = () => offer.findAll('span').find((item) => item.text().startsWith('Restore a text to swap'))!;
    expect(sentence().classes()).toContain('invisible');
    await offer.setProps({ typing: true });
    expect(sentence().classes()).not.toContain('invisible');
    offer.unmount();
  });
});
