import { catalogueLanguages } from './CatalogueLanguages';
import type { ListedNames, ProductLocale, ProductLocales } from './CatalogueModels';

/** Extends the names a product carries in its content languages, any of which may be the only one. */
export const ProductNameExtensions = {
  /** Lists the names of a product's copy, by language, as the API's lists carry them. */
  listed({ uz, ru, en, additional }: ProductLocales): ListedNames {
    const copies: Record<string, ProductLocale | undefined> = { uz, ru, en, ...additional };
    return Object.fromEntries(
      Object.entries(copies).flatMap(([code, copy]) => {
        const name = copy?.name?.trim();
        return name ? [[code, name]] : [];
      }),
    );
  },

  /** Resolves the name in `code`, else in the first content language that has one; null when none has. */
  resolve(locales: ProductLocales, code = 'uz'): string | null {
    return ProductNameExtensions.resolveListed({ names: ProductNameExtensions.listed(locales) }, code);
  },

  /** Resolves a listed item's name in `code`, else in the first content language the list names it in. */
  resolveListed({ names }: { readonly names: ListedNames }, code = 'uz'): string | null {
    const order = [code, ...catalogueLanguages.map((language) => language.code), ...Object.keys(names)];
    return order.map((language) => names[language]?.trim()).find(Boolean) ?? null;
  },
} as const;
