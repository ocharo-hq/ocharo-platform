import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import {
  confirmation,
  feedbackBus,
  resolveConfirmation,
  type ConfirmationAnswer,
} from '@/application/common/hooks/UseFeedback';
import type { PublishInput } from '@/domain/common/models/Commerce';

import {
  editionOf,
  listedRelease,
  openCommerce,
  releaseOf,
  releasePage,
  savedDraft,
  wouldRemove,
} from './helpers/Commerce';
import { fieldControl, fieldValue } from './helpers/Fields';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  releases: vi.fn(),
  publish: vi.fn(),
  withdraw: vi.fn(),
  activate: vi.fn(),
  image: vi.fn(),
}));
vi.mock('@/integration/common/CommerceApi', () => ({ createCommerceApi: () => api }));

const conflict = (detail: string) =>
  ResultExtensions.fail(ApiFailureFactory.create('http', { status: 409, headers: new Headers() }, { detail }));

let page: Awaited<ReturnType<typeof openCommerce>>;
/** One row of the release list. */
const row = (revision: number) =>
  page.wrapper.findAll('article').find((item) => item.text().includes(`Note ${revision}`))!;
const action = (revision: number, label: string) =>
  row(revision)
    .findAll('button')
    .find((item) => item.text() === label);
async function openReleases(options: Parameters<typeof openCommerce>[0] = {}): Promise<void> {
  page = await openCommerce(options);
  await page.press('Publish & history');
}
async function answer(decision: ConfirmationAnswer): Promise<void> {
  resolveConfirmation(decision);
  await flushPromises();
}

beforeEach(() => {
  api.get.mockResolvedValue(ResultExtensions.ok(savedDraft()));
  api.releases.mockResolvedValue(
    releasePage([
      listedRelease(3, { isLive: true }),
      listedRelease(2),
      listedRelease(1, { withdrawnAt: '2026-10-02T00:00:00Z' }),
    ]),
  );
  api.publish.mockReset();
  api.activate.mockReset();
});
afterEach(() => {
  resolveConfirmation(false);
  page?.wrapper.unmount();
  vi.restoreAllMocks();
});

/** What each publish asked for beyond the draft. */
const sent = () =>
  api.publish.mock.calls.map((call) => {
    const { editionIds, allowRemovals } = call[2] as PublishInput;
    return { editionIds, allowRemovals };
  });
/** The entries of each list the open question shows. */
const asked = () => confirmation.value?.lists.map((list) => list.items);
const published = (sourceRevision = 3) =>
  ResultExtensions.ok(releaseOf(4, { sourceRevision, isLive: true, note: 'Note 4' }));

describe('publishing that takes something off the public site', () => {
  const removed = Array.from({ length: 12 }, (_, index) => `product 'silk-coat-${index + 1}' (uz, ru, en)`);
  beforeEach(async () => {
    await openReleases();
    await fieldControl(page.wrapper, 'Release or withdrawal note').setValue('Autumn');
    api.publish.mockResolvedValueOnce(wouldRemove(removed)).mockImplementationOnce(() => {
      api.releases.mockResolvedValue(releasePage([listedRelease(4, { isLive: true }), listedRelease(3)]));
      return Promise.resolve(published());
    });
  });

  it('names all of it, however long the list is, and publishes only after a yes', async () => {
    await page.press('Publish catalogue');
    expect(asked()).toEqual([removed]);
    expect(confirmation.value?.alternativeLabel).toBeNull();
    expect(sent()).toEqual([{ editionIds: [], allowRemovals: false }]);

    await answer(true);
    expect(sent()[1]).toEqual({ editionIds: [], allowRemovals: true });
    expect(page.wrapper.text()).toContain('Release 4 published');
    expect(row(4).text()).toContain('Live');
    expect(row(3).text()).not.toContain('Live');
  });

  it('publishes nothing after a no, keeps the note and shows no error', async () => {
    const notify = vi.spyOn(feedbackBus, 'notify');
    await page.press('Publish catalogue');
    await answer(false);
    expect(api.publish).toHaveBeenCalledOnce();
    expect(fieldValue(page.wrapper, 'Release or withdrawal note')).toBe('Autumn');
    expect(notify).not.toHaveBeenCalled();
  });

  it('asks nothing about another conflict, and shows its reason', async () => {
    const notify = vi.spyOn(feedbackBus, 'notify');
    api.publish.mockReset().mockResolvedValue(conflict('This draft revision already has an active release.'));
    await page.press('Publish catalogue');
    expect(confirmation.value).toBeNull();
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ description: expect.stringContaining('already has an active release') }),
    );
  });
});

