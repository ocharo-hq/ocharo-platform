import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { brandApi } from '../src/integration/brand';
import AppearancesPage from '../src/presentation/brand/AppearancesPage.vue';
import LogosPage from '../src/presentation/brand/LogosPage.vue';
import OverviewPage from '../src/presentation/brand/OverviewPage.vue';
import { mountInBrand, OwnerSession } from './helpers/BrandApp';
import { draftView, logoVersion, scheduledEvent, serveBrandReads } from './helpers/BrandFixtures';
import { findButton } from './helpers/Page';

const mounted: VueWrapper[] = [];
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

const Reasons = {
  publish: 'Publishing needs approval access.',
  events: 'Scheduling, changing and cancelling events needs approval access.',
  logos: 'Approving a logo needs approval access.',
};

async function open(page: typeof OverviewPage, permissions: string[]) {
  const draft = draftView();
  draft.logos = [logoVersion(), logoVersion({ id: 'v2', fileName: 'old.png', status: 'approved' })];
  serveBrandReads(draft);
  vi.mocked(brandApi.appearances).mockResolvedValue(ResultExtensions.ok([scheduledEvent()]));
  const { wrapper } = await mountInBrand(page, { identitySession: { ...OwnerSession, permissions } });
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
}

describe.each([
  ['an editor', ['brand:edit']],
  // Every write needs `brand:edit` at the API, so approval alone reaches nothing.
  ['an account with approval but no editing', ['brand:approve']],
])('%s', (_, permissions) => {
  it('cannot publish', async () => {
    await open(OverviewPage, permissions);
    expect(findButton('Publish')!.disabled).toBe(true);
  });

  it('cannot schedule, change or cancel an event', async () => {
    await open(AppearancesPage, permissions);
    for (const label of ['New event', 'Edit', 'Cancel']) expect(findButton(label)!.disabled).toBe(true);
  });

  it('cannot approve a logo', async () => {
    await open(LogosPage, permissions);
    expect(findButton('Approve')!.disabled).toBe(true);
  });
});

describe('Why an action is off', () => {
  it.each([
    [OverviewPage, Reasons.publish],
    [AppearancesPage, Reasons.events],
    [LogosPage, Reasons.logos],
  ])('is said to an editor, and to nobody who approves', async (page, reason) => {
    const editor = await open(page, ['brand:edit']);
    expect(editor.text()).toContain(reason);
    const owner = await open(page, ['brand:edit', 'brand:approve']);
    expect(owner.text()).not.toContain(reason);
  });

  it('lets an editor return a logo to draft', async () => {
    await open(LogosPage, ['brand:edit']);
    expect(findButton('Remove approval')!.disabled).toBe(false);
  });
});
