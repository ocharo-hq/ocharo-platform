import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmation, feedbackBus, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import { createCatalogue } from '@/domain/design/catalogue/CatalogueDocuments';

import { templateAsked } from './helpers/CatalogueTemplates';
import {
  BrandId,
  designId,
  editorAddress,
  openDesignDesk,
  savedDesign,
  type DesignDeskControls,
} from './helpers/DesignDesk';
import { chooseDeskValue } from './helpers/DeskSelect';

let desk: DesignDeskControls | undefined;
/** Whether the shipped catalogues can be reached. */
let isDown = true;
beforeEach(() => {
  isDown = true;
  sessionStorage.clear();
});
afterEach(() => {
  resolveConfirmation(false);
  desk?.close();
  desk = undefined;
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
async function openCatalogue() {
  const metadata = { slug: 'spring', description: '', isActive: true, outputs: { web: false, pdf: true } };
  const snapshot = createCatalogue('Spring', 'en', { ...metadata, web: { theme: 'editorial', pages: [] } }, BrandId);
  desk = await openDesignDesk(editorAddress('catalogue', `design=${designId(1)}&mode=pdf`), {
    designs: [savedDesign(1, snapshot, 'Spring')],
    answer: ({ path }) => (isDown && templateAsked(path) ? Response.error() : undefined),
  });
  const notify = vi.spyOn(feedbackBus, 'notify');
  return {
    ...desk,
    asked: () => desk!.requests.filter(({ path }) => templateAsked(path)).length,
    said: () => notify.mock.calls.map(([toast]) => toast.description),
    reload: vi.spyOn(desk.access, 'reload').mockImplementation(() => {}),
  };
}
const Missed = 'The template did not load. Check your connection, then try again.';
const name = () => desk!.wrapper.get<HTMLInputElement>('input[aria-label="Design name"]');
const offline = () => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

describe('a template that did not load', () => {
  it('is asked for again by the next try, and opens once it is there', async () => {
    const { press, asked, said } = await openCatalogue();
    await press('New from template');
    await vi.waitFor(() => expect(said()).toEqual([Missed]));
    expect(asked()).toBe(1);

    isDown = false;
    await press('New from template');
    await vi.waitFor(() => expect(name().element.value).toContain('2026 collection'));
    expect(asked()).toBe(2);
    expect(confirmation.value).toBeNull();
  });

  it('offers a reload after the second miss, and keeps the unsaved work for it', async () => {
    const { press, reload } = await openCatalogue();
    await name().setValue('Spring, reworked');
    await press('New from template');
    await vi.waitFor(() => expect(desk!.byText('button', 'New from template').attributes('disabled')).toBeUndefined());
    await press('New from template');
    await vi.waitFor(() => expect(confirmation.value?.title).toBe('Load this page again?'));
    expect(confirmation.value?.message).toContain('kept in this tab');
    expect(reload).not.toHaveBeenCalled();

    resolveConfirmation(true);
    await flushPromises();
    expect(reload).toHaveBeenCalledOnce();
    expect(Object.values({ ...sessionStorage }).join()).toContain('Spring, reworked');
  });

  it('never reloads over work that this tab cannot hold', async () => {
    const { press, reload, said } = await openCatalogue();
    await name().setValue('Spring, reworked');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    await press('New from template');
    await flushPromises();
    await press('New from template');
    await vi.waitFor(() => expect(confirmation.value).not.toBeNull());
    resolveConfirmation(true);
    await flushPromises();
    expect(reload).not.toHaveBeenCalled();
    expect(said().at(-1)).toContain('could not be kept');
  });

  it('never offers a reload without a network', async () => {
    const { press, said } = await openCatalogue();
    offline();
    for (const misses of [1, 2, 3]) {
      await press('New from template');
      await vi.waitFor(() => expect(said()).toHaveLength(misses));
      await flushPromises();
    }
    expect(confirmation.value).toBeNull();
    expect(new Set(said())).toEqual(new Set([Missed]));
  });

  it('leaves the open design as it is when its language changes, until a try works', async () => {
    const { wrapper, said, asked } = await openCatalogue();
    await chooseDeskValue(wrapper, 'Catalogue language', 'ru');
    await vi.waitFor(() => expect(said()).toEqual([Missed]));
    expect(desk!.access.dirty.value).toBe(false);

    isDown = false;
    await chooseDeskValue(wrapper, 'Catalogue language', 'ru');
    await vi.waitFor(() => expect(desk!.access.dirty.value).toBe(true));
    expect(asked()).toBe(4);
  });
});
