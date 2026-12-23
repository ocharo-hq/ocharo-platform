import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { feedbackBus, notifyError } from '../src/application/common/UseFeedback';
import { identityBridge, revalidateSession } from '../src/integration/common/IdentitySession';
import { mountBrand, OwnerSession } from './helpers/BrandApp';
import { draftView, serveBrandReads, settleBrandReads } from './helpers/BrandFixtures';
import { memberSession, serveSession } from './helpers/Sessions';

const mounted: VueWrapper[] = [];
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

const Refusal = 'The first person’s upload was refused';
const isShown = () => document.body.textContent?.includes(Refusal) ?? false;

async function open() {
  serveBrandReads(draftView(3, []));
  const { wrapper } = await mountBrand('/');
  mounted.push(wrapper);
  await settleBrandReads();
}

async function openWithToast() {
  await open();
  notifyError(Refusal);
  await flushPromises();
  expect(isShown()).toBe(true);
}

async function signIn(session: Record<string, unknown>) {
  serveSession(session);
  await revalidateSession();
  await settleBrandReads();
}

describe('Toasts at a shared tab', () => {
  // First in the file: nobody has signed in before, so what startup reported is nobody else's.
  it('are left alone by the first sign-in', async () => {
    const reset = vi.spyOn(feedbackBus, 'reset');
    await open();
    expect(reset).not.toHaveBeenCalled();
  });

  it('are cleared when another person is signed in', async () => {
    await openWithToast();
    await signIn(memberSession('second-sub'));
    await vi.waitFor(() => expect(isShown()).toBe(false));
  });

  it('are cleared when another person signs in after an expiry', async () => {
    await openWithToast();
    identityBridge.expire();
    await flushPromises();
    await signIn(memberSession('third-sub'));
    await vi.waitFor(() => expect(isShown()).toBe(false));
  });

  it('stay for the same person through an expiry and the next sign-in', async () => {
    await openWithToast();
    const reset = vi.spyOn(feedbackBus, 'reset');
    identityBridge.expire();
    await flushPromises();
    await signIn(OwnerSession);
    expect(identityBridge.getSession().user?.person.sub).toBe('owner-sub');
    expect(reset).not.toHaveBeenCalled();
    expect(isShown()).toBe(true);
  });
});
