import type { ProductDetail } from '../catalogue/CatalogueModels';
import { cloneSnapshot, DesignRefusal, type DesignElement, type DesignSnapshot } from './EditorModels';
import { catalogueSettings, defaultCopy, refreshCatalogue } from './CatalogueDesign';

/** The languages the original design was made in. */
export const OriginalLocales = ['uz', 'ru', 'en'] as const;
/** Defines the languages of the original design. */
export type OriginalLocale = (typeof OriginalLocales)[number];
/** Represents the original design in each of its languages. */
export type OriginalTemplates = Readonly<Record<OriginalLocale, DesignSnapshot>>;

const OriginalPageIdRegex = /^catalogue-\d{2}$/;

/** Whether the original design exists in a language. */
export function isOriginalLocale(locale: string): locale is OriginalLocale {
  return (OriginalLocales as ReadonlyArray<string>).includes(locale);
}

/** Whether a language switch needs the templates: a design with original pages, between two of their languages. */
export function hasOriginalCopy({ locale, pages }: DesignSnapshot, next: DesignSnapshot['locale']): boolean {
  return (
    locale !== next &&
    isOriginalLocale(locale) &&
    isOriginalLocale(next) &&
    pages.some((page) => OriginalPageIdRegex.test(page.id))
  );
}

async function readTemplate(template: Promise<{ readonly default: unknown }>): Promise<DesignSnapshot> {
  return (await template).default as DesignSnapshot;
}

/** Loads the original design's templates, about 600 KB, when an action needs them. */
export async function loadOriginalTemplates(): Promise<OriginalTemplates> {
  const [uz, ru, en] = await Promise.all([
    readTemplate(import('./templates/catalogue-uz.json')),
    readTemplate(import('./templates/catalogue-ru.json')),
    readTemplate(import('./templates/catalogue-en.json')),
  ]);
  return { uz, ru, en };
}

/** An explicit replacement retains original geometry, with only verified source-ID bindings. */
export function originalCatalogue(snapshot: DesignSnapshot, products: ProductDetail[], templates: OriginalTemplates) {
  if (!isOriginalLocale(snapshot.locale))
    throw new DesignRefusal('The original design is available in Uzbek, Russian and English.');
  const source = cloneSnapshot(templates[snapshot.locale]);
  source.catalogue = snapshot.catalogue;
  source.catalogueSettings = catalogueSettings(snapshot);
  const missing = [...new Set(source.pages.flatMap((page) => page.productIds ?? []))].filter(
    (id) => !products.some((product) => product.document.id === id),
  );
  if (missing.length)
    throw new DesignRefusal('The original design requires products: {products}.', { products: missing.join(', ') });
  return connectCatalogueProducts(source, products, templates.en);
}
function connectCatalogueProducts(
  snapshot: DesignSnapshot,
  products: ProductDetail[],
  english: DesignSnapshot,
): { snapshot: DesignSnapshot; warnings: string[] } {
  const next = cloneSnapshot(snapshot),
    settings = catalogueSettings(next),
    warnings = new Set<string>();
  next.catalogueSettings = settings;
  settings.copyByLocale[next.locale] ??= defaultCopy(next.locale);
  for (const page of next.pages) {
    const original = english.pages.find((item) => item.id === page.id);
    if (!original) {
      if (!page.catalogueSource && !page.elements.some((item) => item.binding))
        warnings.add(`Connect unlinked fields manually: ${page.title}.`);
      continue;
    }
    const originalIds = original.productIds ?? [];
    for (const element of page.elements) {
      const reference = original.elements.find((item) => item.id === element.id && item.type === element.type);
      if (!reference) continue;
      if (element.type === 'image' && element.role === 'photo' && !element.productId) {
        const id = originalIds.find((productId) => reference.label.includes(productId));
        if (id && products.some((item) => item.document.id === id)) element.productId = id;
      }
      if (element.type !== 'text' || element.binding) continue;
      const index = original.elements.indexOf(reference),
        previous = original.elements[index - 1];
      const singleProduct =
        originalIds.length === 1 ? products.find((item) => item.document.id === originalIds[0]) : undefined;
      const product = products.find((item) => item.document.id === reference.productId);
      if (reference.text === '2026 Collection') element.binding = { kind: 'shared', field: 'collection' };
      else if (singleProduct && reference.fontFamily === 'serif' && (reference.fontSize ?? 0) > 8)
        element.binding = { kind: 'product', field: 'name', productId: singleProduct.document.id };
      else if (singleProduct && reference.text?.startsWith('Sizes:'))
        element.binding = { kind: 'product', field: 'sizes', productId: singleProduct.document.id };
      else if (reference.text === 'Fabric:') element.binding = { kind: 'shared', field: 'materials' };
      else if (reference.text === 'Embellishment:') element.binding = { kind: 'shared', field: 'decoration' };
      else if (product && previous?.text === 'Fabric:')
        element.binding = { kind: 'product', field: 'fabric', productId: product.document.id };
      else if (product && previous?.text === 'Embellishment:')
        element.binding = { kind: 'product', field: 'decoration', productId: product.document.id };
      else if (product && reference.role === 'price') {
        const tierIndex =
          product.document.pricing?.tiers.findIndex(
            (tier) => tier.minimumQuantity === (reference.tier === 'bulk' ? 10 : 1),
          ) ?? -1;
        element.binding = {
          kind: 'product',
          field: 'price',
          index: tierIndex >= 0 ? tierIndex : reference.tier === 'bulk' ? 1 : 0,
          productId: product.document.id,
        };
      } else if (
        product &&
        (reference.text === '1 piece' || reference.text === '10+ pieces' || reference.text === 'UZS / piece')
      ) {
        const tierIndex =
          product.document.pricing?.tiers.findIndex(
            (tier) => tier.minimumQuantity === (reference.text === '10+ pieces' || previous?.tier === 'bulk' ? 10 : 1),
          ) ?? -1;
        element.binding = {
          kind: 'product',
          field: reference.text === 'UZS / piece' ? 'currency' : 'price-label',
          index: tierIndex >= 0 ? tierIndex : reference.text === '10+ pieces' || previous?.tier === 'bulk' ? 1 : 0,
          productId: product.document.id,
        };
      }
    }
  }
  const resolved = refreshCatalogue(next, products);
  return { snapshot: resolved, warnings: [...warnings] };
}

/** Exact original strings can switch core languages; hand-authored copy remains unchanged. */
export function localizeOriginalCopy(
  snapshot: DesignSnapshot,
  locale: DesignSnapshot['locale'],
  templates: OriginalTemplates,
): DesignSnapshot {
  const next = cloneSnapshot(snapshot);
  if (!isOriginalLocale(snapshot.locale) || !isOriginalLocale(locale) || locale === snapshot.locale) return next;
  const from = templates[snapshot.locale],
    to = templates[locale];
  const find = (template: DesignSnapshot, pageId: string, elementId: string): DesignElement | undefined =>
    template.pages.find((item) => item.id === pageId)?.elements.find((item) => item.id === elementId);
  for (const page of next.pages)
    for (const element of page.elements) {
      if (element.type !== 'text' || element.binding) continue;
      const translated = find(to, page.id, element.id);
      if (find(from, page.id, element.id)?.text === element.text && translated?.text !== undefined)
        element.text = translated.text;
    }
  return next;
}
