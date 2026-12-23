import { flushPromises } from '@vue/test-utils';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmation, feedbackBus, resolveConfirmation } from '../src/application/common/UseFeedback';
import type { ReleaseSummary } from '../src/integration/design/DesignApi';
import { sourceFixture } from './NativeDesignFixture';
import { api, catalogueDocument } from './helpers/DesignerHost';
import { openScreen, type DesignerScreen } from './helpers/DesignerScreen';
import { Aziza, editionSummary, preparedEdition } from './helpers/Releases';

vi.mock('../src/integration/design/DesignApi', async (original) => {
  const actual = await original<typeof import('../src/integration/design/DesignApi')>();
  return { ...actual, designApi: Object.fromEntries(Object.keys(actual.designApi).map((key) => [key, vi.fn()])) };
});

const lost = () => ResultExtensions.fail(ApiFailureFactory.create('transport'));
const prepared = (more: Partial<ReleaseSummary> = {}) => editionSummary({ preparedBy: Aziza, ...more });
const published = prepared({ isCurrent: true, publishedAtUtc: '2026-12-20T10:00:00Z', publishedBy: Aziza });
const errors: string[] = [];
let unsubscribe = () => {};
let screen: DesignerScreen;

/** Has the API list `editions`, or fail the read. */
const serve = (editions: ReleaseSummary[] | null) =>
  api.releases.mockResolvedValue(editions ? ResultExtensions.ok(editions) : lost());
async function open(editions: ReleaseSummary[] | null, document = catalogueDocument()) {
  serve(editions);
  screen = await openScreen(document, 'web');
}
async function press(text: string) {
  await screen.button(text).trigger('click');
  await flushPromises();
}
async function answer(isAccepted: boolean) {
  resolveConfirmation(isAccepted);
  await flushPromises();
}
const card = () => screen.page.get('.publication');
const waiting = () => screen.page.findAll('.publication-waiting li');
const review = () => document.querySelector<HTMLElement>('.edition-review');
async function openReview() {
  await waiting()[0]!.get('button').trigger('click');
  await flushPromises();
}

beforeEach(() => {
  vi.clearAllMocks();
  feedbackBus.reset();
  errors.length = 0;
  unsubscribe = feedbackBus.subscribe((notice) => {
    if (notice.tone === 'danger') errors.push(String(notice.description));
  });
});
afterEach(() => {
  resolveConfirmation(false);
  unsubscribe();
  screen.page.unmount();
  document.body.innerHTML = '';
});

describe('the publication card after a write', () => {
  it('shows a published edition although the read after it failed', async () => {
    await open([prepared()]);
    api.publish.mockResolvedValue(ResultExtensions.ok(published));
    await press('Publish catalogue');
    serve(null);
    await answer(true);
    expect(errors).toEqual([]);
    expect(card().get('summary').text()).toContain('Published');
    expect(card().text()).toContain('Revision 2 · Published');
    expect(waiting()).toHaveLength(0);
  });

  it('shows nothing public after a withdrawal although the read after it failed', async () => {
    await open([published]);
    api.withdraw.mockResolvedValue(ResultExtensions.ok(undefined));
    await press('Withdraw catalogue');
    serve(null);
    await answer(true);
    expect(errors).toEqual([]);
    expect(card().text()).toContain('Revision 2 · Withdrawn');
    expect(card().text()).not.toContain('Revision 2 · Published');
  });

  it('reads the editions again after a publish whose answer was lost', async () => {
    await open([prepared()]);
    api.publish.mockResolvedValue(lost());
    await press('Publish catalogue');
    serve([published]);
    await answer(true);
    expect(errors).toEqual([expect.stringContaining('Check the history before you try again.')]);
    expect(card().get('summary').text()).toContain('Published');
    expect(screen.button('Publish catalogue').attributes('aria-disabled')).toBe('true');
  });

  it('reads them again after a withdrawal and a prepare whose answers were lost', async () => {
    const document = catalogueDocument();
    document.snapshot.catalogue!.outputs = { web: true, pdf: false };
    await open([published], document);
    api.withdraw.mockResolvedValue(lost());
    await press('Withdraw catalogue');
    serve([{ ...published, isCurrent: false, withdrawnAtUtc: '2026-12-21T10:00:00Z' }]);
    await answer(true);
    expect(card().text()).toContain('Revision 2 · Withdrawn');

    api.preparation.mockResolvedValue(
      ResultExtensions.ok({ designRevision: 2, fingerprint: 'f', pdfPageIds: [] } as never),
    );
    api.prepare.mockResolvedValue(lost());
    serve([prepared({ id: 'made' })]);
    await press('Prepare release');
    expect(waiting()).toHaveLength(1);
  });

  it('reads them again when the tab is shown again, and keeps what it knew when that read fails', async () => {
    await open([prepared()]);
    serve([published]);
    document.dispatchEvent(new Event('visibilitychange'));
    await flushPromises();
    expect(card().get('summary').text()).toContain('Published');
    serve(null);
    document.dispatchEvent(new Event('visibilitychange'));
    await flushPromises();
    expect(card().get('summary').text()).toContain('Published');
    expect(errors).toEqual([]);
  });
});

describe('the publish question', () => {
  it('names the time of the replaced edition in Tashkent, whatever the clock of the machine', async () => {
    const before = prepared({
      ...{ id: 'public', designRevision: 1, isCurrent: true, publishedBy: Aziza },
      publishedAtUtc: '2026-12-19T21:30:00Z',
    });
    await open([prepared(), before]);
    await press('Publish catalogue');
    expect(confirmation.value?.message).toContain('revision 1, published 20 Dec 2026, 02:30.');
  });
});

describe('the review of an edition', () => {
  const { document: product, revision } = sourceFixture().products[0]!;
  const frozen = (at: number) => preparedEdition({ products: [{ id: product.id, name: 'Waistcoat', revision: at }] });

  it('opens for one prepared here while the list cannot be read', async () => {
    const document = catalogueDocument();
    document.snapshot.catalogue!.outputs = { web: true, pdf: false };
    await open([], document);
    api.preparation.mockResolvedValue(
      ResultExtensions.ok({ designRevision: 2, fingerprint: 'f', pdfPageIds: [] } as never),
    );
    api.prepare.mockResolvedValue(ResultExtensions.ok(preparedEdition()));
    api.release.mockResolvedValue(ResultExtensions.ok(preparedEdition()));
    serve(null);
    await press('Prepare release');
    await openReview();
    expect(errors).toEqual([]);
    expect(review()).not.toBeNull();
  });

  it('names no product as saved since when the edition holds the newest save of it', async () => {
    // The designer opened before the save the edition was prepared from; the settings then outdated the edition.
    api.release.mockResolvedValue(ResultExtensions.ok(frozen(revision + 1)));
    await open([prepared({ isOutdated: true })]);
    await openReview();
    expect(review()!.textContent).not.toContain('Saved since');
  });

  it('names a product somebody saved after the designer opened', async () => {
    api.release.mockResolvedValue(ResultExtensions.ok(frozen(revision)));
    await open([prepared({ isOutdated: true })]);
    const source = sourceFixture();
    source.products[0]!.revision = revision + 1;
    api.source.mockResolvedValue(ResultExtensions.ok(source));
    await openReview();
    expect(review()!.textContent).toContain(`Waistcoat (${product.id})`);
    expect(review()!.textContent).toContain('Saved since');
  });
});
