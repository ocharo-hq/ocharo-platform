import type { LocaleCode, ProductCopyRow, ProductDetail, ProductLocale } from './CatalogueModels';
import { locales } from './CatalogueRules';
import { MergeExtensions } from './MergeExtensions';

/** @internal The authored texts of one language; a change to any of them ends its approval. */
const WordingFields = ['name', 'fabric', 'decoration', 'description'] as const;

/** @internal Everything the grid edits in one language. */
const CopyFields = [...WordingFields, 'status'] as const;

/** One language field two versions of a copy row disagree on. */
export interface CopyDifference {
  readonly key: string;
  readonly locale: LocaleCode;
  readonly field: (typeof CopyFields)[number];
  readonly mine: string | null;
  readonly theirs: string | null;
}

/** @internal Whether two versions of a language carry the same texts, outer blanks aside. */
function sameWording(left: ProductLocale, right: ProductLocale): boolean {
  return WordingFields.every((field) => (left[field] ?? '').trim() === (right[field] ?? '').trim());
}

/** Applies the edits made to one language; an approval never moves onto wording nobody approved. */
export function mergeLocale(base: ProductLocale, mine: ProductLocale, theirs: ProductLocale): ProductLocale {
  const merged = MergeExtensions.copy(theirs);
  for (const field of WordingFields) merged[field] = MergeExtensions.pick(base[field], mine[field], theirs[field]);
  const status = MergeExtensions.pick(base.status, mine.status, theirs.status);
  const approved = [mine, theirs].some((side) => side.status === 'approved' && sameWording(side, merged));
  merged.status = status === 'approved' && !approved ? 'draft' : status;
  return merged;
}

/** Extends `ProductCopyRow` for the copy grid's saves. */
export const CopyRowExtensions = {
  /** Serializes what the grid edits. */
  snapshot(row: ProductCopyRow): string {
    return JSON.stringify(locales.map((code) => CopyFields.map((field) => row.locales[code][field])));
  },

  /** Builds the grid row of a single product read, which carries no preview of its own. */
  fromDetail(detail: ProductDetail, previewUrl: string | null): ProductCopyRow {
    const { id, garmentType, status } = detail.document;
    return { id, garmentType, status, revision: detail.revision, previewUrl, locales: detail.document.locales };
  },

  /** Applies the edits made since `base` to the stored row, language by language. */
  merge(base: ProductCopyRow, mine: ProductCopyRow, theirs: ProductCopyRow): ProductCopyRow {
    const merged = MergeExtensions.copy(theirs);
    for (const code of locales)
      merged.locales[code] = mergeLocale(base.locales[code], mine.locales[code], theirs.locales[code]);
    return merged;
  },

  /** The fields two versions disagree on, language by language. */
  differences(left: ProductCopyRow, right: ProductCopyRow): CopyDifference[] {
    return locales.flatMap((code) =>
      CopyFields.filter((field) => (left.locales[code][field] ?? '') !== (right.locales[code][field] ?? '')).map(
        (field) => ({
          key: `${code}.${field}`,
          locale: code,
          field,
          mine: left.locales[code][field],
          theirs: right.locales[code][field],
        }),
      ),
    );
  },

  /** Whether saving `row` sends the approved translation in `code` back to draft. */
  losesApproval(base: ProductCopyRow, row: ProductCopyRow, code: LocaleCode): boolean {
    return base.locales[code].status === 'approved' && !sameWording(base.locales[code], row.locales[code]);
  },
} as const;