describe('publishing while other catalogues wait for approval', () => {
  const editions = [editionOf('summer', { title: 'Summer 2026' }), editionOf('winter', { slug: null, locale: 'ru' })];
  const draft = (revision: number) => savedDraft(revision, (next) => (next.catalogueEditions = editions));
  const waiting = wouldRemove(
    ["catalogue 'summer' (en)", 'the ru catalogue', "product 'coat' (en)"],
    ['summer', 'winter'],
  );
  beforeEach(async () => {
    api.get.mockResolvedValue(ResultExtensions.ok(draft(3)));
    await openReleases();
    await fieldControl(page.wrapper, 'Release or withdrawal note').setValue('Autumn');
  });

  it('offers to approve them together by name, and says what no approval keeps', async () => {
    api.publish
      .mockResolvedValueOnce(waiting)
      .mockResolvedValueOnce(wouldRemove(["product 'coat' (en)"]))
      .mockResolvedValueOnce(published(4));
    await page.press('Publish catalogue');
    expect(asked()).toEqual([['Summer 2026 · English', 'winter · Русский'], ["product 'coat' (en)"]]);

    api.get.mockResolvedValue(ResultExtensions.ok(draft(4)));
    await answer(true);
    // The product was named and agreed to, so nothing is asked twice.
    expect(confirmation.value).toBeNull();
    expect(sent()).toEqual([
      { editionIds: [], allowRemovals: false },
      { editionIds: ['summer', 'winter'], allowRemovals: false },
      { editionIds: ['summer', 'winter'], allowRemovals: true },
    ]);
    // Approving them saved the draft again, so the next save starts from that revision.
    expect(page.wrapper.text()).toContain('Draft 4');
    expect(page.wrapper.text()).toContain('Release 4 published');
  });

  it('asks again when the approved edition itself loses something', async () => {
    api.publish
      .mockResolvedValueOnce(wouldRemove(["catalogue 'summer' (en)"], ['summer']))
      .mockResolvedValueOnce(wouldRemove(["the PDF of catalogue 'summer' (en)"]))
      .mockResolvedValueOnce(published());
    await page.press('Publish catalogue');
    await answer(true);
    expect(asked()).toEqual([["the PDF of catalogue 'summer' (en)"]]);
    expect(sent()).toHaveLength(2);
    await answer(true);
    expect(sent()[2]).toEqual({ editionIds: ['summer'], allowRemovals: true });
  });

  it('publishes without them when the operator lets them go', async () => {
    api.publish.mockResolvedValueOnce(waiting).mockResolvedValueOnce(published());
    await page.press('Publish catalogue');
    expect(confirmation.value?.alternativeLabel).toBe('Publish without them');
    await answer('alternative');
    expect(sent()[1]).toEqual({ editionIds: [], allowRemovals: true });
  });
});

describe('the release the public site serves', () => {
  it('is marked, and an earlier one can be made live again after a question', async () => {
    await openReleases();
    expect(row(3).text()).toContain('Live');
    expect(action(3, 'Make live again')).toBeUndefined();
    expect(action(1, 'Make live again')).toBeUndefined();

    api.activate.mockResolvedValue(
      ResultExtensions.ok(
        listedRelease(2, { isLive: true, activatedAt: '2026-10-05T08:00:00Z', activatedBy: 'Second owner' }),
      ),
    );
    await action(2, 'Make live again')!.trigger('click');
    expect(confirmation.value?.message).toContain('release 2');
    expect(api.activate).not.toHaveBeenCalled();
    await answer(true);
    expect(api.activate).toHaveBeenCalledWith('org', 'brand', 'release-2', expect.any(AbortSignal));
    expect(row(2).text()).toContain('Live');
    expect(action(3, 'Make live again')).toBeDefined();
    expect(page.wrapper.text()).toContain('Release 2 is live again');
    expect(row(2).text()).toMatch(/Made live again .*2026.* · Second owner/);
    expect(row(3).text()).not.toContain('Second owner');
  });

  it('stays as it is after a no, and after a refusal, which is said', async () => {
    const notify = vi.spyOn(feedbackBus, 'notify');
    await openReleases();
    await action(2, 'Make live again')!.trigger('click');
    await answer(false);
    expect(api.activate).not.toHaveBeenCalled();

    api.activate.mockResolvedValue(
      ResultExtensions.fail(
        ApiFailureFactory.create('http', { status: 404, headers: new Headers() }, { detail: 'Release unavailable.' }),
      ),
    );
    await action(2, 'Make live again')!.trigger('click');
    await answer(true);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ description: 'Release unavailable.' }));
    expect(row(3).text()).toContain('Live');
  });

  it('is offered to nobody who may not publish', async () => {
    await openReleases({ canApprove: false });
    expect(action(2, 'Make live again')).toBeUndefined();
  });

  it('is none once it is withdrawn, so every other release can come back', async () => {
    api.withdraw.mockResolvedValue(ResultExtensions.ok(undefined));
    await openReleases();
    await fieldControl(page.wrapper, 'Release or withdrawal note').setValue('Wrong copy');
    api.releases.mockResolvedValue(
      releasePage([listedRelease(3, { withdrawnAt: '2026-10-03T00:00:00Z' }), listedRelease(2)]),
    );
    await action(3, 'Withdraw with note')!.trigger('click');
    await flushPromises();
    expect(row(3).text()).toContain('Withdrawn');
    expect(fieldValue(page.wrapper, 'Release or withdrawal note')).toBe('');
    expect(action(2, 'Make live again')).toBeDefined();
  });
});
