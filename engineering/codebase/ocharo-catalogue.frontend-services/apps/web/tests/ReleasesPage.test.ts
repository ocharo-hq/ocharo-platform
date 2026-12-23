import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import { useCatalogueStore } from '../src/application/catalogue';
import { confirmation, resolveConfirmation } from '../src/application/common/UseFeedback';
import type { ProductRelease, ReleaseChanges } from '../src/domain/releases/ProductReleases';
import { createProductReleaseApi, productReleaseApi } from '../src/integration/releases/ProductReleaseApi';
import ReleasesPage from '../src/presentation/releases/ReleasesPage.vue';
import { OtherUser, OwnerUser, publishSession } from './helpers/IdentitySessions';
import { ok, refused } from './helpers/ProductsHost';
import { productRelease, releaseChange, releaseChanges, releasePages } from './helpers/Releases';
import { button, openPage } from './helpers/SheetPages';
import { httpOver } from './helpers/TestHttp';

const store = useCatalogueStore();
let list: MockInstance<typeof productReleaseApi.list>;
let page: VueWrapper;

const live = productRelease(3, { note: 'Autumn prices' });
const waiting = (more: Partial<ReleaseChanges> = {}) =>
  releaseChanges({
    liveRelease: live,
    hasChanges: true,
    products: {
      added: [releaseChange('abaya-v07', 'Abaya', { addedLocales: ['uz', 'ru'] })],
      changed: [releaseChange('nimcha-v01', 'Nimcha', { fields: ['pricing', 'images'], removedLocales: ['fr'] })],
      removed: [releaseChange('nimcha-v03', 'Old Nimcha')],
    },
    collections: { added: [], changed: [releaseChange('kuz', 'Kuz', { fields: ['productIds'] })], removed: [] },
    feed: ['priceNote', 'order'],
    ...more,
  });
const conflict = (reason: string, more: Record<string, unknown> = {}) =>
  refused(409, { status: 409, detail: `The API says ${reason}.`, reason, ...more });

async function open(changes: ReleaseChanges, releases: ProductRelease[] = [live]) {
  vi.mocked(productReleaseApi.changes).mockResolvedValue(ok(changes));
  list.mockImplementation(releasePages(releases));
  page = (await openPage(ReleasesPage)).wrapper;
}
const card = (heading: string) => {
  const found = page.findAll('[role="region"]').find((region) => region.get('h2').text() === heading);
  if (!found) throw new Error(`No card “${heading}”.`);
  return found;
};
const changeLists = () =>
  page
    .findAll('.release-changes')
    .map((group) => [group.get('h3').text(), ...group.findAll('li').map((item) => item.text())]);
const history = () => page.findAll('.release-history > li').map((item) => item.text());
async function press(text: string) {
  await button(page, text).trigger('click');
  await flushPromises();
}
async function send(note: string) {
  await page.get('textarea').setValue(note);
  await page.get('form').trigger('submit');
  await flushPromises();
}

beforeEach(() => {
  store.error.value = null;
  store.notice.value = null;
  list = vi.spyOn(productReleaseApi, 'list').mockImplementation(releasePages([]));
});
afterEach(() => {
  resolveConfirmation(false);
  page?.unmount();
});

