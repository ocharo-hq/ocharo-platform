import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveConfirmation } from '../src/application/common/UseFeedback';
import { catalogueApi } from '../src/integration/catalogue';
import { mountCatalogue, SelectStub } from './helpers/CatalogueApp';
import { ok, refused, savedProduct, stale, summary } from './helpers/ProductsHost';

let wrapper: VueWrapper;

async function openEditor() {
  wrapper = (await mountCatalogue('/products/nimcha-v01', { stubs: { CatalogueSelect: SelectStub } })).wrapper;
  await flushPromises();
}
const dialog = () => document.querySelector('[role="dialog"]')!;
const command = (text: string) =>
  [...dialog().querySelectorAll('button')].find((button) => button.textContent?.trim() === text)!;
async function typeDesign(value: string) {
  const design = document.querySelector<HTMLInputElement>('#design')!;
  design.focus();
  design.value = value;
  design.dispatchEvent(new Event('input', { bubbles: true }));
  await flushPromises();
  return design;
}
/** Presses a command the way a keyboard does: it has the focus first. */
async function press(text: string) {
  command(text).focus();
  command(text).click();
  await flushPromises();
}

beforeEach(() => {
  sessionStorage.clear();
  vi.spyOn(catalogueApi, 'getProduct').mockResolvedValue(ok(savedProduct(3)));
  vi.spyOn(catalogueApi, 'revisions').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ok([summary('nimcha-v01')]));
  vi.spyOn(catalogueApi, 'listCollections').mockResolvedValue(ok([]));
});
afterEach(() => {
  resolveConfirmation(false);
  wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('the focus after a save in the product editor (review 10)', () => {
  it('goes to the save state, beside the command the save turned off', async () => {
    await openEditor();
    await typeDesign('family-a');
    vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(
      ok(savedProduct(4, (document) => (document.designId = 'family-a'))),
    );
    await press('Save');
    expect(document.activeElement?.textContent?.trim()).toBe('All changes saved');
  });

  it('goes to the choice a colleague’s save left, then to the save state once theirs is taken', async () => {
    await openEditor();
    await typeDesign('family-a');
    vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(stale());
    vi.mocked(catalogueApi.getProduct).mockResolvedValue(
      ok(savedProduct(4, (document) => (document.designId = 'family-b'))),
    );
    await press('Save');
    expect(document.activeElement?.contains(command('Keep mine'))).toBe(true);
    expect(document.activeElement).not.toBe(document.body);
    await press('Take theirs');
    expect(document.activeElement?.textContent?.trim()).toBe('All changes saved');
  });

  it('stays in the field a person was typing in when the save failed', async () => {
    await openEditor();
    const design = await typeDesign('family-a');
    vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValue(refused(500));
    command('Save').click();
    await flushPromises();
    expect(document.activeElement).toBe(design);
  });
});
