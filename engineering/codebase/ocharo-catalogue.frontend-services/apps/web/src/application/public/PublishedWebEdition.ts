import { chosenImages, pageProducts, type PublishedCatalogue } from '../../domain/public/PublishedCatalogue';
import { toWebEditionProduct, webEditionDirection, type WebEdition } from '../common/WebEdition';

/** Maps a published edition's web output to the shared web view, or `null` when the edition has none. */
export function toPublishedWebEdition(edition: PublishedCatalogue): WebEdition | null {
  const { web, locale } = edition;
  if (!web) return null;
  const style = { locale, copy: web.copy, priceDisplay: web.priceDisplay };
  return {
    theme: web.theme,
    locale,
    direction: webEditionDirection(locale),
    header: web.copy.header || 'Ocharo',
    collection: web.copy.collection ?? '',
    title: edition.title,
    description: edition.description,
    coverNote: web.copy.coverNote ?? '',
    footer: web.copy.footer ?? '',
    pages: web.pages.map((page) => ({
      id: page.id,
      title: page.title,
      layout: page.layout,
      products: pageProducts(edition, page).map((product) =>
        toWebEditionProduct(
          {
            id: product.id,
            name: product.name ?? '',
            description: product.description,
            fabric: product.fabric,
            decoration: product.decoration,
            sizes: product.sizes,
            tiers: product.pricing?.tiers ?? null,
            images: chosenImages(product, web, page.layout).map((image) => ({
              id: image.sha256,
              url: image.previewUrl ?? image.url,
              alt: image.alt || product.name || '',
            })),
          },
          page.layout,
          style,
        ),
      ),
    })),
  };
}