describe('what is live and what waits', () => {
  it('says what is public, by whom, when and why, and what a publish would change, by name', async () => {
    await open(waiting());
    const shown = card('Live now').text();
    expect(shown).toContain('Release 3');
    expect(shown).toContain('Autumn prices');
    expect(shown).toContain('Published 20 Dec 2026, 14:00 by Aziza');
    expect(shown).toContain('Products: 4 · Collections: 1');
    expect(changeLists()).toEqual([
      ['Products added: 1', expect.stringMatching(/Abaya\s*abaya-v07\s*now in Uzbek and Russian/)],
      ['Products changed: 1', expect.stringMatching(/Nimcha\s*nimcha-v01\s*Price, Images, no longer in French/)],
      ['Products removed: 1', expect.stringMatching(/Old Nimcha\s*nimcha-v03/)],
      ['Collections changed: 1', expect.stringMatching(/Kuz\s*kuz\s*Products/)],
    ]);
    expect(card('Not public yet').text()).toContain('For the whole catalogue: Price note, Product order');
  });

  it('names the first ten of a long list and the rest on request', async () => {
    const added = Array.from({ length: 12 }, (_, index) => releaseChange(`abaya-${index}`, `Abaya ${index}`));
    await open(waiting({ products: { added, changed: [], removed: [] } }));
    expect(page.get('.release-changes').findAll('li')).toHaveLength(10);
    await press('Show all (12)');
    expect(page.get('.release-changes').findAll('li')).toHaveLength(12);
  });

  it('offers no publish while everything saved is public', async () => {
    await open(releaseChanges({ liveRelease: live }));
    expect(card('Not public yet').text()).toContain('The public sites show everything that is saved.');
    expect(page.find('textarea').exists()).toBe(false);
  });

  it('says that nothing is public after a withdrawal, with its reason', async () => {
    const withdrawn = productRelease(3, {
      ...{ isLive: false, withdrawnAtUtc: '2026-12-21T09:00:00Z', withdrawnBy: { subject: 'x', name: 'Bek' } },
      withdrawalReason: 'Wrong prices',
    });
    await open(waiting({ liveRelease: null }), [withdrawn]);
    const shown = card('Live now').text();
    expect(shown).toContain('The public feed lists no product now.');
    expect(shown).toContain('Release 3 was withdrawn 21 Dec 2026, 14:00 by Bek: Wrong prices');
    expect(card('Not public yet').text()).toContain('A publish puts these on the public sites.');
  });

  it('counts what waits after an upgrade or a rollback, and says that the system left it out', async () => {
    const system = productRelease(3, { isMadeBySystem: true, publishedBy: null, note: 'Release after a rollback: …' });
    await open(waiting({ liveRelease: system }), [system]);
    const shown = card('Not public yet').text();
    expect(shown).toContain('Changes not public yet: 6');
    expect(shown).toContain('The system made the live release and left out every edit nobody had published.');
    expect(changeLists()).toHaveLength(4);
    expect(card('Live now').text()).toContain('by the system');
  });

  it('offers the first publish of a store without any release, with everything that waits', async () => {
    const added = [releaseChange('abaya-v07', 'Abaya'), releaseChange('nimcha-v01', 'Nimcha')];
    const none = { added: [], changed: [], removed: [] };
    await open(waiting({ liveRelease: null, products: { ...none, added }, collections: none, feed: [] }), []);
    expect(card('Not public yet').text()).toContain('Changes not public yet: 2');
    expect(card('History').text()).toContain('Nothing was published yet.');
    const first = productRelease(1);
    const publish = vi.spyOn(productReleaseApi, 'publish').mockResolvedValue(ok(first));
    vi.mocked(productReleaseApi.changes).mockResolvedValue(ok(releaseChanges({ liveRelease: first })));
    list.mockImplementation(releasePages([first]));
    await send('The first products');
    expect(publish).toHaveBeenCalledOnce();
    expect(card('Live now').text()).toContain('Release 1');
    expect(history()).toEqual([expect.stringMatching(/^Release 1\s*Live/)]);
  });

  it('reports a failed read and shows no empty state for it', async () => {
    vi.mocked(productReleaseApi.changes).mockResolvedValue(
      ResultExtensions.fail(ApiFailureFactory.create('transport')),
    );
    page = (await openPage(ReleasesPage)).wrapper;
    expect(page.text()).toContain('Content unavailable');
    expect(store.error.value).toContain('Could not connect to the catalogue service.');
  });
});

