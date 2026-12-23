import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCatalogueStore } from '../src/application/catalogue';
import { resolveConfirmation } from '../src/application/common/UseFeedback';
import type { ProductRelease, ReleaseChanges } from '../src/domain/releases/ProductReleases';
import { catalogueApi } from '../src/integration/catalogue';
import { productReleaseApi } from '../src/integration/releases/ProductReleaseApi';
import StockPage from '../src/presentation/catalogue/StockPage.vue';
import ReleasesPage from '../src/presentation/releases/ReleasesPage.vue';
import { OtherUser, OwnerUser, publishSession } from './helpers/IdentitySessions';
import { ok } from './helpers/ProductsHost';
import { productRelease, releaseChange, releaseChanges, releasePages } from './helpers/Releases';
import { button, deferred, openPage } from './helpers/SheetPages';

const store = useCatalogueStore();
const live = productRelease(3, { note: 'Autumn prices' });
const older = productRelease(2, { isLive: false });
const waiting = (more: Partial<ReleaseChanges> = {}) =>
  releaseChanges({
    liveRelease: live,
    hasChanges: true,
    products: { added: [releaseChange('abaya-v07', 'Abaya')], changed: [], removed: [] },
    ...more,
  });
const lost = () => ResultExtensions.fail(ApiFailureFactory.create('transport'));
const api = vi.mocked(productReleaseApi);
let page: VueWrapper;

/** Has the API answer both reads, or fail them. */
function serve(changes: ReleaseChanges | null, releases: ProductRelease[] | null) {
  api.changes.mockResolvedValue(changes ? ok(changes) : lost());
  api.list.mockImplementation(releases ? releasePages(releases) : async () => lost());
}
async function open() {
  page = (await openPage(ReleasesPage)).wrapper;
}
/** Shows the tab again, as coming back from another one does. */
async function returnToTab() {
  document.dispatchEvent(new Event('visibilitychange'));
  await flushPromises();
}
async function press(text: string) {
  await button(page, text).trigger('click');
  await flushPromises();
}
async function send(note: string, form = 'form') {
  await page.get(`${form} textarea`).setValue(note);
  await page.get(form).trigger('submit');
  await flushPromises();
}
const card = (heading: string) => {
  const found = page.findAll('[role="region"]').find((region) => region.get('h2').text() === heading);
  if (!found) throw new Error(`No card “${heading}”.`);
  return found.text();
};
const note = (form = 'form') => page.get<HTMLTextAreaElement>(`${form} textarea`).element.value;
const history = () => page.findAll('.release-history > li').map((item) => item.text());

beforeEach(() => {
  store.error.value = null;
  store.notice.value = null;
  vi.spyOn(productReleaseApi, 'list');
  vi.spyOn(catalogueApi, 'stockRows').mockResolvedValue(ok([]));
  serve(waiting(), [live, older]);
});
afterEach(() => {
  resolveConfirmation(false);
  page?.unmount();
});

