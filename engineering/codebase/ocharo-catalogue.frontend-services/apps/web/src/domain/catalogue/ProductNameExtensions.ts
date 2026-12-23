import type { LocaleCode, ProductLocale, ProductLocales, ProductSummary } from './CatalogueModels';

/** Defines the names a product list carries for one product. */
type ListedNames = Pick<ProductSummary, 'nameUz' | 'nameRu' | 'nameEn'>;

/** Extends the names a product carries in its content languages, any of which may be the only one. */
export const ProductNameExtensions = {
  /** Resolves the name in `code`, else in the first content language that has one; null when none has. */
  resolve({ uz, ru, en, additional }: ProductLocales, code = 'uz'): string | null {
    const copies: Record<string, ProductLocale | undefined> = { uz, ru, en, ...additional };
    const names = [copies[code], ...Object.values(copies)].map((copy) => copy?.name?.trim());
    return names.find(Boolean) ?? null;
  },

  /** Resolves a listed product's name in `code`, else in the first language the list names it in. */
  resolveListed({ nameUz, nameRu, nameEn }: ListedNames, code: LocaleCode = 'uz'): string | null {
    const names = { uz: nameUz, ru: nameRu, en: nameEn };
    return [names[code], nameUz, nameRu, nameEn].map((name) => name?.trim()).find(Boolean) ?? null;
  },
} as const;