describe('publishing', () => {
  it('sends exactly the changes on screen with the note, and reads everything again', async () => {
    await open(waiting());
    const publish = vi.spyOn(productReleaseApi, 'publish').mockResolvedValue(ok(productRelease(4)));
    const next = productRelease(4);
    vi.mocked(productReleaseApi.changes).mockResolvedValue(ok(releaseChanges({ liveRelease: next })));
    list.mockImplementation(releasePages([next, { ...live, isLive: false }]));
    await send('  Winter prices ');
    expect(publish).toHaveBeenCalledExactlyOnceWith({
      fingerprint: 'f'.repeat(64),
      note: 'Winter prices',
      allowRemovals: false,
    });
    expect(store.notice.value).toBe('Release 4 is live. The public sites show it on their next read.');
    expect(card('Live now').text()).toContain('Release 4');
    expect(history()).toHaveLength(2);
  });

  it('asks before products leave the public sites, naming each, and sends it again only on yes', async () => {
    await open(waiting());
    const removed = ["product 'Old Nimcha' (nimcha-v03)", "the 'fr' text of product 'Nimcha' (nimcha-v01)"];
    const publish = vi
      .spyOn(productReleaseApi, 'publish')
      .mockResolvedValue(conflict('publication_would_remove', { removed }));
    await send('Winter prices');
    expect(confirmation.value).toEqual({
      title: 'Remove from the public sites?',
      message: 'The public sites show these now, and will not show them after this publish:',
      confirmLabel: 'Publish and remove',
      items: removed,
    });
    resolveConfirmation(false);
    await flushPromises();
    expect(publish).toHaveBeenCalledOnce();
    expect([page.get<HTMLTextAreaElement>('textarea').element.value, store.error.value]).toEqual([
      'Winter prices',
      null,
    ]);

    await page.get('form').trigger('submit');
    await flushPromises();
    publish.mockResolvedValue(ok(productRelease(4)));
    resolveConfirmation(true);
    await flushPromises();
    expect(publish.mock.lastCall![0]).toMatchObject({ note: 'Winter prices', allowRemovals: true });
  });

  it('shows the changes as they are now when something was saved meanwhile, and keeps the note', async () => {
    await open(waiting());
    vi.spyOn(productReleaseApi, 'publish').mockResolvedValue(conflict('changes_outdated'));
    vi.mocked(productReleaseApi.changes).mockResolvedValue(
      ok(waiting({ products: { added: [releaseChange('look-v09', 'Look')], changed: [], removed: [] } })),
    );
    await send('Winter prices');
    expect(store.error.value).toBe(
      'Something changed since these changes were read. Check them again before you go on.',
    );
    expect(changeLists()[0]).toEqual(['Products added: 1', expect.stringContaining('Look')]);
    expect(page.get<HTMLTextAreaElement>('textarea').element.value).toBe('Winter prices');
  });

  it('gives the API’s sentence for any other refusal', async () => {
    await open(waiting());
    const publish = vi.spyOn(productReleaseApi, 'publish').mockResolvedValue(conflict('nothing_changed'));
    await send('Winter prices');
    expect(store.error.value).toBe('The API says nothing_changed.');
    publish.mockResolvedValue(refused(400, { status: 400, detail: 'An image of nimcha-v01 is missing.' }));
    await page.get('form').trigger('submit');
    await flushPromises();
    expect(store.error.value).toBe('An image of nimcha-v01 is missing.');
  });

  it('reads what is live again when the answer never came', async () => {
    await open(waiting());
    vi.spyOn(productReleaseApi, 'publish').mockResolvedValue(
      ResultExtensions.fail(ApiFailureFactory.create('transport')),
    );
    await send('Winter prices');
    expect(productReleaseApi.changes).toHaveBeenCalledTimes(2);
    expect(store.error.value).toContain('Check the history before you try again.');
  });

  it('needs a note', async () => {
    await open(waiting());
    const publish = vi.spyOn(productReleaseApi, 'publish');
    expect(button(page, 'Publish products').attributes('disabled')).toBeDefined();
    await send('   ');
    expect(publish).not.toHaveBeenCalled();
  });
});

describe('withdrawing', () => {
  it('says what the public sites then show, and needs a reason', async () => {
    await open(releaseChanges({ liveRelease: live }));
    await press('Withdraw');
    expect(card('Live now').text()).toContain('the public feed lists no product');
    expect(card('Live now').text()).toContain('Marketing takes no new posts from the products.');
    expect(card('Live now').text()).toContain('Posts already queued in Marketing still go out; cancel them there.');
    const withdraw = vi.spyOn(productReleaseApi, 'withdraw').mockResolvedValue(ok({ ...live, isLive: false }));
    expect(button(page, 'Withdraw release 3').attributes('disabled')).toBeDefined();
    await send(' Wrong prices ');
    expect(withdraw).toHaveBeenCalledExactlyOnceWith('release-3', 'Wrong prices');
    expect(store.notice.value).toBe('Release 3 is withdrawn. The public feed lists no product now.');
  });
});