describe('after a write the page shows its answer, also when the read after it fails', () => {
  it('for a publish: the new release is live, nothing waits, and the notice says so', async () => {
    await open();
    vi.spyOn(productReleaseApi, 'publish').mockResolvedValue(ok(productRelease(4, { note: 'Winter prices' })));
    serve(null, null);
    await send('Winter prices');
    expect(store.notice.value).toBe('Release 4 is live. The public sites show it on their next read.');
    expect(store.error.value).toBeNull();
    expect(card('Live now')).toMatch(/Release 4.*Winter prices/);
    expect(card('Not public yet')).toContain('The public sites show everything that is saved.');
    expect(history()).toEqual([
      expect.stringMatching(/^Release 4\s*Live/),
      expect.stringMatching(/^Release 3\s*Replaced/),
      expect.stringMatching(/^Release 2\s*Replaced/),
    ]);
  });

  it('for a withdrawal: nothing is live, and what a publish would change waits for its read', async () => {
    await open();
    const answer = productRelease(3, {
      ...{ isLive: false, withdrawnAtUtc: '2026-12-23T10:00:00Z' },
      ...{ withdrawnBy: { subject: 'x', name: 'Bek' }, withdrawalReason: 'Wrong prices' },
    });
    vi.spyOn(productReleaseApi, 'withdraw').mockResolvedValue(ok(answer));
    serve(null, null);
    await press('Withdraw');
    await send('Wrong prices');
    expect(store.notice.value).toBe('Release 3 is withdrawn. The public feed lists no product now.');
    expect(store.error.value).toBeNull();
    expect(card('Live now')).toContain('Release 3 was withdrawn 23 Dec 2026, 15:00 by Bek: Wrong prices');
    expect(card('Not public yet')).toContain('Refresh the page to see it.');
    expect(history()[0]).toMatch(/^Release 3\s*Withdrawn/);
  });

  it('for an older release put back: the release made of it is live', async () => {
    await open();
    vi.spyOn(productReleaseApi, 'returnChanges').mockResolvedValue(ok(waiting({ fingerprint: 'e'.repeat(64) })));
    await page.get('.release-history button').trigger('click');
    await flushPromises();
    vi.spyOn(productReleaseApi, 'activate').mockResolvedValue(ok(productRelease(4, { sourceReleaseId: older.id })));
    serve(null, null);
    await send('Back', '.release-return form');
    expect(store.notice.value).toBe('Release 4 is live and shows what release 2 showed.');
    expect(page.find('.release-return').exists()).toBe(false);
    expect(history()[0]).toMatch(/^Release 4\s*Live.*Shows what release 2 showed/);
  });

  it('on the other pages too: their sign no longer counts what was published', async () => {
    await open();
    vi.spyOn(productReleaseApi, 'publish').mockResolvedValue(ok(productRelease(4)));
    serve(null, null);
    await send('Winter prices');
    page.unmount();
    page = (await openPage(StockPage)).wrapper;
    expect(page.find('.unpublished-sign').exists()).toBe(false);
  });

  it('over a read that began before the write', async () => {
    await open();
    const before = deferred<Awaited<ReturnType<typeof productReleaseApi.changes>>>();
    api.changes.mockReturnValueOnce(before.promise);
    await returnToTab();
    vi.spyOn(productReleaseApi, 'publish').mockResolvedValue(ok(productRelease(4)));
    serve(null, null);
    await send('Winter prices');
    before.resolve(ok(waiting()));
    await flushPromises();
    expect(card('Live now')).toContain('Release 4');
  });
});

describe('the page reads what stands now', () => {
  const colleague = productRelease(4, { note: 'By a colleague' });
  const published = () =>
    serve(releaseChanges({ liveRelease: colleague }), [colleague, { ...live, isLive: false }, older]);

  it('when it opens, whatever the sign of another page read a moment ago', async () => {
    page = (await openPage(StockPage)).wrapper;
    page.unmount();
    published();
    await open();
    expect(card('Live now')).toMatch(/Release 4.*By a colleague/);
    expect(history()[0]).toMatch(/^Release 4\s*Live/);
  });

  it('when its tab is shown again: both cards and the history change together', async () => {
    await open();
    published();
    await returnToTab();
    expect(card('Live now')).toMatch(/Release 4.*By a colleague/);
    expect(card('Not public yet')).toContain('The public sites show everything that is saved.');
    expect(history().map((row) => row.slice(0, 9))).toEqual(['Release 4', 'Release 3', 'Release 2']);
    expect(history()[1]).toMatch(/^Release 3\s*Replaced/);
  });

  it('never while the tab is hidden, and says nothing about a failed read behind the page', async () => {
    await open();
    const reads = api.changes.mock.calls.length;
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await returnToTab();
    expect(api.changes).toHaveBeenCalledTimes(reads);
    state.mockReturnValue('visible');
    serve(null, null);
    await returnToTab();
    expect(api.changes).toHaveBeenCalledTimes(reads + 1);
    expect(store.error.value).toBeNull();
    expect(card('Live now')).toContain('Release 3');
    state.mockRestore();
  });

  it('after a lost answer, and shows the release that was made although nobody heard of it', async () => {
    await open();
    vi.spyOn(productReleaseApi, 'publish').mockImplementation(async () => {
      published();
      return lost();
    });
    await send('Winter prices');
    expect(store.error.value).toContain('Check the history before you try again.');
    expect(card('Live now')).toContain('Release 4');
    expect(history()[0]).toMatch(/^Release 4\s*Live/);
  });

  it('for the sign of another page as well, when its tab is shown again', async () => {
    page = (await openPage(StockPage)).wrapper;
    expect(page.get('.unpublished-sign').text()).toBe('Changes not public yet: 1');
    published();
    await returnToTab();
    expect(page.find('.unpublished-sign').exists()).toBe(false);
  });
});

