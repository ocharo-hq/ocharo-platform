/** The keys of the server reads in the query cache, which the session clears. */
export const CatalogueQueryKeys = {
  /** Every Catalogue read. */
  all: ['catalogue'] as const,
  /** The catalogue settings, their revision and the import source, read together. */
  settings: ['catalogue', 'settings'] as const,
  /** What a publish of the products would change now. */
  releaseChanges: ['catalogue', 'releases', 'changes'] as const,
  /** The published brand kit, read from the Brand API root `apiUrl`. */
  brandKit: (apiUrl: string | null) => ['catalogue', 'brand-kit', apiUrl] as const,
} as const;