describe('the history', () => {
  it('says who made each release and how it ended: a person, the system, or nobody known', async () => {
    await open(releaseChanges({ liveRelease: live }), [
      live,
      productRelease(2, {
        ...{ isLive: false, publishedBy: null, withdrawnAtUtc: '2026-12-19T09:00:00Z' },
        ...{ withdrawalReason: 'Wrong prices' },
      }),
      productRelease(1, { isLive: false, publishedBy: null, isMadeBySystem: true, note: 'First release: as it was.' }),
    ]);
    const [newest, second, first] = history();
    expect(newest).toContain('Published 20 Dec 2026, 14:00 by Aziza');
    expect(newest).toMatch(/^Release 3\s*Live/);
    expect(second).toMatch(/^Release 2\s*Withdrawn/);
    expect(second).toContain('by unknown');
    expect(second).toContain('Withdrawn 19 Dec 2026, 14:00 by unknown: Wrong prices');
    expect(first).toMatch(/^Release 1\s*Replaced/);
    expect(first).toContain('First release: as it was.');
    expect(first).toContain('by the system');
  });

  it('shows twenty releases and the next ones on request', async () => {
    const releases = Array.from({ length: 23 }, (_, index) =>
      productRelease(23 - index, { isLive: index === 0, sourceReleaseId: index === 0 ? 'release-2' : null }),
    );
    await open(releaseChanges({ liveRelease: releases[0] }), releases);
    expect(history()).toHaveLength(20);
    expect(history()[0]).toContain('Shows what an earlier release showed');
    await press('Show more');
    expect(history()).toHaveLength(23);
    expect(history()[0]).toContain('Shows what release 2 showed');
    expect(list.mock.calls.map(([page]) => page)).toEqual([
      { pageNumber: 1, pageSize: 20 },
      { pageNumber: 2, pageSize: 20 },
    ]);
  });

  it('leaves no release out and shows none twice when one was made between two pages', async () => {
    const releases = Array.from({ length: 45 }, (_, index) => productRelease(45 - index, { isLive: index === 0 }));
    await open(releaseChanges({ liveRelease: releases[0] }), releases);
    const next = productRelease(46);
    vi.mocked(productReleaseApi.changes).mockResolvedValue(ok(releaseChanges({ liveRelease: next })));
    list.mockImplementation(releasePages([next, { ...releases[0]!, isLive: false }, ...releases.slice(1)]));
    document.dispatchEvent(new Event('visibilitychange'));
    await flushPromises();
    while (page.findAll('button').some((item) => item.text() === 'Show more')) await press('Show more');
    expect(history().map((row) => Number(row.match(/^Release (\d+)/)![1]))).toEqual(
      Array.from({ length: 46 }, (_, index) => 46 - index),
    );
  });
});

describe('putting an older release back', () => {
  const older = productRelease(2, { isLive: false });
  const returned = productRelease(4, { sourceReleaseId: 'release-2' });
  const back = releaseChanges({
    fingerprint: 'e'.repeat(64),
    liveRelease: live,
    hasChanges: true,
    products: { added: [releaseChange('nimcha-v09', 'Returning Nimcha')], changed: [], removed: [] },
  });
  const offers = () => page.findAll('.release-history button').map((item) => item.text());

  it('is offered for one that was replaced and is still kept, and for no other', async () => {
    await open(releaseChanges({ liveRelease: live }), [
      live,
      older,
      productRelease(1, { isLive: false, withdrawnAtUtc: '2026-12-19T09:00:00Z' }),
      productRelease(0, { isLive: false, hasSnapshot: false }),
    ]);
    expect(offers()).toEqual([expect.stringMatching(/^Make live again\s*: Release 2$/)]);
  });

  it('shows what it would change, then makes a new release of it', async () => {
    await open(releaseChanges({ liveRelease: live }), [live, older]);
    const read = vi.spyOn(productReleaseApi, 'returnChanges').mockResolvedValue(ok(back));
    await page.get('.release-history button').trigger('click');
    await flushPromises();
    expect(read).toHaveBeenCalledWith('release-2');
    const dialog = page.get('.release-return');
    expect(dialog.get('h2').text()).toBe('Make release 2 live again');
    expect(dialog.text()).toContain('Returning Nimcha');

    const activate = vi.spyOn(productReleaseApi, 'activate').mockResolvedValue(ok(returned));
    list.mockImplementation(releasePages([returned, { ...live, isLive: false }, older]));
    await dialog.get('textarea').setValue('The new prices were wrong');
    await dialog.get('form').trigger('submit');
    await flushPromises();
    expect(activate).toHaveBeenCalledExactlyOnceWith('release-2', {
      fingerprint: 'e'.repeat(64),
      note: 'The new prices were wrong',
      allowRemovals: false,
    });
    expect(page.find('.release-return').exists()).toBe(false);
    expect(store.notice.value).toBe('Release 4 is live and shows what release 2 showed.');
    expect(history()[0]).toContain('Shows what release 2 showed');
  });

  it('asks about products it would remove, and reads its changes again when another release went live', async () => {
    await open(releaseChanges({ liveRelease: live }), [live, older]);
    const read = vi.spyOn(productReleaseApi, 'returnChanges').mockResolvedValue(ok(back));
    await page.get('.release-history button').trigger('click');
    await flushPromises();
    const activate = vi
      .spyOn(productReleaseApi, 'activate')
      .mockResolvedValueOnce(conflict('publication_would_remove', { removed: ["product 'Abaya' (abaya-v07)"] }))
      .mockResolvedValue(conflict('changes_outdated'));
    const dialog = page.get('.release-return');
    await dialog.get('textarea').setValue('Back');
    await dialog.get('form').trigger('submit');
    await flushPromises();
    expect(confirmation.value?.items).toEqual(["product 'Abaya' (abaya-v07)"]);
    resolveConfirmation(true);
    await flushPromises();
    expect(activate.mock.lastCall![1].allowRemovals).toBe(true);
    expect(read).toHaveBeenCalledTimes(2);
    expect(page.get<HTMLTextAreaElement>('.release-return textarea').element.value).toBe('Back');
  });

  it('closes on one whose content was deleted meanwhile and reads the history again', async () => {
    await open(releaseChanges({ liveRelease: live }), [live, older]);
    vi.spyOn(productReleaseApi, 'returnChanges').mockResolvedValue(conflict('snapshot_deleted'));
    list.mockImplementation(releasePages([live, { ...older, hasSnapshot: false }]));
    await page.get('.release-history button').trigger('click');
    await flushPromises();
    expect(page.find('.release-return').exists()).toBe(false);
    expect(store.error.value).toBe('The API says snapshot_deleted.');
    expect(offers()).toEqual([]);
  });
});

