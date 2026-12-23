import { catalogueLanguages } from '../../domain/catalogue/CatalogueLanguages';
import type { PriceTier } from '../../domain/catalogue/CatalogueModels';
import { WebLayout, WebLayoutImageLimits } from '../../domain/shared/WebLayouts';

/** The currency every public price is written in. @internal */
const Currency = 'UZS';

/** Represents one image of a product, at the address the page loads. */
export interface WebEditionImage {
  readonly id: string;
  readonly url: string;
  readonly alt: string;
}

/** Represents one labelled fact of a product, such as its fabric. */
export interface WebEditionDetail {
  readonly label: string;
  readonly value: string;
}

/** Represents one price band as written; `quantity` is `null` when the edition hides bands. */
export interface WebEditionPrice {
  readonly amount: string;
  readonly quantity: string | null;
}

/** Represents one product as a web edition shows it. */
export interface WebEditionProduct {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly images: readonly WebEditionImage[];
  readonly details: readonly WebEditionDetail[];
  readonly prices: readonly WebEditionPrice[];
  /** The line shown instead of prices, or `null`. */
  readonly priceNote: string | null;
  /** Whether the entry marks an empty place in an unfinished draft page. */
  readonly isPlaceholder: boolean;
  /** The copy's language when it is not the edition's. */
  readonly lang?: string;
}

/** Represents one page of a web edition. */
export interface WebEditionPage {
  readonly id: string;
  readonly title: string;
  readonly layout: WebLayout;
  readonly products: readonly WebEditionProduct[];
}

/** Represents a catalogue's web edition, ready to render: a published release or a draft. */
export interface WebEdition {
  readonly theme: string;
  readonly locale: string;
  readonly direction: 'ltr' | 'rtl';
  readonly header: string;
  readonly collection: string;
  readonly title: string;
  readonly description: string;
  readonly coverNote: string;
  readonly footer: string;
  readonly pages: readonly WebEditionPage[];
}

/** Defines the edition-wide choices a product is written with. */
export interface WebEditionStyle {
  readonly locale: string;
  readonly copy: Readonly<
    Partial<Record<'materials' | 'decoration' | 'sizes' | 'pieces' | 'priceOnRequest', string | undefined>>
  >;
  readonly priceDisplay: {
    readonly show: boolean;
    readonly showCurrency: boolean;
    readonly showQuantity: boolean;
    readonly showRetail: boolean;
    readonly showWholesale: boolean;
  };
}

/** Defines a product's own fields before the edition's choices apply. */
export interface WebEditionProductSource {
  readonly id: string;
  readonly name: string;
  readonly description?: string | null;
  readonly fabric?: string | null;
  readonly decoration?: string | null;
  readonly sizes: readonly string[];
  /** The price bands a buyer may see, or `null` without a public price. */
  readonly tiers: readonly PriceTier[] | null;
  readonly images: readonly WebEditionImage[];
}

/** Resolves the reading direction of an authored language. */
export function webEditionDirection(locale: string): WebEdition['direction'] {
  return catalogueLanguages.find((language) => language.code === locale)?.dir ?? 'ltr';
}

/** Writes a price band as the edition shows it, in the edition language's digits. @internal */
function toPrice(tier: PriceTier, { locale, copy, priceDisplay }: WebEditionStyle): WebEditionPrice {
  const format = (value: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);
  const first = format(tier.minimumQuantity);
  const last = tier.maximumQuantity;
  const band = last === null ? `${first}+` : last === tier.minimumQuantity ? first : `${first}–${format(last)}`;
  return {
    amount: priceDisplay.showCurrency ? `${format(tier.unitPrice)} ${Currency}` : format(tier.unitPrice),
    quantity: priceDisplay.showQuantity ? `${band} ${copy.pieces ?? ''}`.trimEnd() : null,
  };
}

/** Maps a product to what a page of `layout` shows of it. */
export function toWebEditionProduct(
  source: WebEditionProductSource,
  layout: WebLayout,
  style: WebEditionStyle,
): WebEditionProduct {
  const { copy, priceDisplay } = style;
  const details = [
    { label: copy.materials ?? '', value: source.fabric ?? '' },
    { label: copy.decoration ?? '', value: source.decoration ?? '' },
    { label: copy.sizes ?? '', value: source.sizes.join(', ') },
  ];
  // A band that starts at one piece is the retail price; every other band is wholesale.
  const visible = (source.tiers ?? []).filter((tier) =>
    tier.minimumQuantity === 1 ? priceDisplay.showRetail : priceDisplay.showWholesale,
  );
  return {
    id: source.id,
    name: source.name,
    description: layout === WebLayout.Grid ? null : (source.description ?? null),
    images: source.images.slice(0, WebLayoutImageLimits[layout]),
    details: details.filter((detail) => detail.value),
    prices: priceDisplay.show ? visible.map((tier) => toPrice(tier, style)) : [],
    priceNote: priceDisplay.show && !source.tiers ? copy.priceOnRequest || null : null,
    isPlaceholder: false,
  };
}
