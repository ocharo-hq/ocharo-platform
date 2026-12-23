import { CatalogueLimits } from './CatalogueLimits';
import type {
  LocaleCode,
  MediaRole,
  ProductDocument,
  ProductInput,
  ProductLocale,
  ProductStatus,
} from './CatalogueModels';
import { ProductNameExtensions } from './ProductNameExtensions';

/** Maps each product status to its name. */
export const statusLabels: Record<ProductStatus, string> = {
  draft: 'Draft',
  active: 'In catalogue',
  archived: 'Archived',
};

/** Maps each image role to its name. */
export const roleLabels: Record<MediaRole, string> = {
  cutout: 'Cutout',
  model: 'On model',
  reference: 'Reference',
  photo: 'Photo',
  detail: 'Detail',
  fabric: 'Fabric',
};

/** The core content languages, each part of every product. */
export const locales: LocaleCode[] = ['uz', 'ru', 'en'];

/** Formats an UZS amount with thin grouping: 130 000 UZS. */
export function formatUzs(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `${new Intl.NumberFormat('ru-RU').format(value).replace(/[\u00a0\u202f]/g, ' ')} UZS`;
}

/** Why a product cannot be activated yet, or null. Mirrors the API rule. */
export function activationProblem(document: Pick<ProductDocument, 'locales' | 'media'>): string | null {
  if (!ProductNameExtensions.resolve(document.locales)) return 'An active product needs a name.';
  if (!document.media.some((media) => media.isActive !== false))
    return 'An active product needs at least one active image.';
  return null;
}

/** An empty draft locale. */
export function emptyLocale(): ProductLocale {
  return { status: 'draft', name: null, fabric: null, decoration: null, description: null };
}

/** Converts a stored document to the editable payload. */
export function toInput(document: ProductDocument, expectedRevision?: number): ProductInput {
  return {
    expectedRevision,
    id: document.id,
    garmentType: document.garmentType,
    variantCode: document.variantCode,
    designId: document.designId,
    status: document.status,
    sortOrder: document.sortOrder,
    sizes: [...document.sizes],
    fabricCodes: [...document.fabricCodes],
    decorationCodes: [...document.decorationCodes],
    tags: [...document.tags],
    locales: structuredClone(document.locales),
    pricing: document.pricing ? structuredClone(document.pricing) : null,
    media: document.media.map((m) => ({
      id: m.id,
      role: m.role,
      alt: m.alt,
      ...(m.isActive !== undefined ? { isActive: m.isActive } : {}),
      ...(m.group !== undefined ? { group: m.group } : {}),
    })),
    issues: structuredClone(document.issues),
    notes: document.notes,
    stock: document.stock ? { ...document.stock } : null,
    madeToOrder: document.madeToOrder ?? false,
  };
}

/** Why the API would refuse a unit price, or null: it takes whole UZS up to its limit. */
export function priceProblem(value: number): string | null {
  const isPrice = Number.isInteger(value) && value >= 0 && value <= CatalogueLimits.UnitPrice;
  return isPrice ? null : `Enter a whole price from 0 to ${formatUzs(CatalogueLimits.UnitPrice)}.`;
}

/** Validates price tiers the same way the API does; returns a message or null. */
export function tierProblem(
  tiers: { minimumQuantity: number; maximumQuantity: number | null; unitPrice: number }[],
): string | null {
  const sorted = [...tiers].sort((a, b) => a.minimumQuantity - b.minimumQuantity);
  for (let i = 0; i < sorted.length; i++) {
    const tier = sorted[i]!;
    if (!Number.isInteger(tier.minimumQuantity) || tier.minimumQuantity < 1)
      return 'Minimum quantity must be a whole number of at least 1.';
    if (tier.maximumQuantity !== null && tier.maximumQuantity < tier.minimumQuantity)
      return 'Maximum quantity cannot be less than minimum quantity.';
    const problem = priceProblem(tier.unitPrice);
    if (problem) return problem;
    const next = sorted[i + 1];
    if (next && (tier.maximumQuantity === null || tier.maximumQuantity >= next.minimumQuantity))
      return 'Price ranges overlap; only the last range can be open-ended.';
  }
  return null;
}
