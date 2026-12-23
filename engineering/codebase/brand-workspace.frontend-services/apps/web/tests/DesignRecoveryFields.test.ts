import { describe, expect, it } from 'vitest';

import type { DesignSnapshot } from '@/domain/common/models/EditorModels';
import { recoverySnapshot, validateRecovery, type DesignRecoveryScope } from '@/domain/design/DesignRecovery';

const brandId = '33333333-3333-4333-8333-333333333333';
const scope: DesignRecoveryScope = {
  userId: '11111111-1111-4111-8111-111111111111',
  organizationId: '22222222-2222-4222-8222-222222222222',
  kind: 'catalogue',
};
const copy = {
  collection: 'Spring',
  coverNote: 'New silk',
  header: 'Atelier',
  footer: 'By order',
  sizes: 'Sizes',
  pieces: 'pieces',
  priceOnRequest: 'On request',
  prices: 'Prices',
  materials: 'Materials',
  decoration: 'Decoration',
};
const frame = { x: 10, y: 10, width: 80, height: 20 };

/** A catalogue connected to a brand, with every field of the document type set. */
function connected(): DesignSnapshot {
  return {
    schemaVersion: 1,
    kind: 'catalogue',
    templateId: 'fixture',
    locale: 'en',
    catalogueSettings: {
      copyByLocale: { en: copy, ar: { ...copy, collection: 'ربيع' } },
      mediaGroup: 'model',
      brandId,
      sourceRevision: 3,
      priceDisplay: { show: true, showCurrency: false, showQuantity: true, showRetail: false, showWholesale: true },
    },
    catalogue: {
      slug: 'spring-silk',
      description: 'Spring edition',
      isActive: false,
      outputs: { web: true, pdf: true },
      web: {
        theme: 'grid',
        pages: [{ id: 'web-1', title: 'Coats', layout: 'collage', isActive: false, productIds: ['coat-01'] }],
      },
    },
    pages: [
      {
        isActive: false,
        id: 'page-1',
        title: 'Coats',
        width: 210,
        height: 297,
        background: '#ffffff',
        productIds: ['coat-01'],
        catalogueSource: {
          brandId,
          revision: 3,
          productRevision: 2,
          productId: 'coat-01',
          layout: 'product',
          currency: 'USD',
          imageHashes: ['a'.repeat(64)],
          mediaGroup: 'detail',
        },
        elements: [
          {
            id: 'title',
            binding: { kind: 'shared', field: 'collection' },
            direction: 'rtl',
            type: 'text',
            label: 'Title',
            ...frame,
            text: 'ربيع',
            color: '#111111',
            fontFamily: 'serif',
            fontSize: 9,
            fontWeight: 'bold',
            align: 'right',
            letterSpacing: 1,
            lineHeight: 1.2,
          },
          {
            id: 'price',
            binding: { kind: 'product', field: 'price', index: 1, productId: 'coat-01' },
            direction: 'ltr',
            type: 'text',
            label: 'Price',
            ...frame,
            text: '40',
            productId: 'coat-01',
            groupId: 'prices',
            tier: 'bulk',
            priceLabel: 'From 10',
            role: 'price',
          },
          {
            id: 'photo',
            type: 'image',
            label: 'Photo',
            ...frame,
            src: '/templates/photo.jpg',
            fit: 'cover',
            cropX: 20,
            cropY: 80,
            zoom: 2,
          },
          {
            id: 'frame',
            type: 'shape',
            label: 'Frame',
            ...frame,
            background: '#eeeeee',
            opacity: 0.5,
            rotation: 45,
            locked: true,
            borderColor: '#222222',
            borderWidth: 1,
            radius: 4,
          },
        ],
      },
    ],
  };
}
function webOnly(): DesignSnapshot {
  const source = connected();
  return { ...source, catalogue: { ...source.catalogue!, outputs: { web: true, pdf: false } }, pages: [] };
}
/** Adds a foreign field to every object; the locale map is left alone, the file check reads its keys as locales. */
function annotate(value: unknown, name = ''): unknown {
  if (Array.isArray(value)) return value.map((item) => annotate(item));
  if (typeof value !== 'object' || value === null) return value;
  const fields = Object.fromEntries(Object.entries(value).map(([field, item]) => [field, annotate(item, field)]));
  return name === 'copyByLocale' ? fields : { ...fields, privateNote: 'keep out' };
}
const record = (snapshot: DesignSnapshot) => ({
  schemaVersion: 1,
  scope,
  token: '44444444-4444-4444-8444-444444444444',
  savedAt: '2026-10-08T00:00:00.000Z',
  title: 'Spring',
  snapshot,
  source: null,
});

describe('catalogue recovery copy', () => {
  it.each([
    ['a connected', connected],
    ['a web-only', webOnly],
  ] as const)('keeps every field of %s catalogue', (_name, design) => {
    expect(validateRecovery(record(design()), scope).snapshot).toEqual(design());
  });

  it('still drops fields the document type does not have, at every depth', () => {
    const imported = annotate(connected()) as DesignSnapshot;
    // A shared binding has no index, so the file check never looks at one.
    Object.assign(imported.pages[0]!.elements[0]!.binding!, { index: { privateNote: 'keep out' } });
    expect(JSON.stringify(imported)).toContain('keep out');
    expect(recoverySnapshot(imported)).toEqual(connected());
    expect(JSON.stringify(recoverySnapshot(imported))).not.toContain('keep out');
  });
});
