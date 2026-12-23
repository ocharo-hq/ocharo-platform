import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import type { SourcingMedia, SupplierSummary } from '@/domain/sourcing/models/Sourcing';

/** One answered page; `total` is the whole list's size, `null` when the answer names none. */
export const pageOf = <T>(items: T[], total: number | null = null) => ResultExtensions.ok({ items, total });

const at = '2026-10-01T00:00:00Z';

/** A supplier as the list shows it. */
export const supplierRow = (index: number): SupplierSummary => ({
  id: `supplier-${index}`,
  key: null,
  name: `Supplier ${index}`,
  stage: 'lead',
  country: null,
  city: null,
  primaryRoute: null,
  routeCount: 0,
  personCount: 0,
  mediaCount: 0,
  coverMediaId: null,
  revision: 1,
  updatedAt: at,
});

/** One stored supplier file. */
export const storedFile = (index: number, over: Partial<SourcingMedia> = {}): SourcingMedia => ({
  id: `media-${index}`,
  supplierId: null,
  sha256: 'a'.repeat(64),
  contentType: 'image/jpeg',
  byteSize: 2048,
  width: 800,
  height: 600,
  hasThumbnail: true,
  capture: 'original',
  originalName: `photo-${index}.jpg`,
  caption: '',
  sourceLabel: null,
  sourceMessageId: null,
  receivedAt: null,
  takenAt: null,
  hasLocation: false,
  revision: 1,
  createdAt: at,
  updatedAt: at,
  ...over,
});
