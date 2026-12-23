import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { brandApi } from '../src/integration/brand';
import AppearancesPage from '../src/presentation/brand/AppearancesPage.vue';
import { mountInBrand } from './helpers/BrandApp';
import { scheduledEvent, serveBrandReads } from './helpers/BrandFixtures';
import { fieldInput, findButton, press } from './helpers/Page';

const mounted: VueWrapper[] = [];
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

async function open() {
  serveBrandReads();
  vi.mocked(brandApi.appearances).mockResolvedValue(ResultExtensions.ok([scheduledEvent()]));
  const { wrapper } = await mountInBrand(AppearancesPage);
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
}

/** Presses the form's Close (X). */
async function close(wrapper: VueWrapper) {
  await wrapper.get('button[aria-label="Close"]').trigger('click');
  await flushPromises();
}

const isFormOpen = (wrapper: VueWrapper) => wrapper.find('input[name="name"]').exists();

describe('Closing the event form', () => {
  it.each([
    ['a new event', 'New event'],
    ['a saved event', 'Edit'],
  ])('asks before it drops what was typed into %s', async (_, start) => {
    const wrapper = await open();
    await press(start);
    await fieldInput(wrapper, 'Name').setValue('Half typed');
    await close(wrapper);
    expect(document.body.textContent).toContain('Discard what you typed?');
    await press('Keep editing');
    expect(fieldInput(wrapper, 'Name').element.value).toBe('Half typed');
    await close(wrapper);
    await press('Discard');
    expect(isFormOpen(wrapper)).toBe(false);
    expect(findButton('Discard')).toBeUndefined();
  });

  it('closes an untouched form without a question', async () => {
    const wrapper = await open();
    await press('Edit');
    await close(wrapper);
    expect(isFormOpen(wrapper)).toBe(false);
    expect(findButton('Discard')).toBeUndefined();
  });
});
