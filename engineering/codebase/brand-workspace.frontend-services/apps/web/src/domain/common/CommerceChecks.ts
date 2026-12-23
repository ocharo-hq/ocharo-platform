import type { CommerceSnapshot, Product } from './models/Commerce';

/** The sections a brand's commerce record is edited in. */
export type CommerceSection = 'products' | 'identity' | 'collections' | 'images' | 'releases';

/** One value the API would refuse, and where the operator corrects it. */
export interface CommerceProblem {
  /** The field it belongs to, as `commerceField` names it. */
  readonly field: string;
  readonly section: CommerceSection;
  /** What holds the field, for a list read outside its section. */
  readonly subject: string;
  readonly productId?: string;
  readonly message: string;
}

/** Names the fields a problem can belong to. */
export const commerceField = {
  slug: 'slug',
  name: 'name',
  linkUrl: (key: string) => `link:${key}`,
  garmentType: (productId: string) => `garment:${productId}`,
  variantCode: (productId: string) => `variant:${productId}`,
  sizes: (productId: string) => `sizes:${productId}`,
  groupLabel: (productId: string, groupId: string) => `group:${productId}:${groupId}`,
  sourceUrl: (hash: string) => `source:${hash}`,
} as const;

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const slugRule = 'Use lowercase letters, digits and single hyphens, for example nimcha-08.';

/** Says why the API would refuse a public slug; `null` when it is accepted. */
export const slugProblem = (slug: string): string | null =>
  slug.length <= 100 && slugPattern.test(slug) ? null : slugRule;

/** Says why a new product cannot take this ID; `null` when it can. */
export function productIdProblem(id: string, products: readonly Product[]): string | null {
  if (id.length > 120 || !slugPattern.test(id)) return slugRule;
  return products.some((product) => product.document.id === id) ? 'This product ID is already used.' : null;
}

/** Tells whether the API accepts an address: absolute HTTPS, without credentials. */
export function isHttpsAddress(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

const isLabel = (value: string, maximum: number) => value.trim().length > 0 && value.length <= maximum;

/** Lists what the API would refuse in one product. */
function productProblems({ document, mediaGroups }: Product): CommerceProblem[] {
  const at = { section: 'products', subject: document.id, productId: document.id } as const;
  const problems: CommerceProblem[] = [];
  if (!isLabel(document.garmentType, 100))
    problems.push({ ...at, field: commerceField.garmentType(document.id), message: 'Enter a category.' });
  if (!isLabel(document.variantCode, 100))
    problems.push({ ...at, field: commerceField.variantCode(document.id), message: 'Enter a variant code.' });
  if (document.sizes.length > 100 || document.sizes.some((size) => !isLabel(size, 40)))
    problems.push({
      ...at,
      field: commerceField.sizes(document.id),
      message: 'Use up to 100 sizes of up to 40 characters each.',
    });
  for (const group of mediaGroups ?? [])
    if (!isLabel(group.label, 120))
      problems.push({
        ...at,
        field: commerceField.groupLabel(document.id, group.id),
        message: 'Name this image group.',
      });
  return problems;
}

/** Lists what the API would refuse in a brand's record, in the order the sections show it. */
export function commerceProblems(snapshot: CommerceSnapshot): CommerceProblem[] {
  const problems = snapshot.products.flatMap(productProblems);
  const identity = { section: 'identity', subject: 'Brand identity' } as const;
  if (!isLabel(snapshot.identity.name, 120))
    problems.push({ ...identity, field: commerceField.name, message: 'Enter a brand name.' });
  const slug = slugProblem(snapshot.slug);
  if (slug) problems.push({ ...identity, field: commerceField.slug, message: slug });
  for (const link of snapshot.identity.links)
    if (!isHttpsAddress(link.url))
      problems.push({
        section: 'identity',
        subject: link.label || 'Official destinations',
        field: commerceField.linkUrl(link.key),
        message: 'Enter a full https:// address, or remove this destination.',
      });
  for (const [hash, approval] of Object.entries(snapshot.mediaApprovals))
    if (approval.sourceUrl !== null && !isHttpsAddress(approval.sourceUrl))
      problems.push({
        section: 'images',
        subject: `SHA-256 ${hash.slice(0, 12)}`,
        field: commerceField.sourceUrl(hash),
        message: 'Enter a full https:// address, or leave the source empty.',
      });
  return problems;
}
