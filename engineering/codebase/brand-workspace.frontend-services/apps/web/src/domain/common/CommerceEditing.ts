import {
  emptyCopy,
  words,
  type Collection,
  type CommerceSnapshot,
  type Product,
  type Provenance,
} from './models/Commerce';

/** An empty draft product under its stable ID. */
export const newProduct = (id: string, sortOrder: number): Product => ({
  revision: 1,
  sourceRevision: null,
  document: {
    id,
    garmentType: 'garment',
    variantCode: id,
    status: 'draft',
    sortOrder,
    sizes: [],
    fabricCodes: [],
    decorationCodes: [],
    tags: [],
    locales: { uz: emptyCopy(), ru: emptyCopy(), en: emptyCopy() },
    pricing: null,
    media: [],
    issues: [],
    notes: null,
    stock: null,
    madeToOrder: false,
  },
});

/** An unnamed collection, outside the next release until it is included. */
export const newCollection = (sortOrder: number): Collection => ({
  id: `collection-${crypto.randomUUID().slice(0, 8)}`,
  names: words(),
  description: null,
  productIds: [],
  isPublished: false,
  sortOrder,
});

/** The provenance of an image nobody has reviewed. */
export const unreviewedProvenance = (): Provenance => ({
  kind: 'unknown',
  approvedForPublication: false,
  sourceUrl: null,
  credit: null,
  rights: null,
});

/** Names the catalogue editions that show a product; the API refuses a record whose edition lost one. */
export function editionsShowing(snapshot: CommerceSnapshot, productId: string): string[] {
  return (snapshot.catalogueEditions ?? [])
    .filter(
      (edition) =>
        [...edition.pages, ...(edition.web?.pages ?? [])].some((page) => page.productIds.includes(productId)) ||
        Object.hasOwn(edition.web?.productMedia ?? {}, productId),
    )
    .map((edition) => `${edition.title} (${edition.locale})`);
}

/** Removes a product, from every collection too. */
export function removeProduct(snapshot: CommerceSnapshot, productId: string): void {
  snapshot.products = snapshot.products.filter((product) => product.document.id !== productId);
  for (const collection of snapshot.collections)
    collection.productIds = collection.productIds.filter((id) => id !== productId);
}

/** Removes an official destination with its verification. */
export function removeLink(snapshot: CommerceSnapshot, key: string): void {
  snapshot.identity.links = snapshot.identity.links.filter((link) => link.key !== key);
  setLinkVerified(snapshot, key, false);
}

/** Records or withdraws the verification of an official destination. */
export function setLinkVerified(snapshot: CommerceSnapshot, key: string, verified: boolean): void {
  snapshot.verifiedLinkKeys = snapshot.verifiedLinkKeys.filter((item) => item !== key);
  if (verified) snapshot.verifiedLinkKeys.push(key);
}

/** Sets what an image is; an image of unknown kind cannot stay approved. */
export function setProvenanceKind(provenance: Provenance, kind: Provenance['kind']): void {
  provenance.kind = kind;
  if (kind === 'unknown') provenance.approvedForPublication = false;
}
