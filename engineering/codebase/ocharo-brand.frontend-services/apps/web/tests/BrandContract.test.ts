import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { brandApi } from '../src/integration/brand';
import AppearancesPage from '../src/presentation/brand/AppearancesPage.vue';
import ConnectPage from '../src/presentation/brand/ConnectPage.vue';
import IdentityPage from '../src/presentation/brand/IdentityPage.vue';
import LogosPage from '../src/presentation/brand/LogosPage.vue';
import OverviewPage from '../src/presentation/brand/OverviewPage.vue';
import { mountInBrand } from './helpers/BrandApp';
import {
  draftView,
  logoVersion,
  refusal,
  scheduledEvent,
  serveBrandReads,
  settleBrandReads,
} from './helpers/BrandFixtures';
import { press } from './helpers/Page';

const mounted: VueWrapper[] = [];
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

const person = { subject: 's', name: 'Aziz' };

async function open(page: typeof OverviewPage, draft = draftView()) {
  serveBrandReads(draft);
  const result = await mountInBrand(page);
  mounted.push(result.wrapper);
  await flushPromises();
  return result;
}

describe('A refused command', () => {
  it('shows the server’s own words for an image it will not take', async () => {
    const Refused = 'Use a complete single-frame PNG, JPEG or WebP image within 20 megapixels and 8192 pixels a side.';
    const { wrapper, brand } = await open(LogosPage);
    vi.spyOn(brandApi, 'upload').mockResolvedValue(refusal(400, Refused));
    const input = wrapper.get('input[type="file"]');
    Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'huge.png')], configurable: true });
    await input.trigger('change');
    await settleBrandReads();
    expect(brand.error.value).toBe(Refused);
  });

  it('reads the newer draft after a publish someone else got ahead of', async () => {
    await open(OverviewPage);
    vi.spyOn(brandApi, 'publish').mockResolvedValue(refusal(409, 'The draft moved on.'));
    await press('Publish');
    await press('Publish release');
    await settleBrandReads();
    expect(brandApi.draft).toHaveBeenCalledTimes(2);
  });

  it('reads the newer draft after a current file someone else got ahead of', async () => {
    const draft = draftView();
    draft.logos = [logoVersion()];
    await open(LogosPage, draft);
    vi.spyOn(brandApi, 'setCurrent').mockResolvedValue(refusal(409, 'The draft moved on.'));
    await press('Make current');
    await settleBrandReads();
    expect(brandApi.draft).toHaveBeenCalledTimes(2);
  });
});

describe('Who did it', () => {
  it('names who last saved the draft, and who got ahead of an edit', async () => {
    const { wrapper } = await open(IdentityPage, { ...draftView(), updatedBy: person });
    expect(wrapper.text()).toContain('by Aziz');
    vi.spyOn(brandApi, 'saveIdentity').mockResolvedValue(refusal(409, 'The draft moved on.'));
    await wrapper.get('input[name="name"]').setValue('My name');
    vi.mocked(brandApi.draft).mockResolvedValue(
      ResultExtensions.ok({ ...draftView(), revision: 5, updatedBy: { subject: 'd', name: 'Dilnoza' } }),
    );
    await press('Save');
    await settleBrandReads();
    expect(wrapper.text()).toContain('Dilnoza saved a newer version while you were editing.');
  });

  it('names who approved a logo file', async () => {
    const draft = draftView();
    draft.logos = [logoVersion({ status: 'approved', approvedBy: person, approvedAt: '2027-01-01T00:00:00Z' })];
    const { wrapper } = await open(LogosPage, draft);
    expect(wrapper.text()).toContain('Approved by Aziz');
  });

  it('names who scheduled an event and who changed it since', async () => {
    serveBrandReads();
    vi.mocked(brandApi.appearances).mockResolvedValue(
      ResultExtensions.ok([
        scheduledEvent({
          scheduledBy: person,
          updatedBy: { subject: 'd', name: 'Dilnoza' },
          updatedAt: '2027-01-01T00:00:00Z',
        }),
        scheduledEvent({ id: 'old', name: 'Old', startsAt: '2099-01-01T00:00:00Z', endsAt: '2099-01-02T00:00:00Z' }),
      ]),
    );
    const { wrapper } = await mountInBrand(AppearancesPage);
    mounted.push(wrapper);
    await flushPromises();
    const [first, second] = wrapper.findAll('li');
    expect(first!.text()).toContain('Scheduled by Aziz');
    expect(first!.text()).toContain('changed by Dilnoza');
    expect(second!.text()).not.toContain('by ');
  });
});

describe('The Connect sample', () => {
  it('names an app Brand records, and lists the names it records', async () => {
    const { wrapper } = await open(ConnectPage);
    expect(wrapper.findAll('pre')[0]!.text()).toContain('?app=catalogue');
    expect(wrapper.text()).not.toContain('my-app');
    expect(wrapper.text()).toContain('atlas, blog, brand, catalogue, desk, editorial, events, marketing, studio, wear');
  });
});
