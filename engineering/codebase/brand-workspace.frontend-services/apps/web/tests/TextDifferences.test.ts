import { describe, expect, it } from 'vitest';

import type { CommerceSnapshot } from '@/domain/common/models/Commerce';
import type { DraftInput } from '@/domain/common/models/Workspace';
import { readNewerRevision } from '@/domain/common/NewerRevision';
import { commerceDifferences, draftDifferences } from '@/domain/common/TextDifferences';

import { editionOf, productNamed, savedDraft } from './helpers/Commerce';

const draft: DraftInput = {
  brandId: 'brand',
  title: 'Autumn',
  caption: 'Caption',
  language: 'en',
  destination: 'Telegram',
  sourceNotes: '',
  mediaIds: ['one', 'two'],
};
const record = (change: (snapshot: CommerceSnapshot) => void = () => {}) =>
  savedDraft(1, (snapshot) => {
    snapshot.products.push(productNamed('coat', 'Coat'), productNamed('vest', ''));
    change(snapshot);
  }).snapshot;

describe('where a text differs from a revision', () => {
  it('is named by the parts of the draft’s form', () => {
    expect(draftDifferences(draft, { ...draft })).toEqual([]);
    expect(draftDifferences(draft, { ...draft, caption: 'Other', mediaIds: ['two', 'one'] })).toEqual([
      { name: 'Caption' },
      { name: 'Images' },
    ]);
  });

  it('is named by the sections and products of a brand’s record', () => {
    const revision = record((snapshot) => {
      snapshot.identity.tagline.en = 'Other';
      snapshot.products[0]!.document.sizes = ['L'];
      snapshot.products[1] = productNamed('silk', 'Silk');
    });
    expect(commerceDifferences(record(), revision)).toEqual([
      { name: 'Brand identity' },
      { name: 'Coat', isProduct: true },
      { name: 'vest', isProduct: true, onlyIn: 'text' },
      { name: 'Silk', isProduct: true, onlyIn: 'revision' },
    ]);
  });

  it('is nothing where the server alone writes, or keeps what the text does not name', () => {
    const revision = record((snapshot) => {
      snapshot.catalogueEditions = [editionOf('summer')];
      snapshot.products[0]!.revision = 7;
      snapshot.products[0]!.translations = { fr: snapshot.products[0]!.document.locales.en };
      snapshot.identity = { ...snapshot.identity };
    });
    expect(commerceDifferences(record(), revision)).toEqual([]);
  });
});

describe('the refusal of a save over an older revision', () => {
  const author = { personId: 'bek', person: 'Bek', revisions: 1, lastRevision: 3, lastSavedAtUtc: '2026-12-23' };
  const problem = { code: 'Conflict', reason: 'revision_stale', currentRevision: 3, savedSince: [author] };

  it('names the newest revision and who saved since', () => {
    expect(readNewerRevision(problem)).toEqual({ currentRevision: 3, savedSince: [author] });
    // The wire leaves a null name out.
    const nameless = { ...author, person: undefined };
    expect(readNewerRevision({ ...problem, savedSince: [nameless, 'broken'] })).toEqual({
      currentRevision: 3,
      savedSince: [{ ...author, person: null }],
    });
  });

  it('is told from every other problem', () => {
    for (const other of [
      null,
      { ...problem, reason: 'publication_would_remove' },
      { ...problem, currentRevision: 0 },
      { ...problem, savedSince: undefined },
    ])
      expect(readNewerRevision(other)).toBeNull();
  });
});
