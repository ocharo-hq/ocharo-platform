import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import type { ProductRelease, ReleaseChange, ReleaseChanges } from '../../src/domain/releases/ProductReleases';
import type { PreparedRelease, ReleaseSummary } from '../../src/integration/design/DesignApi';
import type { ReleasePageRequest } from '../../src/integration/releases/ProductReleaseApi';

export const Aziza = { subject: 'person-aziza', name: 'Aziza' };

/** The release at `revision`, live unless `more` says otherwise. */
export function productRelease(revision: number, more: Partial<ProductRelease> = {}): ProductRelease {
  return {
    id: `release-${revision}`,
    revision,
    note: `Publish number ${revision}`,
    productCount: 4,
    collectionCount: 1,
    publishedAtUtc: '2026-12-20T09:00:00Z',
    publishedBy: Aziza,
    isMadeBySystem: false,
    sourceReleaseId: null,
    withdrawnAtUtc: null,
    withdrawnBy: null,
    withdrawalReason: null,
    isLive: true,
    hasSnapshot: true,
    ...more,
  };
}

/** Answers the pages of a history of `releases`, newest first, as the API cuts them. */
export const releasePages =
  (releases: ReadonlyArray<ProductRelease>) =>
  async ({ pageNumber, pageSize }: ReleasePageRequest) =>
    ResultExtensions.ok({
      items: releases.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
      ...{ pageNumber, pageSize, totalCount: releases.length },
    });

/** One changed product or collection. */
export function releaseChange(id: string, name: string, more: Partial<ReleaseChange> = {}): ReleaseChange {
  return { id, name, addedLocales: [], removedLocales: [], fields: [], ...more };
}

/** What a publish would change over `liveRelease`; nothing unless `more` says so. */
export function releaseChanges(more: Partial<ReleaseChanges> = {}): ReleaseChanges {
  return {
    fingerprint: 'f'.repeat(64),
    liveRelease: productRelease(1),
    productCount: 4,
    collectionCount: 1,
    hasChanges: false,
    products: { added: [], changed: [], removed: [] },
    collections: { added: [], changed: [], removed: [] },
    feed: [],
    ...more,
  };
}

/** An edition in a catalogue's history as the API lists one nobody recorded: prepared, unless `more` says otherwise. */
export function editionSummary(more: Partial<ReleaseSummary> = {}): ReleaseSummary {
  return {
    id: 'release-next',
    designRevision: 2,
    slug: 'woven-days',
    locale: 'en',
    createdAtUtc: '2026-12-20T09:00:00Z',
    preparedBy: null,
    publishedAtUtc: null,
    publishedBy: null,
    firstPublishedAtUtc: null,
    firstPublishedBy: null,
    withdrawnAtUtc: null,
    withdrawnBy: null,
    isCurrent: false,
    isOutdated: false,
    excludedProducts: null,
    ...more,
  };
}

/** The answer of a prepare, without products, pages or files unless `more` brings them. */
export function preparedEdition(more: Partial<PreparedRelease> = {}): PreparedRelease {
  return {
    id: 'release-next',
    designId: 'design',
    designRevision: 2,
    slug: 'woven-days',
    locale: 'en',
    title: 'Woven days',
    createdAtUtc: '2026-12-20T09:00:00Z',
    products: [],
    pages: [],
    pdfAsset: null,
    web: null,
    excludedProducts: [],
    ...more,
  };
}
