import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiFailureFactory, type ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions, type Result } from '@wod-sdk-beta/fe/foundation/results';

import type { DraftView } from '../src/domain/brand/BrandModels';
import { brandApi } from '../src/integration/brand';
import { identityBridge, revalidateSession } from '../src/integration/common/IdentitySession';
import { mountBrand, OwnerSession } from './helpers/BrandApp';
import { draftView, serveBrandReads, settleBrandReads } from './helpers/BrandFixtures';
import { fieldInput, findButton, press, typedValues } from './helpers/Page';
import { memberSession, serveSession } from './helpers/Sessions';

const mounted: VueWrapper[] = [];
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

const Secret = 'Unsaved words of the first person';

/** The place open with `Secret` typed into it by the first person. */
async function typeSecret(path: string, field: string | null) {
  serveBrandReads(draftView(3, []));
  const { wrapper } = await mountBrand(path);
  mounted.push(wrapper);
  await settleBrandReads();
  if (field) await wrapper.get(field).setValue(Secret);
  else {
    await press('New event');
    await fieldInput(wrapper, 'Name').setValue(Secret);
  }
  return wrapper;
}

/** The session expires, its reads are dropped, and the given account signs in; `draft` is what its read answers. */
async function signInAfterExpiry(
  session: Record<string, unknown>,
  draft: Result<DraftView, ApiFailure> = ResultExtensions.ok(draftView(3, [])),
) {
  vi.mocked(brandApi.draft).mockReturnValue(new Promise(() => {}));
  identityBridge.expire();
  await flushPromises();
  expect(typedValues()).toContain(Secret);
  vi.mocked(brandApi.draft).mockResolvedValue(draft);
  serveSession(session);
  await press('Check connection');
  await settleBrandReads();
}

const places: [string, string, string | null][] = [
  ['the event form', '/appearances', null],
  ['Identity', '/identity', 'input[name="name"]'],
  ['the release note', '/', 'input[aria-label="Release note"]'],
  ['an upload note', '/logos', 'input[aria-label="On light note"]'],
];

describe('The next person at this tab', () => {
  it.each(places)('never sees what the last one typed in %s', async (_, path, field) => {
    await typeSecret(path, field);
    await signInAfterExpiry(memberSession('second-sub'));
    expect(identityBridge.getSession().user?.person.sub).toBe('second-sub');
    expect(typedValues()).not.toContain(Secret);
  });

  it.each(places)('never sees it in %s when the account changes without an expiry', async (_, path, field) => {
    await typeSecret(path, field);
    serveSession(memberSession('third-sub'));
    await revalidateSession();
    await settleBrandReads();
    expect(identityBridge.getSession().user?.person.sub).toBe('third-sub');
    expect(typedValues()).not.toContain(Secret);
  });

  it('cannot save the last one’s Identity edits as their own', async () => {
    const save = vi.spyOn(brandApi, 'saveIdentity');
    const wrapper = await typeSecret('/identity', 'input[name="name"]');
    await signInAfterExpiry(memberSession('second-sub'));
    expect(wrapper.get<HTMLInputElement>('input[name="name"]').element.value).toBe('Ocharo');
    expect(findButton('Save')!.disabled).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    ['the same person', OwnerSession],
    ['the same person with fewer permissions', { ...OwnerSession, permissions: ['brand:edit'] }],
  ])('leaves %s their unsaved Identity edits', async (_, session) => {
    const wrapper = await typeSecret('/identity', 'input[name="name"]');
    await signInAfterExpiry(session);
    expect(wrapper.get<HTMLInputElement>('input[name="name"]').element.value).toBe(Secret);
  });

  it('shows an account without access to Brand nothing of the Identity left open', async () => {
    const wrapper = await typeSecret('/identity', 'input[name="name"]');
    const refused = ResultExtensions.fail({
      ...ApiFailureFactory.create('http'),
      status: 403,
      problem: { brandCode: 'organization_access_required' },
    });
    await signInAfterExpiry(memberSession('outside-sub'), refused);
    expect(wrapper.text()).toContain('This Ocharo account has no access to Brand.');
    expect(wrapper.text()).toContain('Identity data is not available right now.');
    expect(typedValues()).not.toContain(Secret);
    expect(wrapper.find('input[name="name"]').exists()).toBe(false);
  });

  // Last in the file: the refusal is remembered for the signed-in person and organization.
  it('takes the section away from an account whose access ends while it edits', async () => {
    const wrapper = await typeSecret('/identity', 'input[name="name"]');
    vi.spyOn(brandApi, 'saveIdentity').mockResolvedValue(
      ResultExtensions.fail({
        ...ApiFailureFactory.create('http'),
        status: 403,
        problem: { brandCode: 'organization_access_required' },
      }),
    );
    await press('Save');
    await settleBrandReads();
    expect(typedValues()).not.toContain(Secret);
    expect(wrapper.text()).toContain('Identity data is not available right now.');
    expect(wrapper.text()).not.toContain('No brand data yet.');
  });
});
