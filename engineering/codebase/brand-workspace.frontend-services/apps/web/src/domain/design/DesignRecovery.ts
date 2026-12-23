import { catalogueLocales, type CatalogueLocale } from '../common/models/Commerce';
import {
  cloneSnapshot,
  validateSnapshot,
  type CatalogueCopy,
  type DesignKind,
  type DesignSnapshot,
} from '../common/models/EditorModels';

export interface DesignRecoveryScope {
  userId: string;
  organizationId: string;
  kind: DesignKind;
}
export interface DesignRecoverySource {
  documentId: string;
  revision: number;
}
export interface DesignRecoveryInput {
  title: string;
  snapshot: DesignSnapshot;
  source: DesignRecoverySource | null;
}
export interface DesignRecoveryRecord extends DesignRecoveryInput {
  schemaVersion: 1;
  scope: DesignRecoveryScope;
  token: string;
  savedAt: string;
}
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
export function isRecoveryScope(scope: DesignRecoveryScope): boolean {
  return (
    uuid.test(scope.userId) && uuid.test(scope.organizationId) && ['catalogue', 'business-card'].includes(scope.kind)
  );
}
type Fields<T> = T extends unknown ? keyof T : never;
type Field<T, K> = T extends unknown ? (K extends keyof T ? T[K] : never) : never;
/** Names every field of a type, so a field added to the document fails the type check until it is listed. */
type Kept<T> = [NonNullable<T>] extends [string | number | boolean]
  ? true
  : NonNullable<T> extends readonly (infer Item)[]
    ? Kept<Item>
    : { readonly [K in Fields<NonNullable<T>>]-?: Kept<Field<NonNullable<T>, K>> };
type Shape = true | { readonly [field: string]: Shape };

const CopyShape: Kept<CatalogueCopy> = {
  collection: true,
  coverNote: true,
  header: true,
  footer: true,
  sizes: true,
  pieces: true,
  priceOnRequest: true,
  prices: true,
  materials: true,
  decoration: true,
};
const DocumentShape: Kept<DesignSnapshot> = {
  schemaVersion: true,
  kind: true,
  templateId: true,
  locale: true,
  catalogueSettings: {
    copyByLocale: Object.fromEntries(catalogueLocales.map((locale) => [locale.code, CopyShape])) as Record<
      CatalogueLocale,
      typeof CopyShape
    >,
    mediaGroup: true,
    brandId: true,
    sourceRevision: true,
    priceDisplay: { show: true, showCurrency: true, showQuantity: true, showRetail: true, showWholesale: true },
  },
  catalogue: {
    slug: true,
    description: true,
    isActive: true,
    outputs: { web: true, pdf: true },
    web: { theme: true, pages: { id: true, title: true, layout: true, isActive: true, productIds: true } },
  },
  pages: {
    isActive: true,
    id: true,
    title: true,
    width: true,
    height: true,
    background: true,
    productIds: true,
    catalogueSource: {
      brandId: true,
      revision: true,
      productRevision: true,
      productId: true,
      layout: true,
      currency: true,
      imageHashes: true,
      mediaGroup: true,
    },
    elements: {
      id: true,
      binding: { kind: true, field: true, index: true, productId: true },
      direction: true,
      type: true,
      label: true,
      x: true,
      y: true,
      width: true,
      height: true,
      text: true,
      src: true,
      color: true,
      background: true,
      fontFamily: true,
      fontSize: true,
      fontWeight: true,
      align: true,
      letterSpacing: true,
      lineHeight: true,
      fit: true,
      cropX: true,
      cropY: true,
      zoom: true,
      opacity: true,
      rotation: true,
      locked: true,
      productId: true,
      groupId: true,
      tier: true,
      priceLabel: true,
      borderColor: true,
      borderWidth: true,
      radius: true,
      role: true,
    },
  },
};
/** @internal Copies the listed fields; an object found where a plain value belongs is left out. */
function keep(value: unknown, shape: Shape): unknown {
  if (typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value)) return value.map((item) => keep(item, shape));
  if (shape === true) return undefined;
  return Object.fromEntries(
    Object.entries(value).flatMap(([field, item]) =>
      Object.hasOwn(shape, field) ? [[field, keep(item, shape[field]!)]] : [],
    ),
  );
}
/** Keep only the design schema: imported extension fields must not become local private state. */
export function recoverySnapshot(value: unknown): DesignSnapshot {
  return cloneSnapshot(keep(validateSnapshot(value), DocumentShape) as DesignSnapshot);
}
export function validateRecovery(value: unknown, scope: DesignRecoveryScope): DesignRecoveryRecord {
  const input = value as DesignRecoveryRecord;
  if (
    !input ||
    input.schemaVersion !== 1 ||
    !isRecoveryScope(scope) ||
    input.scope?.userId !== scope.userId ||
    input.scope.organizationId !== scope.organizationId ||
    input.scope.kind !== scope.kind ||
    typeof input.token !== 'string' ||
    !uuid.test(input.token) ||
    typeof input.savedAt !== 'string' ||
    input.savedAt.length > 40 ||
    !Number.isFinite(Date.parse(input.savedAt)) ||
    typeof input.title !== 'string' ||
    input.title.length > 160 ||
    /[\u0000-\u001f\u007f]/.test(input.title) ||
    (input.source !== null &&
      (!input.source ||
        !uuid.test(input.source.documentId) ||
        !Number.isSafeInteger(input.source.revision) ||
        input.source.revision < 1))
  )
    throw new Error('This local recovery record is invalid. Discard it or keep working from a saved design.');
  const snapshot = recoverySnapshot(input.snapshot);
  if (snapshot.kind !== scope.kind) throw new Error('This recovery belongs in another design editor.');
  const result: DesignRecoveryRecord = {
    schemaVersion: 1,
    scope: { ...scope },
    token: input.token,
    savedAt: input.savedAt,
    title: input.title,
    snapshot,
    source: input.source ? { documentId: input.source.documentId, revision: input.source.revision } : null,
  };
  if (new TextEncoder().encode(JSON.stringify(result)).length > 1_048_576)
    throw new Error('This design exceeds the local recovery limit. Download its editable file to keep a backup.');
  return result;
}
/** Whether a value is a recovery of this scope. */
export function isRecovery(value: unknown, scope: DesignRecoveryScope): value is DesignRecoveryRecord {
  try {
    return validateRecovery(value, scope) !== null;
  } catch {
    return false;
  }
}
