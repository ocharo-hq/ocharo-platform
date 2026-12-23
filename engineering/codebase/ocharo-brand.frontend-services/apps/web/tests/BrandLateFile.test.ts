import type { VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { brandApi } from '../src/integration/brand';
import { identityBridge, revalidateSession } from '../src/integration/common/IdentitySession';
import AppearancesPage from '../src/presentation/brand/AppearancesPage.vue';
import LogosPage from '../src/presentation/brand/LogosPage.vue';
import { mountBrand, mountInBrand, OwnerSession } from './helpers/BrandApp';
import { draftView, logoVersion, serveBrandReads, settleBrandReads } from './helpers/BrandFixtures';
import { press } from './helpers/Page';
import { memberSession, serveSession } from './helpers/Sessions';

const mounted: VueWrapper[] = [];
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

function serve() {
  serveBrandReads(draftView(3, []));
  return vi.spyOn(brandApi, 'upload').mockResolvedValue(ResultExtensions.ok(logoVersion()));
}

/** The file input a chooser on the page was opened from. */
const fileInput = (wrapper: VueWrapper) => wrapper.get<HTMLInputElement>('input[type="file"]').element;

/** The chooser's answer, which the browser delivers to the input it was opened from, on screen or not. */
async function choose(input: HTMLInputElement) {
  const file = new File(['x'], 'spring.png', { type: 'image/png' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new Event('change'));
  await settleBrandReads();
}

/** The page alone: without the frame, which gives another person a new page, only the page itself can refuse. */
async function openPage(page: typeof AppearancesPage | typeof LogosPage) {
  const upload = serve();
  const { wrapper } = await mountInBrand(page);
  mounted.push(wrapper);
  await settleBrandReads();
  if (page === AppearancesPage) await press('New event');
  return { upload, input: fileInput(wrapper) };
}

describe('A file chosen late', () => {
  it.each([
    ['the event form', '/appearances'],
    ['a logo slot', '/logos'],
  ])('uploads nothing from %s the person has left', async (_, path) => {
    const upload = serve();
    const { wrapper, router } = await mountBrand(path);
    mounted.push(wrapper);
    await settleBrandReads();
    if (path === '/appearances') await press('New event');
    const input = fileInput(wrapper);
    await router.push('/connect');
    await vi.waitFor(() => expect(input.isConnected).toBe(false));
    await choose(input);
    expect(upload).not.toHaveBeenCalled();
  });

  const pages = [
    ['the event form', AppearancesPage],
    ['a logo slot', LogosPage],
  ] as const;

  it.each(pages)('uploads nothing from %s once another person is signed in', async (_, page) => {
    const { upload, input } = await openPage(page);
    serveSession(memberSession('second-sub'));
    await revalidateSession();
    await settleBrandReads();
    expect(identityBridge.getSession().user?.person.sub).toBe('second-sub');
    await choose(input);
    expect(upload).not.toHaveBeenCalled();
  });

  it.each(pages)('still uploads from %s for the same person after an expiry', async (_, page) => {
    const { upload, input } = await openPage(page);
    identityBridge.expire();
    serveSession(OwnerSession);
    await revalidateSession();
    await settleBrandReads();
    expect(identityBridge.getSession().user?.person.sub).toBe('owner-sub');
    await choose(input);
    expect(upload).toHaveBeenCalledTimes(1);
  });
});
