import type { ProductInput, ProductLocale } from '../../domain/catalogue/CatalogueModels';
import { catalogueLanguages, productLocale } from '../../domain/catalogue/CatalogueLanguages';
import { emptyLocale, roleLabels } from '../../domain/catalogue/CatalogueRules';
import { mergeLocale } from '../../domain/catalogue/CopyRowExtensions';
import { MergeExtensions } from '../../domain/catalogue/MergeExtensions';
import {
  ChangeSide,
  PartExtensions,
  type PartRules,
  type Parts,
  type Versions,
} from '../../domain/catalogue/PartExtensions';
import { StockRowExtensions, type StockFacts } from '../../domain/catalogue/StockRowExtensions';

/** Represents something that holds one value in the edits and another in the saved product. */
export interface ProductDifference {
  readonly key: string;
  /** The field's message key. */
  readonly label: string;
  /** What of the field differs: a language, an image, a question or a size; absent for the whole field. */
  readonly part?: string;
  readonly side: ChangeSide;
}

/** Defines one compared field and how the edits both sides made to it are joined. */
interface ProductField {
  readonly key: string;
  readonly label: string;
  readonly part?: string;
  readonly read: (input: ProductInput) => unknown;
  readonly write: (target: ProductInput, source: ProductInput) => void;
  /** Joins what both sides changed into a product that already took the saved values; mine is taken when omitted. */
  readonly join?: (target: ProductInput, versions: Versions<ProductInput>) => void;
  /** Lists what of a field both sides changed differs; the whole field when omitted. */
  readonly parts?: (versions: Versions<ProductInput>) => ProductDifference[];
}

type ProductList = 'sizes' | 'tags' | 'fabricCodes' | 'decorationCodes' | 'media' | 'issues';

/** The longest an image's text or a question is quoted in a list of differences. @internal */
const QuoteLength = 60;

const quote = (text: string) => (text.length > QuoteLength ? `${text.slice(0, QuoteLength).trimEnd()}…` : text);

function map<T, R>({ base, mine, theirs }: Versions<T>, read: (version: T) => R): Versions<R> {
  return { base: read(base), mine: read(mine), theirs: read(theirs) };
}

function whole(key: keyof ProductInput, label: string): ProductField {
  return {
    key,
    label,
    read: (input) => input[key],
    write(target, source) {
      const value = source[key];
      Object.assign(target, { [key]: value === undefined ? value : MergeExtensions.copy(value) });
    },
  };
}

/** Builds a list whose entries are joined one by one; `name` calls an entry by its place in the edits, if any. */
function list(
  key: ProductList,
  label: string,
  split: (input: ProductInput) => Parts,
  name: (entry: unknown, place: number) => string,
  rules?: PartRules,
): ProductField {
  const field = whole(key, label);
  return {
    ...field,
    read: (input) => [...split(input).values()],
    join(target, versions) {
      const parts = PartExtensions.merge(map(versions, split), rules);
      Object.assign(target, { [key]: MergeExtensions.copy([...parts.values()]) });
    },
    parts(versions) {
      const { base, mine, theirs } = map(versions, split);
      const places = [...mine.keys()];
      const differences = PartExtensions.differences({ base, mine, theirs }, rules).map((difference) => ({
        key: `${key}.${difference.key}.${difference.side}`,
        label,
        part: name(
          [mine, theirs, base].find((parts) => parts.has(difference.key))?.get(difference.key),
          places.indexOf(difference.key),
        ),
        side: difference.side,
      }));
      // The first image is the one a catalogue leads with, so its order is a fact of its own.
      const moves = key === 'media' ? PartExtensions.moves({ base, mine, theirs }) : [];
      return [...moves.map((side) => ({ key: `${key}.order.${side}`, label, part: 'Order', side })), ...differences];
    },
  };
}

const texts = (key: 'sizes' | 'tags' | 'fabricCodes' | 'decorationCodes', label: string) =>
  list(
    key,
    label,
    (input) => new Map(input[key].map((entry) => [entry, entry])),
    (entry) => String(entry),
  );

type Image = NonNullable<ProductInput['media']>[number];
type Question = ProductInput['issues'][number];

/** The stock of the sizes a product offers; no size it dropped counts. @internal */
function stockFacts({ sizes, stock, madeToOrder }: ProductInput): StockFacts {
  const offered = stock && Object.fromEntries(sizes.flatMap((size) => (size in stock ? [[size, stock[size]!]] : [])));
  return { sizes, stock: offered ?? null, madeToOrder: madeToOrder ?? false };
}

