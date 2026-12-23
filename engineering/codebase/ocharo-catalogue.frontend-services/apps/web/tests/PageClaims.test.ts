import { enableAutoUnmount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCatalogueStore } from '../src/application/catalogue';
import { resolveConfirmation } from '../src/application/common/UseFeedback';
import { catalogueApi } from '../src/integration/catalogue';
import { productReleaseApi } from '../src/integration/releases/ProductReleaseApi';
import SettingsPage from '../src/presentation/catalogue/SettingsPage.vue';
import ReleasesPage from '../src/presentation/releases/ReleasesPage.vue';
import { publishSession } from './helpers/IdentitySessions';
import { ok } from './helpers/ProductsHost';
import { productRelease, releaseChange, releaseChanges, releasePages } from './helpers/Releases';
import { button, deferred, openPage } from './helpers/SheetPages';

enableAutoUnmount(afterEach);

const store = useCatalogueStore();
const live = productRelease(3);
const waiting = releaseChanges({
  liveRelease: live,
  hasChanges: true,
  products: { added: [releaseChange('abaya-v07', 'Abaya')], changed: [], removed: [] },
});

async function send(page: VueWrapper, note: string) {
  await page.get('textarea').setValue(note);
  await page.get('form').trigger('submit');
  await flushPromises();
}

beforeEach(() => {
  store.error.value = null;
  vi.spyOn(productReleaseApi, 'list').mockImplementation(releasePages([live]));
  vi.mocked(productReleaseApi.changes).mockResolvedValue(ok(waiting));
});
afterEach(() => resolveConfirmation(false));

describe('a page says only what it knows', () => {
  it('calls the waiting changes unread, not failed, while they are being read after a withdrawal', async () => {
    const { wrapper } = await openPage(ReleasesPage);
    vi.spyOn(productReleaseApi, 'withdraw').mockResolvedValue(ok(productRelease(3, { isLive: false })));
    vi.mocked(productReleaseApi.changes).mockReturnValue(deferred<never>().promise);
    await button(wrapper, 'Withdraw').trigger('click');
    await send(wrapper, 'Wrong prices');
    expect(wrapper.text()).toContain('What waits to be public is not known yet.');
    expect(wrapper.text()).not.toContain('could not be read');
  });

  it('adds no word of its own to a publish the ended session cancelled', async () => {
    const { wrapper } = await openPage(ReleasesPage);
    vi.spyOn(productReleaseApi, 'publish').mockImplementation(async () => {
      publishSession(null);
      return ResultExtensions.fail(ApiFailureFactory.create('cancelled'));
    });
    await send(wrapper, 'Winter prices');
    expect(store.error.value).toBeNull();
  });

  it('lists as yours only the settings you changed', async () => {
    const settings = {
      ...{ brandName: 'Ocharo', currency: 'UZS', priceNote: '' },
      ...{ sizePreset: [], contactLines: [], garmentTypes: [] },
    };
    const envelope = (revision: number, change = {}) =>
      ok({ settings: { ...settings, ...change }, revision, sourceRoot: null, savedBy: null });
    vi.mocked(catalogueApi.getSettings).mockResolvedValue(envelope(7));
    vi.spyOn(catalogueApi, 'saveSettings').mockImplementation(async () => {
      vi.mocked(catalogueApi.getSettings).mockResolvedValue(envelope(8, { priceNote: 'Their note' }));
      return ResultExtensions.fail(
        ApiFailureFactory.create('http', new Response(null, { status: 409 }), { reason: 'stale_revision' }),
      );
    });
    const { wrapper } = await openPage(SettingsPage);
    await wrapper.get('#brand').setValue('Mine');
    await button(wrapper, 'Save').trigger('click');
    await flushPromises();
    const choice = wrapper.get('fieldset [role="alert"]').text();
    expect(choice).toContain('Yours: Mine');
    expect(choice).not.toContain('Their note');
  });
});