describe('people who cannot publish', () => {
  const commands = ['Publish products', 'Withdraw', 'Make live again'];
  const offered = () => page.findAll('button').filter((item) => commands.some((text) => item.text().startsWith(text)));

  it.each([
    ['an editor', OtherUser, 'Your account can edit products, not publish them.'],
    ['a viewer', { ...OwnerUser, permissions: [] }, 'Your account can only view the catalogue.'],
    ['nobody signed in', null, 'You are signed out.'],
  ])('%s sees all of it and reads why', async (_who, user, reason) => {
    publishSession(user);
    await open(waiting(), [live, productRelease(2, { isLive: false })]);
    expect(changeLists()).toHaveLength(4);
    expect(history()).toHaveLength(2);
    expect(page.get('.release-block').text()).toContain(reason);
    expect(offered()).toEqual([]);
  });
});

describe('releases on the wire', () => {
  it('reads absent fields as nobody, never and not live', async () => {
    const raw = {
      ...{ id: 'a', revision: 1, note: 'First release', productCount: 4, collectionCount: 1 },
      ...{ publishedAtUtc: '2026-12-23T14:28:09Z', isMadeBySystem: true, isLive: true, hasSnapshot: true },
    };
    const answers: Record<string, unknown> = {
      '/api/catalogue/releases?pageNumber=2&pageSize=20': { items: [raw], pageNumber: 2, pageSize: 20, totalCount: 21 },
      '/api/catalogue/releases/changes': {
        ...{ fingerprint: 'x', productCount: 1, collectionCount: 0, hasChanges: true, feed: [] },
        products: { added: [{ id: 'n', name: 'N', addedLocales: ['uz'], removedLocales: [], fields: [] }] },
      },
    };
    const api = createProductReleaseApi(
      httpOver((async (input: RequestInfo | URL) => {
        const { pathname, search } = new URL(String(input instanceof Request ? input.url : input), 'https://localhost');
        return Response.json({ data: answers[pathname + search] });
      }) as typeof globalThis.fetch),
    );
    const releases = await api.list({ pageNumber: 2, pageSize: 20 });
    expect(releases.ok && releases.value.totalCount).toBe(21);
    expect(releases.ok && releases.value.items[0]).toMatchObject({
      ...{ publishedBy: null, sourceReleaseId: null, withdrawnAtUtc: null, withdrawnBy: null, withdrawalReason: null },
    });
    const changes = await api.changes();
    expect(
      changes.ok && [changes.value.liveRelease, changes.value.collections, changes.value.products.changed],
    ).toEqual([null, { added: [], changed: [], removed: [] }, []]);
  });
});
