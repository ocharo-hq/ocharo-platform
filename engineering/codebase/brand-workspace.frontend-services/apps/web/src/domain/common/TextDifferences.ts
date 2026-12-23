import { isSameJson } from './JsonValues';
import type { CommerceSnapshot, Product } from './models/Commerce';
import type { DraftInput } from './models/Workspace';

/** A part in which a text and a saved revision differ. */
export interface TextDifference {
  /** A label of the interface, or a product's own name. */
  readonly name: string;
  readonly isProduct?: boolean;
  /** Where the part is when only one of the two has it. */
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
/** Names what differs between the text of a draft and a saved revision of it. */
export const draftDifferences = (text: DraftInput, revision: DraftInput): TextDifference[] =>
  (Object.keys(DraftParts) as (keyof DraftInput)[])
    .filter((part) => !isSameJson(text[part], revision[part]))
    .map((part) => ({ name: DraftParts[part] }));

/** @internal The parts of a brand's record beside its products; the server alone writes its catalogue editions. */
const CommerceParts: readonly { readonly name: string; readonly members: readonly (keyof CommerceSnapshot)[] }[] = [
  { name: 'Brand identity', members: ['slug', 'identity', 'logos', 'verifiedLinkKeys'] },
  { name: 'Collections', members: ['collections'] },
  { name: 'Image review', members: ['mediaApprovals'] },
];
const productName = ({ document }: Product): string =>
  document.locales.en.name || document.locales.uz.name || document.id;
/** @internal A save keeps the stored translations and image groups of a product that names none. */
const isSameProduct = (text: Product, revision: Product): boolean =>
  isSameJson(text.document, revision.document) &&
  (text.translations == null || isSameJson(text.translations, revision.translations)) &&
  (text.mediaGroups == null || isSameJson(text.mediaGroups, revision.mediaGroups));

/** Names what differs between the text of a brand's record and a saved revision of it. */
export function commerceDifferences(text: CommerceSnapshot, revision: CommerceSnapshot): TextDifference[] {
  const saved = new Map(revision.products.map((product) => [product.document.id, product]));
  const typed = new Set(text.products.map((product) => product.document.id));
  return [
    ...CommerceParts.filter(({ members }) => members.some((member) => !isSameJson(text[member], revision[member]))).map(
      ({ name }): TextDifference => ({ name }),
    ),
    ...text.products.flatMap((product): TextDifference[] => {
      const other = saved.get(product.document.id);
      if (!other) return [{ name: productName(product), isProduct: true, onlyIn: 'text' }];
      return isSameProduct(product, other) ? [] : [{ name: productName(product), isProduct: true }];
    }),
    ...revision.products
      .filter((product) => !typed.has(product.document.id))
      .map((product): TextDifference => ({ name: productName(product), isProduct: true, onlyIn: 'revision' })),
  ];
}
