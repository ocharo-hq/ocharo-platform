import type { CollectionDetail, CollectionDocument } from './CatalogueModels';
import { MergeExtensions } from './MergeExtensions';

/** Represents a collection as its form edits it; a new one has no id and no revision yet. */
export interface CollectionDraft extends Omit<CollectionDocument, 'id'> {
  readonly id: string | null;
  readonly expectedRevision: number | null;
}

/** @internal How each field the form edits reads as a comparable value, in the order the form shows them. */
const Fields = {
  uz: (value: CollectionDraft) => value.names.uz.trim(),
  ru: (value: CollectionDraft) => value.names.ru?.trim() ?? '',
  en: (value: CollectionDraft) => value.names.en?.trim() ?? '',
  description: (value: CollectionDraft) => value.description?.trim() ?? '',
  sortOrder: (value: CollectionDraft) => value.sortOrder,
  isPublished: (value: CollectionDraft) => value.isPublished,
  productIds: (value: CollectionDraft) => value.productIds,
} as const;

/** Defines the fields a collection's form edits. */
export type CollectionField = keyof typeof Fields;

/** Represents one field two versions of a collection disagree on. */
export interface CollectionDifference {
  readonly key: CollectionField;
  readonly mine: string | number | boolean | readonly string[];
  readonly theirs: string | number | boolean | readonly string[];
}

/** Extends the collection models for a form that outlives a change made elsewhere. */
export const CollectionExtensions = {
  /** Builds a new collection's form, placed after `position` others. */
  blank(position: number): CollectionDraft {
    return {
      id: null,
      expectedRevision: null,
      names: { uz: '', ru: null, en: null },
      description: null,
      productIds: [],
      isPublished: false,
      sortOrder: position,
    };
  },

  /** Builds the form of a stored collection. */
  toDraft({ document, revision }: CollectionDetail): CollectionDraft {
    return { ...MergeExtensions.copy(document), expectedRevision: revision };
  },

  /** Compares the fields the form edits; no text and blank text are the same. */
  differences(left: CollectionDraft, right: CollectionDraft): CollectionDifference[] {
    return (Object.keys(Fields) as CollectionField[])
      .map((key) => ({ key, mine: Fields[key](left), theirs: Fields[key](right) }))
      .filter(({ mine, theirs }) => !MergeExtensions.same(mine, theirs));
  },

  /** Applies the fields changed since `base` to the stored collection, ready to save over its revision. */
  merge(base: CollectionDraft, mine: CollectionDraft, theirs: CollectionDraft): CollectionDraft {
    const edited = new Set(CollectionExtensions.differences(base, mine).map((difference) => difference.key));
    const pick = <T>(key: CollectionField, own: T, stored: T) => MergeExtensions.copy(edited.has(key) ? own : stored);
    return {
      ...MergeExtensions.copy(theirs),
      names: {
        uz: pick('uz', mine.names.uz, theirs.names.uz),
        ru: pick('ru', mine.names.ru, theirs.names.ru),
        en: pick('en', mine.names.en, theirs.names.en),
      },
      description: pick('description', mine.description, theirs.description),
      sortOrder: pick('sortOrder', mine.sortOrder, theirs.sortOrder),
      isPublished: pick('isPublished', mine.isPublished, theirs.isPublished),
      productIds: pick('productIds', mine.productIds, theirs.productIds),
    };
  },
} as const;
