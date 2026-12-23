import type { CollectionDetail, CollectionDocument } from '../../src/domain/catalogue/CatalogueModels';

/** The stored autumn collection at `revision`, with `change` applied. */
export function storedCollection(revision: number, change: Partial<CollectionDocument> = {}): CollectionDetail {
  const { uz, ru, en } = change.names ?? { uz: 'Kuz', ru: null, en: 'Autumn' };
  return {
    revision,
    updatedAt: '2026-12-01T00:00:00Z',
    names: { uz, ...(ru ? { ru } : {}), ...(en ? { en } : {}) },
    savedBy: null,
    document: {
      id: 'kuz',
      names: { uz: 'Kuz', ru: null, en: 'Autumn' },
      description: null,
      productIds: ['nimcha-v01'],
      isPublished: false,
      sortOrder: 0,
      ...change,
    },
  };
}
