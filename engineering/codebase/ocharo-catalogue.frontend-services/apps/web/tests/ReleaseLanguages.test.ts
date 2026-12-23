import { flushPromises } from '@vue/test-utils';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmation, feedbackBus, resolveConfirmation } from '../src/application/common/UseFeedback';
import { EditionState, ReleaseSummaryExtensions } from '../src/application/design/ReleaseSummaryExtensions';
import type { PreparedRelease, ReleaseSummary } from '../src/integration/design/DesignApi';
import { api, catalogueDocument, refused } from './helpers/DesignerHost';
import { openScreen, type DesignerScreen } from './helpers/DesignerScreen';
import { editionSummary, preparedEdition } from './helpers/Releases';

vi.mock('../src/integration/design/DesignApi', async (original) => {
  const actual = await original<typeof import('../src/integration/design/DesignApi')>();
  return { ...actual, designApi: Object.fromEntries(Object.keys(actual.designApi).map((key) => [key, vi.fn()])) };
});

let screen: DesignerScreen | undefined;
let clock = Date.UTC(2026, 11, 6);
const errors: string[] = [];
let unsubscribe = () => {};

/** An edition of `locale` at `designRevision`, published on `day` of December unless it is null. */
function edition(
  locale: string,
  designRevision: number,
  day: number | null,
  more: Partial<ReleaseSummary> = {},
): ReleaseSummary {
  const at = (value: number) => `2026-12-${String(value).padStart(2, '0')}T09:00:00+00:00`;
  return editionSummary({
    id: `${locale}-${designRevision}`,
    designRevision,
    slug: `woven-days-${locale}`,
    locale,
    createdAtUtc: at(day ?? 20),
    publishedAtUtc: day === null ? null : at(day),
    ...more,
  });
}
/** Three languages are public; the English edition took over from an earlier one. */
const threeLanguages = () => [
  edition('ru', 5, 12, { isCurrent: true }),
  edition('en', 4, 10, { isCurrent: true }),
  edition('uz', 3, 8, { isCurrent: true }),
  edition('en', 1, 2),
  edition('ru', 1, 1, { withdrawnAtUtc: '2026-12-03T09:00:00+00:00' }),
];
const prepared = (locale: string): PreparedRelease => preparedEdition({ designId: catalogueDocument().id, locale });

async function open(releases: ReleaseSummary[] | null, locale = 'en') {
  if (releases) api.releases.mockResolvedValue(ResultExtensions.ok(releases));
  else api.releases.mockResolvedValue(ResultExtensions.fail(ApiFailureFactory.create('transport')));
  const value = catalogueDocument();
  value.snapshot.locale = locale as typeof value.snapshot.locale;
  value.snapshot.catalogue!.outputs = { web: true, pdf: false };
  screen = await openScreen(value, 'web');
}
const card = () => screen!.page.get('.publication');
const status = () => card().get('.publication-status').text();
/** One language's block in the card, by its English name. */
const language = (name: string) => {
  const block = card()
    .findAll('ul.publication-languages > li')
    .find((item) => item.get('h3').text() === name);
  if (!block) throw new Error(`No language “${name}”.`);
  return block;
};
const rows = (name: string) =>
  language(name)
    .findAll('ul li')
    .map((row) => row.text().split(' · ').slice(0, 2).join(' · '));
async function prepareRelease(locale = 'en') {
  api.preparation.mockResolvedValue(
    ResultExtensions.ok({ designRevision: 2, fingerprint: 'f'.repeat(64), pdfPageIds: [] }),
  );
  api.prepare.mockResolvedValue(ResultExtensions.ok(prepared(locale)));
  await screen!.button('Prepare release').trigger('click');
  await flushPromises();
}
/** Prepares a release and answers the question Publish asks about it. */
async function publishQuestion(locale = 'en') {
  await prepareRelease(locale);
  await screen!.button('Publish catalogue').trigger('click');
  await flushPromises();
  return confirmation.value?.message;
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  feedbackBus.reset();
  errors.length = 0;
  unsubscribe = feedbackBus.subscribe((notice) => {
    if (notice.tone === 'danger') errors.push(String(notice.description));
  });
  clock += 60_000;
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
});
afterEach(() => {
  resolveConfirmation(false);
  unsubscribe();
  screen?.page.unmount();
  screen = undefined;
});

