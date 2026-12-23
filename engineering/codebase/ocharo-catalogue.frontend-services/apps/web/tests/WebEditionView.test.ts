import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { toDraftWebEdition } from '../src/application/design/DraftWebEdition';
import { toPublishedWebEdition } from '../src/application/public/PublishedWebEdition';
import { catalogueCopy, catalogueSettings, createCatalogue, emptyMetadata } from '../src/domain/design/CatalogueDesign';
import { decodePublishedCatalogue } from '../src/domain/public/PublishedCatalogue';
import WebEditionView from '../src/presentation/common/WebEditionView.vue';
import CatalogueWebPreview from '../src/presentation/design/CatalogueWebPreview.vue';
import { productFixture } from './NativeDesignFixture';
import { fixture } from './PublishedCatalogueFixture';

enableAutoUnmount(afterEach);
const labels = { locale: 'en', translate: (source: string) => source };

/** A draft with one page per layout, and the release the backend freezes from the same data. */
function draftAndRelease() {
  const product = productFixture();
  product.document.locales.en.decoration = 'Hand embroidery';
  const snapshot = createCatalogue('Woven days', 'en', {
    ...emptyMetadata('Woven days'),
    description: 'A collection.',
  });
  const layouts = ['spread', 'grid', 'collage'] as const;
  snapshot.catalogue!.web.pages = layouts.map((layout) => ({
    id: `${layout}-page`,
    title: `The ${layout}`,
    layout,
    isActive: true,
    productIds: [product.document.id],
  }));
  const settings = catalogueSettings(snapshot);
  settings.copyByLocale.en = {
    ...catalogueCopy(snapshot),
    header: 'Ocharo atelier',
    collection: 'Spring',
    coverNote: 'Made with care',
    footer: 'Thank you',
  };
  snapshot.catalogueSettings = settings;
  const copy = product.document.locales.en;
  const release = decodePublishedCatalogue(
    {
      ...fixture(),
      title: 'Woven days',
      description: 'A collection.',
      products: [
        {
          ...fixture().products[0],
          ...copy,
          localeStatus: copy.status,
          sizes: product.document.sizes,
          pricing: product.document.pricing,
          images: product.document.media.map((image) => ({
            ...image,
            url: `/api/catalogue/media/${image.sha256}`,
            previewUrl: null,
          })),
        },
      ],
      web: {
        theme: 'editorial',
        mediaGroup: settings.mediaGroup,
        priceDisplay: settings.priceDisplay,
        copy: settings.copyByLocale.en,
        productMedia: { [product.document.id]: product.document.media.map((image) => image.sha256) },
        pages: snapshot.catalogue!.web.pages,
      },
      pdf: null,
    },
    'woven-days',
  )!;
  return { product, snapshot, release };
}

describe('one web view for the draft and the release (CX-01)', () => {
  it('maps the same catalogue to the same edition on both sides', () => {
    const { product, snapshot, release } = draftAndRelease();
    const draft = toDraftWebEdition(
      { snapshot, products: [product], title: 'Woven days', brandName: 'Ocharo', pageId: '', editing: false },
      labels,
    );
    expect(toPublishedWebEdition(release)).toEqual(draft);
    expect(draft.pages.map((page) => page.products[0]!.images.length)).toEqual([3, 1, 6]);
    expect(draft.pages.map((page) => page.products[0]!.description)).toEqual([
      'English description',
      null,
      'English description',
    ]);
    expect(draft.pages[0]!.products[0]).toMatchObject({
      details: [
        { label: 'Fabric', value: 'Adras' },
        { label: 'Embellishment', value: 'Hand embroidery' },
        { label: 'Sizes', value: 'S, M' },
      ],
      prices: [
        { amount: '150,000 UZS', quantity: '1–9 pieces' },
        { amount: '100,000 UZS', quantity: '10+ pieces' },
      ],
      priceNote: null,
    });
  });

  it('writes a price note instead of an unconfirmed price, and nothing when prices are off', () => {
    const { product, snapshot } = draftAndRelease();
    product.document.pricing!.status = 'draft';
    const priced = () => {
      const edition = toDraftWebEdition(
        { snapshot, products: [product], title: '', brandName: '', pageId: 'grid-page', editing: true },
        labels,
      );
      const { prices, priceNote } = edition.pages[0]!.products[0]!;
      return { prices, priceNote };
    };
    expect(priced()).toEqual({ prices: [], priceNote: 'Price on request' });
    snapshot.catalogueSettings!.priceDisplay.show = false;
    expect(priced()).toEqual({ prices: [], priceNote: null });
  });

  it('loads a product’s preview in the draft only when it has one', () => {
    const { product, snapshot } = draftAndRelease();
    product.document.media[0]!.hasPreview = true;
    const wrapper = mount(CatalogueWebPreview, { props: { snapshot, products: [product], title: 'Woven days' } });
    expect(wrapper.findAll('.web-page.spread img').map((image) => image.attributes('src'))).toEqual([
      `/api/catalogue/media/${'1'.repeat(64)}/preview`,
      `/api/catalogue/media/${'2'.repeat(64)}`,
      `/api/catalogue/media/${'3'.repeat(64)}`,
    ]);
  });
});

/** The WCAG contrast ratio of two `#rrggbb` colours. */
function contrast(first: string, second: string): number {
  const [light, dark] = [first, second]
    .map((color) => {
      const [red, green, blue] = [1, 3, 5]
        .map((start) => Number.parseInt(color.slice(start, start + 2), 16) / 255)
        .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
      return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
    })
    .sort((a, b) => b - a);
  return (light! + 0.05) / (dark! + 0.05);
}

describe('landmarks, headings and contrast (CF-26)', () => {
  it('leaves the designer page its only main landmark and main heading', () => {
    const { product, snapshot, release } = draftAndRelease();
    const preview = mount(CatalogueWebPreview, {
      props: { snapshot, products: [product], title: 'Woven days', editing: true },
    });
    expect(preview.findAll('main, h1')).toHaveLength(0);
    expect(preview.get('.collection-title').text()).toBe('Woven days');

    const reader = mount(WebEditionView, { props: { edition: toPublishedWebEdition(release)! } });
    expect(reader.element.tagName).toBe('ARTICLE');
    expect(reader.findAll('h1').map((heading) => heading.text())).toEqual(['Woven days']);
    expect(reader.findAll('main')).toHaveLength(0);
  });

  it('writes muted text at 4.5:1 or more on the edition’s paper', () => {
    const styles = readFileSync('src/presentation/common/WebEditionView.vue', 'utf8');
    const muted = styles.match(/--catalogue-muted:\s*(#[\da-f]{6})/)![1]!;
    const paper = styles.match(/background:\s*(#[\da-f]{6})/)![1]!;
    expect(contrast(muted, paper)).toBeGreaterThanOrEqual(4.5);
  });
});
