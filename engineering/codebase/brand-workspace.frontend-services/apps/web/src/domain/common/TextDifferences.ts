import { isSameJson } from './JsonValues';
import type { Collection, CommerceSnapshot, Product } from './models/Commerce';
import type { DraftInput, DraftSummary } from './models/Workspace';

/** A part in which a text and a saved revision differ. */
export interface TextDifference {
  /** A label of the interface, or a product's or collection's own name. */
  readonly name: string;
  readonly isProduct?: boolean;
  readonly isCollection?: boolean;
  /** How many of the part's images only the revision has. */
  readonly images?: number;
  /** Labels of the part's values that only the revision has. */
  readonly lost?: readonly string[];
  /** Where the part is when only one of the two has it; saving the text removes what only the revision has. */
  readonly onlyIn?: 'text' | 'revision';
}

/** @internal The parts of a draft, as its form labels them. */
const DraftParts: Record<keyof DraftInput, string> = {
  brandId: 'Brand',
  language: 'Language',
  title: 'Working title',
  caption: 'Caption',
  destination: 'Intended destination',
  sourceNotes: 'Source notes',
  mediaIds: 'Images',
};
/** @internal What a revision in a status has beside its text; the next revision starts as a plain draft. */
const StatusParts: Partial<Record<DraftSummary['status'], string>> = {
  'in-review': 'Its review request',
  approved: 'Its approval',
};
/** Names what differs between the text of a draft and a saved revision of it. */
export function draftDifferences(
  text: DraftInput,
  revision: DraftInput,
  status: DraftSummary['status'] = 'draft',
): TextDifference[] {
  const differences = (Object.keys(DraftParts) as (keyof DraftInput)[])
    .filter((part) => !isSameJson(text[part], revision[part]))
    .map((part): TextDifference => {
      const name = DraftParts[part];
      const images = part === 'mediaIds' ? revision.mediaIds.filter((id) => !text.mediaIds.includes(id)).length : 0;
      return images ? { name, images, onlyIn: 'revision' } : { name };
    });
  const lost = StatusParts[status];
  // A text the revision holds already is not saved again, so its status stays.
  return differences.length && lost ? [{ name: lost, onlyIn: 'revision' }, ...differences] : differences;
}

/** @internal The parts of a brand's record beside its products; the server alone writes its catalogue editions. */
const CommerceParts: readonly { readonly name: string; readonly members: readonly (keyof CommerceSnapshot)[] }[] = [
  { name: 'Brand identity', members: ['slug', 'identity', 'logos', 'verifiedLinkKeys'] },
  { name: 'Collections', members: ['collections'] },
  { name: 'Image review', members: ['mediaApprovals'] },
];
const productName = ({ document }: Product): string =>
  document.locales.en.name || document.locales.uz.name || document.id;
const collectionName = ({ id, names }: Collection): string => names.en || names.uz || id;
/** @internal How many photos of a product the text would take off it. */
function lostImages(text: Product, revision: Product): number {
  const kept = new Set(text.document.media.map(({ sha256 }) => sha256));
  return revision.document.media.filter(({ sha256 }) => !kept.has(sha256)).length;
}
/** @internal The values of a brand's identity that only the revision has. */
function lostIdentityValues({ identity: text }: CommerceSnapshot, { identity: revision }: CommerceSnapshot): string[] {
  const isLost = (kept: readonly { key: string }[], saved: readonly { key: string }[]) =>
    saved.some(({ key }) => !kept.some((item) => item.key === key));
  return [
    ...(isLost(text.links, revision.links) ? ['links'] : []),
    ...(isLost(text.palette, revision.palette) ? ['colors'] : []),
  ];
}
/** @internal A save keeps the stored translations and image groups of a product that names none. */
const isSameProduct = (text: Product, revision: Product): boolean =>
  isSameJson(text.document, revision.document) &&
  (text.translations == null || isSameJson(text.translations, revision.translations)) &&
  (text.mediaGroups == null || isSameJson(text.mediaGroups, revision.mediaGroups));

/** Names what differs between the text of a brand's record and a saved revision of it. */
export function commerceDifferences(text: CommerceSnapshot, revision: CommerceSnapshot): TextDifference[] {
  const saved = new Map(revision.products.map((product) => [product.document.id, product]));
  const typed = new Set(text.products.map((product) => product.document.id));
  const collected = new Set(text.collections.map(({ id }) => id));
  const lostIdentity = lostIdentityValues(text, revision);
  return [
    ...CommerceParts.filter(({ members }) => members.some((member) => !isSameJson(text[member], revision[member]))).map(
      ({ name }): TextDifference => ({ name }),
    ),
    ...(lostIdentity.length
      ? [{ name: 'Brand identity', lost: lostIdentity, onlyIn: 'revision' } satisfies TextDifference]
      : []),
    ...text.products.flatMap((product): TextDifference[] => {
      const other = saved.get(product.document.id);
      if (!other) return [{ name: productName(product), isProduct: true, onlyIn: 'text' }];
      return isSameProduct(product, other) ? [] : [{ name: productName(product), isProduct: true }];
    }),
    ...revision.products
      .filter((product) => !typed.has(product.document.id))
      .map((product): TextDifference => ({ name: productName(product), isProduct: true, onlyIn: 'revision' })),
    ...revision.collections
      .filter(({ id }) => !collected.has(id))
      .map((item): TextDifference => ({ name: collectionName(item), isCollection: true, onlyIn: 'revision' })),
    ...text.products.flatMap((product): TextDifference[] => {
      const other = saved.get(product.document.id);
      if (!other) return [];
      const images = lostImages(product, other);
      const lost = !product.document.pricing && other.document.pricing ? ['prices'] : [];
      if (!images && !lost.length) return [];
      const values = { ...(images ? { images } : {}), ...(lost.length ? { lost } : {}) };
      return [{ name: productName(product), isProduct: true, ...values, onlyIn: 'revision' }];
    }),
  ];
}