describe('editions per language', () => {
  it('names the edition each language’s address opens as public and the one before it as replaced', () => {
    const languages = ReleaseSummaryExtensions.byLanguage(threeLanguages(), 'uz');
    expect(languages.map(({ locale, current }) => [locale, current?.designRevision])).toEqual([
      ['uz', 3],
      ['ru', 5],
      ['en', 4],
    ]);
    expect(languages[2]!.editions.map(({ release, state }) => [release.designRevision, state])).toEqual([
      [4, EditionState.Published],
      [1, EditionState.Replaced],
    ]);
    expect(languages[1]!.editions.map(({ state }) => state)).toEqual([EditionState.Published, EditionState.Withdrawn]);
  });

  it('takes the API’s word for what is public, whatever the dates say', () => {
    const [english] = ReleaseSummaryExtensions.byLanguage(
      [edition('en', 2, 9), edition('en', 1, 1, { isCurrent: true })],
      'en',
    );
    expect(english!.current?.designRevision).toBe(1);
    expect(english!.editions.map(({ state }) => state)).toEqual([EditionState.Replaced, EditionState.Published]);
  });

  it('calls nothing public when the API names none, and still lists its own language without editions', () => {
    const [english, uzbek] = ReleaseSummaryExtensions.byLanguage([edition('uz', 2, 4)], 'en');
    expect([english!.current, english!.editions]).toEqual([null, []]);
    expect([uzbek!.current, uzbek!.editions[0]!.state]).toEqual([null, EditionState.Withdrawn]);
  });
});

describe('the publication card', () => {
  it('says what is public in each language, links it and lists its history', async () => {
    await open(threeLanguages());
    expect(status()).toBe('· Published: English (revision 4), Uzbek (revision 3), Russian (revision 5)');
    expect(
      card()
        .findAll('a')
        .map((link) => [link.text(), link.attributes('href')]),
    ).toEqual([
      ['Open public catalogue: English', '/c/woven-days-en?locale=en'],
      ['Open public catalogue: Uzbek', '/c/woven-days-uz?locale=uz'],
      ['Open public catalogue: Russian', '/c/woven-days-ru?locale=ru'],
    ]);
    expect(rows('English')).toEqual(['Revision 4 · Published', 'Revision 1 · Replaced']);
    expect(rows('Russian')).toEqual(['Revision 5 · Published', 'Revision 1 · Withdrawn']);
  });

  it('lists an edition once it is prepared', async () => {
    await open([edition('en', 1, 2, { isCurrent: true })]);
    api.releases.mockResolvedValue(
      ResultExtensions.ok([edition('en', 2, null), edition('en', 1, 2, { isCurrent: true })]),
    );
    await prepareRelease();
    expect(rows('English')).toEqual(['Revision 2 · Prepared', 'Revision 1 · Published']);
    expect(status()).toBe('· Published: English (revision 1)');
  });

  it('says the open language is not public beside one that is', async () => {
    await open([edition('uz', 3, 8, { isCurrent: true })]);
    expect(status()).toBe('· Published: Uzbek (revision 3)');
    expect(language('English').text()).toContain('Not public');
    expect(language('English').find('a').exists()).toBe(false);
  });

  it('says when what is public could not be read, claims nothing, and reads it again on request', async () => {
    await open(null);
    const alert = card().get('[role="alert"]');
    expect(alert.text()).toContain('Could not read which editions are public.');
    expect(alert.text()).toContain('Could not connect to the catalogue service.');
    expect(card().text()).not.toContain('Not public');
    expect(errors).toEqual([]);
    api.releases.mockResolvedValue(ResultExtensions.ok(threeLanguages()));
    await screen!.button('Retry').trigger('click');
    await flushPromises();
    expect(card().find('[role="alert"]').exists()).toBe(false);
    expect(status()).toContain('Published: English');
  });

  it('claims nothing it cannot read any more', async () => {
    await open(threeLanguages());
    api.releases.mockResolvedValue(refused(500, 'Down'));
    api.revisions.mockResolvedValue(ResultExtensions.ok([]));
    await screen!.button('Load saved history').trigger('click');
    await flushPromises();
    expect(card().text()).toContain('Could not read which editions are public.');
    expect(card().find('.publication-status').exists()).toBe(false);
  });
});

