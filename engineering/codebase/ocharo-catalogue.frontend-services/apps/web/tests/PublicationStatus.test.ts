import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { feedbackBus } from '../src/application/common/UseFeedback';
import type { ReleaseSummary } from '../src/integration/design/DesignApi';
import { api, catalogueDocument, openDesigner, serveCatalogue, type DesignerHost } from './helpers/DesignerHost';
import { openScreen, type DesignerScreen } from './helpers/DesignerScreen';
import { editionSummary } from './helpers/Releases';
import { deferred } from './helpers/SheetPages';

vi.mock('../src/integration/design/DesignApi', async (original) => {
  const actual = await original<typeof import('../src/integration/design/DesignApi')>();
  return { ...actual, designApi: Object.fromEntries(Object.keys(actual.designApi).map((key) => [key, vi.fn()])) };
});

type Releases = Awaited<ReturnType<typeof api.releases>>;
const edition = (designRevision: number, publishedAtUtc: string): ReleaseSummary =>
  editionSummary({
    id: `release-${designRevision}`,
    designRevision,
    slug: `edition-${designRevision}`,
    locale: 'ru',
    publishedAtUtc,
    isCurrent: true,
  });
const errors: string[] = [];
let unsubscribe = () => {};
let screen: DesignerScreen | undefined;
let host: DesignerHost | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  feedbackBus.reset();
  errors.length = 0;
  unsubscribe = feedbackBus.subscribe((notice) => {
    if (notice.tone === 'danger') errors.push(String(notice.description));
  });
});
afterEach(() => {
  unsubscribe();
  screen?.page.unmount();
  host?.wrapper.unmount();
  screen = host = undefined;
});
const summary = () => screen!.page.get('.publication summary').text();

describe('a catalogue’s publication as it opens (CG-06)', () => {
  it('says it is public and links the edition before anything is clicked', async () => {
    api.releases.mockResolvedValue(ResultExtensions.ok([edition(2, '2026-12-02T00:00:00Z')]));
    screen = await openScreen(catalogueDocument(), 'web');
    expect(summary()).toContain('Published: Russian (revision 2)');
    expect(screen.page.get('.publication a').attributes('href')).toBe('/c/edition-2?locale=ru');
    expect(api.revisions).not.toHaveBeenCalled();
  });

  it('says one that was never prepared is not public', async () => {
    api.releases.mockResolvedValue(ResultExtensions.ok([]));
    screen = await openScreen(catalogueDocument(), 'pdf');
    expect(summary()).toContain('Not public');
    expect(screen.button('Withdraw catalogue').attributes('aria-disabled')).toBe('true');
  });

  it('never holds the designer for the read, and claims nothing until it is answered', async () => {
    const answer = deferred<Releases>();
    api.releases.mockReturnValue(answer.promise);
    screen = await openScreen(catalogueDocument(), 'web');
    expect(summary()).toBe('Publication and saved history');
    expect(screen.button('Undo').element.disabled).toBe(true);
    expect(screen.field('Name').element.disabled).toBe(false);
    answer.resolve(ResultExtensions.fail(ApiFailureFactory.create('transport')));
    await flushPromises();
    expect([summary(), errors]).toEqual(['Publication and saved history', []]);
    expect(screen.page.get('.publication [role="alert"]').text()).toContain(
      'Could not read which editions are public.',
    );
  });

  it('still reads the saved revisions the first time the card opens', async () => {
    api.releases.mockResolvedValue(ResultExtensions.ok([]));
    api.revisions.mockResolvedValue(
      ResultExtensions.ok([{ revision: 2, title: 'Woven days', savedAtUtc: '2026-12-01T00:00:00Z', savedBy: null }]),
    );
    screen = await openScreen(catalogueDocument(), 'web');
    const details = screen.page.get<HTMLDetailsElement>('.publication details');
    details.element.open = true;
    await details.trigger('toggle');
    await flushPromises();
    expect(details.text()).toContain('Revision 2 · Woven days');
  });

  it('reads the saved revisions of a card opened while a save still runs, once it is done', async () => {
    api.releases.mockResolvedValue(ResultExtensions.ok([]));
    api.revisions.mockResolvedValue(
      ResultExtensions.ok([{ revision: 3, title: 'Renamed', savedAtUtc: '2026-12-01T00:00:00Z', savedBy: null }]),
    );
    screen = await openScreen(catalogueDocument(), 'web');
    await screen.enter('Name', 'Renamed');
    const answer = deferred<Awaited<ReturnType<typeof api.get>>>();
    api.get.mockReturnValueOnce(answer.promise);
    await screen.button('Save catalogue').trigger('click');
    await flushPromises();
    const details = screen.page.get<HTMLDetailsElement>('.publication details');
    details.element.open = true;
    await details.trigger('toggle');
    await flushPromises();
    expect(api.revisions).not.toHaveBeenCalled();

    const saved = catalogueDocument();
    answer.resolve(ResultExtensions.ok({ ...saved, title: 'Renamed', revision: 3 }));
    await flushPromises();
    expect(details.text()).toContain('Revision 3 · Renamed');
    expect(api.revisions).toHaveBeenCalledOnce();
  });

  it('keeps the newest answer when the opening read arrives after a publication', async () => {
    const opening = deferred<Releases>();
    serveCatalogue(catalogueDocument());
    api.releases
      .mockReturnValueOnce(opening.promise)
      .mockResolvedValue(ResultExtensions.ok([edition(2, '2026-12-02T00:00:00Z')]));
    api.revisions.mockResolvedValue(ResultExtensions.ok([]));
    host = await openDesigner();
    expect([host.editor.busy.value, host.editor.releasesLoaded.value]).toEqual([false, false]);
    await host.editor.history();
    opening.resolve(ResultExtensions.ok([]));
    await flushPromises();
    expect(host.editor.releases.value.map((item) => item.designRevision)).toEqual([2]);
  });
});
