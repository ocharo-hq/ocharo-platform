/** Holds the most characters, items and UZS a settings, collection or product carries; the API refuses more. */
export const CatalogueLimits = {
  BrandNameLength: 80,
  SizeLength: 12,
  /** Fabric codes, decoration codes and tags. */
  CodeLength: 40,
  /** The entries of one list of sizes, codes or tags. */
  Codes: 20,
  ContactLineLength: 200,
  ContactLines: 8,
  GarmentTypes: 50,
  GarmentKeyLength: 40,
  DesignFamilyLength: 64,
  VariantCodeLength: 16,
  /** A product's, a collection's or a garment type's name in one language. */
  NameLength: 120,
  /** A fabric or decoration text, and a price note. */
  TextLength: 600,
  /** A description or an internal note. */
  DescriptionLength: 4000,
  AltLength: 300,
  QuestionLength: 2000,
  CollectionProducts: 1000,
  /** The quantity ranges of one price. */
  PriceTiers: 100,
  /** A unit price, in UZS. */
  UnitPrice: 1_000_000_000,
  /** The images of one product. */
  Images: 100,
  /** The questions of one product. */
  Questions: 100,
  /** The pieces of one size in stock. */
  StockPerSize: 100_000,
} as const;

/** Holds the range a product's or a collection's place in its list stays in. */
export const SortOrderBounds = { min: -100_000, max: 100_000 } as const;

/** Brings a typed place into its range, as a whole number; an emptied field is place 0. */
export function toSortOrder(value: number | null): number {
  return Math.min(SortOrderBounds.max, Math.max(SortOrderBounds.min, Math.trunc(value ?? 0)));
}
