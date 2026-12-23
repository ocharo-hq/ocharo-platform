import type { MediaRole } from './CatalogueModels';

/** Defines how a product's images are sorted for a catalogue. */
export const MediaGroup = {
  /** Refers to the garment on its own. */
  Product: 'product',
  /** Refers to the garment on a model. */
  Model: 'model',
  /** Refers to a close-up. */
  Detail: 'detail',
  /** Refers to the fabric. */
  Fabric: 'fabric',
} as const;

export type MediaGroup = (typeof MediaGroup)[keyof typeof MediaGroup];

/** @internal The roles that name a group of their own; every other role shows the product. */
const RoleGroups: Partial<Record<MediaRole, MediaGroup>> = {
  model: MediaGroup.Model,
  detail: MediaGroup.Detail,
  fabric: MediaGroup.Fabric,
};

/** Resolves the group an image belongs to: the one chosen for it, else the one its role implies. */
export function mediaGroupOf({ role, group }: { readonly role: MediaRole; readonly group?: string | null }): string {
  return group ?? RoleGroups[role] ?? MediaGroup.Product;
}