describe('the publish question', () => {
  it('names the edition it replaces and the languages it leaves alone', async () => {
    await open(threeLanguages());
    const question = await publishQuestion();
    expect(question).toMatch(
      /^Publish revision 2 in English\? It replaces the public English edition: revision 4, published 10 Dec 2026, 14:00\. What is public in Uzbek and Russian stays as it is\.$/,
    );
  });

  it('says when a language has no public edition yet', async () => {
    await open([edition('en', 4, 10, { isCurrent: true })], 'uz');
    expect(await publishQuestion('uz')).toBe(
      'Publish revision 2 in Uzbek? No Uzbek edition is public now. What is public in English stays as it is.',
    );
  });

  it('asks about what is public now, not when the designer opened', async () => {
    await open([]);
    api.releases.mockResolvedValue(ResultExtensions.ok([edition('en', 9, 11, { isCurrent: true })]));
    expect(await publishQuestion()).toContain('It replaces the public English edition: revision 9');
  });

  it('publishes nothing while what it would replace is unknown', async () => {
    await open(null);
    expect(await publishQuestion()).toBeUndefined();
    expect(api.publish).not.toHaveBeenCalled();
    expect(errors).toEqual(['Nothing was published: the public editions could not be read. Try again.']);
    expect(screen!.button('Publish catalogue').attributes('aria-disabled')).not.toBe('true');
  });

  it('publishes on yes, and Cancel keeps the prepared release', async () => {
    await open(threeLanguages());
    await publishQuestion();
    resolveConfirmation(false);
    await flushPromises();
    expect(api.publish).not.toHaveBeenCalled();
    const next = edition('en', 2, 21, { isCurrent: true });
    api.publish.mockResolvedValue(ResultExtensions.ok(next));
    const before = threeLanguages().map((item) => (item.locale === 'en' ? { ...item, isCurrent: false } : item));
    api.releases.mockResolvedValue(ResultExtensions.ok([next, ...before]));
    await screen!.button('Publish catalogue').trigger('click');
    await flushPromises();
    resolveConfirmation(true);
    await flushPromises();
    expect(api.publish).toHaveBeenCalledExactlyOnceWith(catalogueDocument().id, 'release-next', 2);
    expect(rows('English')).toEqual(['Revision 2 · Published', 'Revision 4 · Replaced', 'Revision 1 · Replaced']);
  });
});

describe('the withdraw question', () => {
  const ask = async () => {
    await screen!.button('Withdraw catalogue').trigger('click');
    await flushPromises();
    return confirmation.value?.message;
  };

  it('names every language it takes down', async () => {
    await open(threeLanguages());
    expect(await ask()).toBe(
      'Withdraw every public edition of this catalogue: English, Uzbek, and Russian? Existing public links will stop serving it.',
    );
  });

  it('never waits for a read that fails: it takes down whatever is public', async () => {
    await open(null);
    expect(await ask()).toBe(
      'Withdraw every public edition of this catalogue? Existing public links will stop serving it.',
    );
    api.withdraw.mockResolvedValue(ResultExtensions.ok(undefined));
    resolveConfirmation(true);
    await flushPromises();
    expect(api.withdraw).toHaveBeenCalledOnce();
  });
});
