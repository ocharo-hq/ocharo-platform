import { flushPromises } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { confirmation, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import { createCardTemplate } from '@/domain/design/Templates';

import { designId, editorAddress, openDesignDesk, savedDesign, type DesignDeskControls } from './helpers/DesignDesk';

const cards = editorAddress('business-cards');
/** The address of the card the store saves first. */
const saved = editorAddress('business-cards', `design=${designId(9)}&page=card-front`);
let desk: DesignDeskControls;
afterEach(() => {
  resolveConfirmation(false);
  desk.close();
  vi.unstubAllGlobals();
});

const name = () => desk.wrapper.find<HTMLInputElement>('input[aria-label="Design name"]');
const address = () => window.location.pathname + window.location.search;
const isEmpty = () => vi.waitFor(() => expect(name().exists()).toBe(false));
const opened = (title: string) => vi.waitFor(() => expect(name().element.value).toBe(title));
/** Presses "Business cards" in the sidebar. */
async function pressSection(): Promise<void> {
  await desk.wrapper.get(`nav a[href="${cards}"]`).trigger('click');
  await flushPromises();
}
/** Starts a card from the template at the editor's own address. */
async function startCard(): Promise<void> {
  desk = await openDesignDesk(cards);
  await desk.press('Edit current template');
  await opened('Ocharo · business card');
}
async function saveCard(): Promise<void> {
  await desk.press('Save design');
  await vi.waitFor(() => expect(address()).toBe(saved));
}

describe('the sidebar link of the card editor', () => {
  it('opens the empty editor after the first save, and Back and Forward go between the two', async () => {
    await startCard();
    await saveCard();
    const entries = window.history.length;

    await pressSection();
    await isEmpty();
    expect(confirmation.value).toBeNull();
    expect(address()).toBe(cards);
    expect(window.history.length).toBe(entries + 1);

    window.history.back();
    await opened('Ocharo · business card');
    expect(address()).toBe(saved);
    window.history.forward();
    await isEmpty();
    expect(address()).toBe(cards);
  });

  it('asks before it drops edits, and keeps the card and its address after a no', async () => {
    await startCard();
    await saveCard();
    await name().setValue('Edited');

    await pressSection();
    expect(confirmation.value).not.toBeNull();
    resolveConfirmation(false);
    await flushPromises();
    expect(name().element.value).toBe('Edited');
    expect(address()).toBe(saved);

    await pressSection();
    resolveConfirmation(true);
    await isEmpty();
    expect(confirmation.value).toBeNull();
    expect(address()).toBe(cards);
  });

  it('asks for a card that was never saved too, and adds no second entry of the same address', async () => {
    await startCard();
    const entries = window.history.length;

    await pressSection();
    expect(confirmation.value).not.toBeNull();
    resolveConfirmation(true);
    await isEmpty();
    expect(window.history.length).toBe(entries);
  });

  it('leaves the empty editor alone when nothing is open in it', async () => {
    desk = await openDesignDesk(cards);
    const reads = desk.requests.length;
    await pressSection();
    expect(desk.requests).toHaveLength(reads);
  });
});

describe('a fragment link inside the editor', () => {
  it('keeps the open design and its edits, as the skip link does', async () => {
    const card = savedDesign(1, createCardTemplate('labelled', 'en'), 'Card 1');
    desk = await openDesignDesk(editorAddress('business-cards', `design=${designId(1)}`), { designs: [card] });
    await opened('Card 1');
    await name().setValue('Edited');
    const field = name().element;

    window.location.hash = '#app-shell-main';
    await vi.waitFor(() => expect(desk.router.currentRoute.value.hash).toBe('#app-shell-main'));
    await flushPromises();

    expect(confirmation.value).toBeNull();
    expect(name().element).toBe(field);
    expect(field.value).toBe('Edited');
  });
});
