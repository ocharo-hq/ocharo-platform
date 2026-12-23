import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmation, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import { createCardTemplate } from '@/domain/design/Templates';

import { productNamed, savedDraft } from './helpers/Commerce';
import { designId, editorAddress, openDesignDesk, savedDesign } from './helpers/DesignDesk';
import { openDesk, Org, type DeskAnswer } from './helpers/DeskShell';
import { fieldValue, typeInto } from './helpers/Fields';
import { openReloadedPage } from './helpers/ReloadedPage';

const Typed = 'Typed and never left';
const signedOut = { isAuthenticated: false };
let desk: Pick<Awaited<ReturnType<typeof openDesk>>, 'wrapper' | 'access' | 'router' | 'close'> | undefined;

const answer: DeskAnswer = ({ path }) => {
  if (path === '/api/identity/session') return Response.json({ data: signedOut });
  if (path.endsWith('/brands'))
    return Response.json({ data: [{ id: 'brand', organizationId: Org, name: 'Ocharo', timeZone: 'UTC' }] });
  if (path.endsWith('/commerce'))
    return Response.json({
      data: savedDraft(3, (snapshot) => void snapshot.products.push(productNamed('vest', 'Vest'))),
    });
  return undefined;
};
const openCard = async () => {
  desk = await openDesignDesk(editorAddress('business-cards', `design=${designId(1)}`), {
    designs: [savedDesign(1, createCardTemplate('labelled', 'en'), 'Card')],
    answer: (request) => (request.path === '/api/identity/session' ? answer(request) : undefined),
  });
};
const button = (label: string) => desk!.wrapper.findAll('button').find((item) => item.text().startsWith(label));
async function press(label: string): Promise<void> {
  await button(label)!.trigger('click');
  await flushPromises();
}
const openProduct = async () => {
  desk = await openDesk(`/organizations/${Org}/products`, answer);
  await flushPromises();
  await press('Vest');
};
/** Ends the session as another window's sign-out is noticed; answers what the sign-in page says. */
async function endSession(): Promise<string> {
  window.dispatchEvent(new Event('focus'));
  await flushPromises();
  expect(desk!.access.invalidated.value).toBe(true);
  const { state } = window.history;
  desk!.close();
  desk = undefined;
  window.history.replaceState(state, '');
  const page = await openReloadedPage(signedOut);
  page.close();
  return page.line;
}

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  resolveConfirmation(false);
  desk?.close();
  desk = undefined;
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('text in a field that still has the focus', () => {
  it('is kept with the design when the session ends, alone and beside another edit', async () => {
    for (const isAlone of [true, false]) {
      sessionStorage.clear();
      await openCard();
      if (!isAlone) await desk!.wrapper.get('input[aria-label="Design name"]').setValue('Renamed');
      await typeInto(desk!.wrapper, 'Page name', Typed);
      expect(await endSession()).toContain('Sign in again to get it back');

      await openCard();
      await press('Restore as new copy');
      expect(fieldValue(desk!.wrapper, 'Page name')).toBe(Typed);
      desk!.close();
    }
  });

  it('is kept with the product when the session ends', async () => {
    await openProduct();
    await typeInto(desk!.wrapper, 'Sizes, separated by commas', 'M, 42–44');
    expect(await endSession()).toContain('Sign in again to get it back');

    await openProduct();
    await press('Restore the text');
    expect(fieldValue(desk!.wrapper, 'Sizes, separated by commas')).toBe('M, 42–44');
  });

  it('is asked about before the page is left', async () => {
    await openCard();
    await typeInto(desk!.wrapper, 'Page name', Typed);
    const closing = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(true);
    desk!.close();

    await openCard();
    await typeInto(desk!.wrapper, 'Page name', Typed);
    void desk!.access.navigate(`/organizations/${Org}/brands`);
    await flushPromises();
    expect(confirmation.value).not.toBeNull();
    resolveConfirmation(false);
    await flushPromises();
    expect(fieldValue(desk!.wrapper, 'Page name')).toBe(Typed);
  });

  it('is no edit when the field was left as it was', async () => {
    await openProduct();
    await typeInto(desk!.wrapper, 'Sizes, separated by commas', 'M, ');
    window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    expect(desk!.access.dirty.value).toBe(false);
  });
});
