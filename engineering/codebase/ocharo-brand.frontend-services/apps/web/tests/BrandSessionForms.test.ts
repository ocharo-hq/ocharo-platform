import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { brandApi } from '../src/integration/brand';
import { identityBridge } from '../src/integration/common/IdentitySession';
import { mountBrand } from './helpers/BrandApp';
import { draftView, serveBrandReads, settleBrandReads } from './helpers/BrandFixtures';
import { fieldInput, press } from './helpers/Page';

const mounted: VueWrapper[] = [];
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

/** The event form open with a typed name, then the session gone and its reads dropped. */
async function expireWithOpenForm() {
  serveBrandReads();
  const { wrapper } = await mountBrand('/appearances');
  mounted.push(wrapper);
  await settleBrandReads();
  await press('New event');
  await fieldInput(wrapper, 'Name').setValue('Navruz');
  vi.mocked(brandApi.draft).mockReturnValue(new Promise(() => {}));
  identityBridge.expire();
  await flushPromises();
  return wrapper;
}

describe('A session that ends with a form open', () => {
  it('keeps the typed fields through the expiry and the next sign-in', async () => {
    const wrapper = await expireWithOpenForm();
    expect(wrapper.text()).toContain('Reconnect to Ocharo. Your unsaved changes stay in this tab.');
    expect(fieldInput(wrapper, 'Name').element.value).toBe('Navruz');
    // What the signed-out page cannot read it does not claim to be empty.
    expect(wrapper.text()).not.toContain('No events yet.');
    const input = fieldInput(wrapper, 'Name').element;
    vi.mocked(brandApi.draft).mockResolvedValue(ResultExtensions.ok(draftView()));
    await press('Check connection');
    await settleBrandReads();
    expect(wrapper.text()).not.toContain('Reconnect to Ocharo.');
    expect(fieldInput(wrapper, 'Name').element).toBe(input);
    expect(fieldInput(wrapper, 'Name').element.value).toBe('Navruz');
  });

  it.each([
    ['/', 'input[aria-label="Release note"]', ['Not published yet', 'No app has identified itself yet.', 'none yet']],
    ['/logos', 'input[aria-label="On light note"]', ['No file is chosen for this slot']],
  ])('keeps what is typed on %s and claims nothing about unread data', async (path, field, claims) => {
    serveBrandReads(draftView(3, []));
    const { wrapper } = await mountBrand(path);
    mounted.push(wrapper);
    await settleBrandReads();
    await wrapper.get(field).setValue('Spring colors');
    vi.mocked(brandApi.draft).mockReturnValue(new Promise(() => {}));
    identityBridge.expire();
    await flushPromises();
    expect(wrapper.get<HTMLInputElement>(field).element.value).toBe('Spring colors');
    for (const claim of claims) expect(wrapper.get('main').text()).not.toContain(claim);
  });

  // Last in the file: the refusal is remembered for this person and organization.
  it('drops the form when the account that signs in has no access to Brand', async () => {
    const wrapper = await expireWithOpenForm();
    vi.mocked(brandApi.draft).mockResolvedValue(
      ResultExtensions.fail({
        ...ApiFailureFactory.create('http'),
        status: 403,
        problem: { title: 'Forbidden', code: 'Forbidden', brandCode: 'organization_access_required' },
      }),
    );
    await press('Check connection');
    await settleBrandReads();
    expect(wrapper.text()).toContain('This Ocharo account has no access to Brand.');
    expect(wrapper.text()).not.toContain('Logo overrides');
  });
});