const stockField: ProductField = {
  ...whole('stock', 'Stock'),
  read: (input) => stockFacts(input).stock,
  join(target, versions) {
    const { base, mine, theirs } = map(versions, stockFacts);
    target.stock = StockRowExtensions.merge(base, mine, { ...theirs, sizes: target.sizes }).stock;
  },
  parts(versions) {
    const { base, mine, theirs } = map(versions, (input) => stockFacts(input).stock);
    // One side stopped or started counting while the other changed a quantity: that is one fact, not one per size.
    if (!mine || !theirs) return [{ key: 'stock', label: 'Stock', side: ChangeSide.Both }];
    const parts = map({ base, mine, theirs }, (stock): Parts => new Map(Object.entries(stock ?? {})));
    return PartExtensions.differences(parts, { isBound: true }).map(({ key, side }) => ({
      key: `stock.${key}`,
      label: 'Stock',
      part: key,
      side,
    }));
  },
};

/** The texts of a language as the panel names them. @internal */
const CopyLabels: Readonly<Record<keyof ProductLocale, string>> = {
  name: 'Name',
  fabric: 'Fabric',
  decoration: 'Decoration',
  description: 'Description',
  status: 'Status',
};

function writeCopy(target: ProductInput, code: string, copy: ProductLocale): void {
  if (code === 'uz' || code === 'ru' || code === 'en') target.locales[code] = copy;
  else (target.locales.additional ??= {})[code] = copy;
}

function copyField(code: string, language: string): ProductField {
  const read = (input: ProductInput) => productLocale(input.locales, code) ?? emptyLocale();
  return {
    key: `locales.${code}`,
    label: 'Product text',
    part: language,
    read,
    write: (target, source) => writeCopy(target, code, MergeExtensions.copy(read(source))),
    join(target, versions) {
      const { base, mine, theirs } = map(versions, read);
      writeCopy(target, code, mergeLocale(base, mine, theirs));
    },
    parts: (versions) =>
      PartExtensions.differences(map(versions, (input) => new Map(Object.entries(read(input))))).map(
        ({ key, side }) => ({
          key: `locales.${code}.${key}`,
          label: 'Product text',
          part: `${language} · ${CopyLabels[key as keyof ProductLocale]}`,
          side,
        }),
      ),
  };
}

/** @internal The compared fields in the order the panel lists them; sizes come before the stock that needs them. */
const ComparedFields: readonly ProductField[] = [
  whole('garmentType', 'Garment type'),
  whole('status', 'Status'),
  whole('sortOrder', 'Display order'),
  whole('designId', 'Design family'),
  texts('sizes', 'Sizes'),
  texts('tags', 'Tags'),
  texts('fabricCodes', 'Fabric codes'),
  texts('decorationCodes', 'Decoration codes'),
  whole('notes', 'Internal note (not printed)'),
  whole('pricing', 'Price'),
  list(
    'media',
    'Images',
    // An image the server has not marked is active.
    ({ media = [] }) => new Map(media.map((image) => [image.id, { ...image, isActive: image.isActive ?? true }])),
    (entry, place) => {
      const { alt, role } = entry as Image;
      return `${place < 0 ? '' : `${place + 1}. `}${quote(alt?.trim() || roleLabels[role])}`;
    },
    { isBound: true, isJoined: true },
  ),
  list(
    'issues',
    'Unresolved product facts',
    // A question gets its id when it is saved.
    ({ issues }) => new Map(issues.map((issue, index) => [issue.id || `new-${index}`, issue])),
    (entry) => quote((entry as Question).question),
  ),
  stockField,
  { ...whole('madeToOrder', 'Made to order'), read: (input) => input.madeToOrder ?? false },
];

function fields(inputs: readonly ProductInput[]): ProductField[] {
  const written = catalogueLanguages.filter(({ code }) => inputs.some((input) => productLocale(input.locales, code)));
  return [...ComparedFields, ...written.map(({ code, label }) => copyField(code, label))];
}

/** Extends `ProductInput` for a save that met another: `base` is what both sides started from. */
export const ProductInputExtensions = {
  /** Lists what the edits and the saved product disagree on, part by part where both changed a field. */
  differences(base: ProductInput, mine: ProductInput, theirs: ProductInput): ProductDifference[] {
    const versions = { base, mine, theirs };
    return fields([base, mine, theirs]).flatMap(({ key, label, part, read, parts }) => {
      const [side] = PartExtensions.sides(map(versions, read));
      if (!side) return [];
      return side === ChangeSide.Both && parts ? parts(versions) : [{ key, label, part, side }];
    });
  },
  /** Moves the edits onto the saved product: only something both sides changed is replaced by mine. */
  rebase(base: ProductInput, mine: ProductInput, theirs: ProductInput): ProductInput {
    const versions = { base, mine, theirs };
    const next = MergeExtensions.copy(theirs);
    for (const { read, write, join } of fields([base, mine, theirs])) {
      const [side] = PartExtensions.sides(map(versions, read));
      if (side === ChangeSide.Both && join) join(next, versions);
      else if (side === ChangeSide.Mine || side === ChangeSide.Both) write(next, mine);
    }
    return next;
  },
  /** Leaves out the stock of sizes the product no longer offers, which the API refuses. */
  withOfferedStock(input: ProductInput): ProductInput {
    return input.stock ? { ...input, stock: stockFacts(input).stock } : input;
  },
} as const;
