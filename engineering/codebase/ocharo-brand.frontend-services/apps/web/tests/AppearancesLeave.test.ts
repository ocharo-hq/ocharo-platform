import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { brandApi } from '../src/integration/brand';
import { mountBrand } from './helpers/BrandApp';
import { scheduledEvent, serveBrandReads, settleBrandReads } from './helpers/BrandFixtures';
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
  const app = await mountBrand('/appearances');
  mounted.push(app.wrapper);
  await settleBrandReads();
  return app;
}
const name = (wrapper: VueWrapper) => fieldInput(wrapper, 'Name').element.value;
const asked = () => document.body.textContent?.includes('Leave without saving?') ?? false;

describe('Leaving a typed event form', () => {
  it('asks before another place replaces it', async () => {
    const { wrapper, router } = await open();
    await press('New event');
    await fieldInput(wrapper, 'Name').setValue('Half typed');
    await router.push('/logos');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/appearances');
    expect(asked()).toBe(true);
    await press('Keep editing');
    expect(name(wrapper)).toBe('Half typed');
    await router.push('/logos');
    await flushPromises();
    await press('Leave');
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/logos'));
  });

  it('leaves an untouched form without a question', async () => {
    const { router } = await open();
    await press('Edit');
    await router.push('/logos');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/logos');
  });

  it.each([
    ['another event is opened for edit', 'New event', 'Edit', 'Navruz'],
    ['a new event is started', 'Edit', 'New event', ''],
  ])('asks before %s', async (_, first, second, replacement) => {
    const { wrapper } = await open();
    await press(first);
    await fieldInput(wrapper, 'Name').setValue('Half typed');
    await press(second);
    expect(name(wrapper)).toBe('Half typed');
    expect(document.body.textContent).toContain('Discard what you typed?');
    await press('Keep editing');
    expect(name(wrapper)).toBe('Half typed');
    await press(second);
    await press('Discard');
    expect(name(wrapper)).toBe(replacement);
    expect(findButton('Discard')).toBeUndefined();
  });

  it('keeps the typed text when the open event’s Edit is pressed again', async () => {
    const { wrapper } = await open();
    await press('Edit');
    await fieldInput(wrapper, 'Name').setValue('Half typed');
    await press('Edit');
    expect(name(wrapper)).toBe('Half typed');
    expect(findButton('Discard')).toBeUndefined();
  });
});
