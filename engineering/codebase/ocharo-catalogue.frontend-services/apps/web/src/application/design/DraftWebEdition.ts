import { productLocale } from '../../domain/catalogue/CatalogueLanguages';
import type { ProductDetail } from '../../domain/catalogue/CatalogueModels';
import {
  catalogueCopy,
  catalogueSettings,
  mediaPreviewUrl,
  productEligible,
  productMedia,
  publicPricing,
} from '../../domain/design/CatalogueDesign';
import type { CatalogueMediaGroup, CatalogueWebPage, DesignSnapshot } from '../../domain/design/EditorModels';
import { WebLayout } from '../../domain/shared/WebLayouts';
import {
  toWebEditionProduct,
  webEditionDirection,
  type WebEdition,
  type WebEditionProduct,
  type WebEditionStyle,
} from '../common/WebEdition';

/** The products a grid page's empty draft shows a place for; other layouts show one. @internal */
const GridPlaceholders = 3;

/** Defines the draft to preview and how much of it shows. */
export interface DraftWebEditionSource {
  readonly snapshot: DesignSnapshot;
  readonly products: readonly ProductDetail[];
  readonly title: string;
  readonly brandName: string;
  /** The one page to show; every page when empty. */
  readonly pageId: string;
  /** Whether inactive pages and products that still need review show. */
  readonly editing: boolean;
}

/** Defines the interface copy an unfinished page is marked with. */
export interface DraftWebEditionLabels {
  readonly locale: string;
  readonly translate: (source: string, variables?: Record<string, string | number>) => string;
}

/** Maps a product to its place on a draft page. @internal */
function toDraftProduct(
  product: ProductDetail,
  layout: WebLayout,
  mediaGroup: CatalogueMediaGroup,
  style: WebEditionStyle,
): WebEditionProduct {
  const { document } = product;
  const copy = productLocale(document.locales, style.locale);
  const name = copy?.name || document.id;
  return toWebEditionProduct(
    {
      id: document.id,
      name,
      description: copy?.description,
      fabric: copy?.fabric,
      decoration: copy?.decoration,
      sizes: document.sizes,
      tiers: document.pricing && publicPricing(document.pricing) ? document.pricing.tiers : null,
      images: productMedia(product, mediaGroup).map((image) => ({
        id: image.sha256,
        url: mediaPreviewUrl(image),
        alt: image.alt || name,
      })),
    },
    layout,
    style,
  );
}

/** Builds the places an empty draft page shows until products are chosen. @internal */
function toPlaceholders(layout: WebLayout, { locale, translate }: DraftWebEditionLabels): WebEditionProduct[] {
  return Array.from({ length: layout === WebLayout.Grid ? GridPlaceholders : 1 }, (_, index) => ({
    id: `placeholder-${index + 1}`,
    name: translate('Product slot {number}', { number: index + 1 }),
    description: translate('Choose products to fill this layout.'),
    images: [],
    details: [],
    prices: [],
    priceNote: null,
    isPlaceholder: true,
    lang: locale,
  }));
}

/** Maps a catalogue draft to the shared web view, as the published reader would show it. */
export function toDraftWebEdition(source: DraftWebEditionSource, labels: DraftWebEditionLabels): WebEdition {
  const { snapshot, editing } = source;
  const metadata = snapshot.catalogue!;
  const copy = catalogueCopy(snapshot);
  const { mediaGroup, priceDisplay } = catalogueSettings(snapshot);
  const style = { locale: snapshot.locale, copy, priceDisplay };
  const productsOf = (page: CatalogueWebPage) =>
    page.productIds
      .map((id) => source.products.find((product) => product.document.id === id))
      .filter((product) => product !== undefined)
      .filter((product) => editing || productEligible(product, snapshot.locale));
  return {
    theme: metadata.web.theme,
    locale: snapshot.locale,
    direction: webEditionDirection(snapshot.locale),
    header: copy.header || source.brandName,
    collection: copy.collection,
    title: source.title,
    description: metadata.description ?? '',
    coverNote: copy.coverNote,
    footer: copy.footer,
    pages: metadata.web.pages
      .filter((page) => (!source.pageId || page.id === source.pageId) && (editing || page.isActive))
      .map((page) => ({ page, products: productsOf(page) }))
      .filter(({ products }) => editing || products.length > 0)
      .map(({ page, products }) => ({
        id: page.id,
        title: page.title,
        layout: page.layout,
        products: products.length
          ? products.map((product) => toDraftProduct(product, page.layout, mediaGroup, style))
          : toPlaceholders(page.layout, labels),
      })),
  };
}