describe('a withdrawal under question', () => {
  it('closes when another release takes the place of the one it is about', async () => {
    await open();
    await press('Withdraw');
    await page.get('form textarea').setValue('Wrong prices');
    const withdraw = vi.spyOn(productReleaseApi, 'withdraw');
    const next = productRelease(4);
    serve(waiting({ liveRelease: next }), [next, { ...live, isLive: false }, older]);
    await returnToTab();
    expect(card('Live now')).toContain('Release 4');
    expect(card('Live now')).not.toContain('Why is it withdrawn?');
    expect(withdraw).not.toHaveBeenCalled();

    await press('Withdraw');
    expect(note()).toBe('');
    expect(button(page, 'Withdraw release 4').exists()).toBe(true);
  });
});

describe('a typed note', () => {
  const openReturn = async () => {
    await open();
    vi.spyOn(productReleaseApi, 'returnChanges').mockResolvedValue(ok(waiting({ fingerprint: 'e'.repeat(64) })));
    await page.get('.release-history button').trigger('click');
    await flushPromises();
  };

  it('outlives a session that ended, and cannot be sent meanwhile', async () => {
    await open();
    const publish = vi.spyOn(productReleaseApi, 'publish');
    await page.get('textarea').setValue('A long note about the winter prices');
    publishSession(null);
    await flushPromises();
    expect(note()).toBe('A long note about the winter prices');
    expect(page.get('.release-block').text()).toContain('You are signed out.');
    await page.get('form').trigger('submit');
    expect(publish).not.toHaveBeenCalled();

    publishSession(OwnerUser);
    await flushPromises();
    expect(note()).toBe('A long note about the winter prices');
    expect(page.find('.release-block').exists()).toBe(false);
  });

  it('stays in the dialog of a return whose answer and the reads after it were lost', async () => {
    await openReturn();
    vi.spyOn(productReleaseApi, 'activate').mockResolvedValue(lost());
    api.returnChanges.mockResolvedValue(lost());
    serve(null, null);
    await send('A long reason somebody typed', '.release-return form');
    expect(note('.release-return form')).toBe('A long reason somebody typed');
    expect(store.error.value).toContain('Check the history before you try again.');
  });

  it('is not sent for an account that lost the right to publish while the dialog was open', async () => {
    await openReturn();
    const activate = vi.spyOn(productReleaseApi, 'activate');
    await page.get('.release-return textarea').setValue('Back');
    publishSession({ ...OtherUser, person: { ...OtherUser.person, sub: OwnerUser.person.sub } });
    await flushPromises();
    const dialog = page.get('.release-return');
    expect(dialog.get('.release-return-block').text()).toContain('Your account can edit products, not publish them.');
    await dialog.get('form').trigger('submit');
    await flushPromises();
    expect(activate).not.toHaveBeenCalled();
  });
});

describe('what the page cannot tell', () => {
  it('is said where the history would stand, and never as an empty one', async () => {
    serve(releaseChanges({ liveRelease: live }), null);
    await open();
    expect(card('History')).toContain('Content unavailable');
    expect(card('History')).not.toContain('Nothing was published yet.');
    expect(card('Live now')).toContain('Release 3');
  });

  it('gives an editor the reason also while nothing waits', async () => {
    publishSession(OtherUser);
    serve(releaseChanges({ liveRelease: live }), [live, older]);
    await open();
    expect(page.get('.release-block').text()).toContain('Your account can edit products, not publish them.');
  });
});
