import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProductInputExtensions } from '../src/application/catalogue/ProductInputExtensions';
import { resolveConfirmation } from '../src/application/common/UseFeedback';
import type { ProductDocument, ProductInput } from '../src/domain/catalogue/CatalogueModels';
import { toInput } from '../src/domain/catalogue/CatalogueRules';
import { catalogueApi } from '../src/integration/catalogue';
import { productFixture } from './NativeDesignFixture';
import { button, closeProducts, ok, openProducts, refused, savedProduct } from './helpers/ProductsHost';

/** The product three versions start from: three images, two questions and a tracked stock. */
function started(): ProductDocument {
  const { document } = productFixture();
  document.media = document.media.slice(0, 3);
  document.issues = [
    { id: 'q1', field: 'fabric', status: 'open', question: 'Which fabric?' },
    { id: 'q2', field: 'general', status: 'open', question: 'Which season?' },
  ];
  document.stock = { S: 4, M: 6 };
  document.tags = ['adras'];
  return document;
}
function version(edit: (document: ProductDocument) => void, revision = 3): ProductInput {
  const document = started();
  edit(document);
  return toInput(document, revision);
}
/** Merges what each side did to the same product, and names what differs as the panel reads it. */
function meet(mine: (document: ProductDocument) => void, theirs: (document: ProductDocument) => void) {
  const versions = [version(() => {}), version(mine), version(theirs, 4)] as const;
  return {
    merged: ProductInputExtensions.rebase(...versions),
    named: ProductInputExtensions.differences(...versions).map(({ label, part, side }) =>
      [label, part, side].filter(Boolean).join(' | '),
    ),
  };
}
const image = (id: string, alt: string) => ({ ...started().media[0]!, id, alt });

describe('keeping mine in the product editor (CG-03, review 4)', () => {
  it('keeps the image and the question they added and the stock of their new size', () => {
    const { merged, named } = meet(
      (mine) => {
        mine.media[0]!.alt = 'My words';
        mine.issues[0]!.status = 'resolved';
        mine.stock = { S: 9, M: 6 };
      },
      (theirs) => {
        theirs.media.push(image('their-image', 'Their image'));
        theirs.issues.push({ id: 'q3', field: 'general', status: 'open', question: 'Their question?' });
        theirs.sizes.push('L');
        theirs.stock = { S: 4, M: 6, L: 2 };
      },
    );
    expect(merged.media!.map(({ id, alt }) => `${id}: ${alt}`)).toEqual([
      'image-0: My words',
      'image-1: Model 1',
      'image-2: Model 2',
      'their-image: Their image',
    ]);
    expect(merged.issues.map(({ id, status }) => `${id}: ${status}`)).toEqual(['q1: resolved', 'q2: open', 'q3: open']);
    expect(merged.stock).toEqual({ S: 9, M: 6, L: 2 });
    expect(merged.expectedRevision).toBe(4);
    expect(named).toEqual([
      'Sizes | theirs',
      'Images | 1. My words | mine',
      'Images | Their image | theirs',
      'Unresolved product facts | Which fabric? | mine',
      'Unresolved product facts | Their question? | theirs',
      'Stock | S | mine',
      'Stock | L | theirs',
    ]);
  });

  it('joins what each side changed of one image, and keeps mine only where both changed the same', () => {
    const { merged, named } = meet(
      (mine) => {
        mine.media[0]!.alt = 'My words';
        mine.media[1]!.alt = 'My second';
        mine.stock = { S: 9, M: 6 };
      },
      (theirs) => {
        theirs.media[0]!.role = 'cutout';
        theirs.media[1]!.alt = 'Their second';
        theirs.stock = { S: 1, M: 5 };
      },
    );
    expect(merged.media![0]).toMatchObject({ alt: 'My words', role: 'cutout' });
    expect(merged.media![1]).toMatchObject({ alt: 'My second' });
    expect(merged.stock).toEqual({ S: 9, M: 5 });
    expect(named).toEqual([
      'Images | 1. My words | mine',
      'Images | 1. My words | theirs',
      'Images | 2. My second | both',
      'Stock | S | both',
      'Stock | M | theirs',
    ]);
  });

  it('applies what each side removed; an image they removed cannot come back, and that is said', () => {
    const { merged, named } = meet(
      (mine) => {
        mine.media.splice(0, 1);
        mine.media[1]!.alt = 'My last';
        mine.issues[1]!.question = 'Which season, exactly?';
      },
      (theirs) => {
        theirs.media = theirs.media.slice(0, 2);
        theirs.issues = theirs.issues.slice(0, 1);
      },
    );
    expect(merged.media!.map(({ id }) => id)).toEqual(['image-1']);
    // A question exists only in the product, so the edited one stays.
    expect(merged.issues.map(({ question }) => question)).toEqual(['Which fabric?', 'Which season, exactly?']);
    expect(named).toEqual([
      'Images | 2. My last | lost',
      'Images | Model 0 | mine',
      'Unresolved product facts | Which season, exactly? | both',
    ]);
  });

  it('keeps the order I gave the images, and my new questions beside theirs', () => {
    const { merged, named } = meet(
      (mine) => {
        mine.media.reverse();
        mine.issues.push({ id: '', field: 'general', status: 'open', question: 'Mine one?' });
        mine.issues.push({ id: '', field: 'general', status: 'open', question: 'Mine two?' });
      },
      (theirs) => {
        theirs.media.push(image('their-image', 'Their image'));
        theirs.issues.push({ id: 'q3', field: 'general', status: 'open', question: 'Theirs?' });
      },
    );
    expect(merged.media!.map(({ id }) => id)).toEqual(['image-2', 'image-1', 'image-0', 'their-image']);
    expect(merged.issues.map(({ question }) => question)).toEqual([
      'Which fabric?',
      'Which season?',
      'Theirs?',
      'Mine one?',
      'Mine two?',
    ]);
    expect(named.filter((line) => line.startsWith('Images'))).toEqual([
      'Images | Order | mine',
      'Images | Their image | theirs',
    ]);
  });

  it('joins sizes, tags and the texts of one language', () => {
    const { merged, named } = meet(
      (mine) => {
        mine.sizes.push('XL');
        mine.tags = ['adras', 'mine'];
        mine.locales.en.name = 'My waistcoat';
        mine.stock = { S: 4, M: 6, XL: 1 };
      },
      (theirs) => {
        theirs.sizes = ['S', 'L'];
        theirs.tags = ['theirs'];
        theirs.locales.en.description = 'Their words';
        theirs.stock = { S: 4, L: 3 };
      },
    );
    expect(merged.sizes).toEqual(['S', 'L', 'XL']);
    expect(merged.tags).toEqual(['theirs', 'mine']);
    expect(merged.locales.en).toMatchObject({ name: 'My waistcoat', description: 'Their words' });
    expect(merged.stock).toEqual({ S: 4, L: 3, XL: 1 });
    expect(named).toContain('Product text | English · Name | mine');
    expect(named).toContain('Product text | English · Description | theirs');
  });

  it('says that stock typed for a size they removed is not kept', () => {
    const { merged, named } = meet(
      (mine) => {
        mine.stock = { S: 4, M: 60 };
      },
      (theirs) => {
        theirs.sizes = ['S'];
        theirs.stock = { S: 3 };
      },
    );
    expect(merged.stock).toEqual({ S: 3 });
    expect(named).toEqual(['Sizes | theirs', 'Stock | S | theirs', 'Stock | M | lost']);
  });
});

describe('the conflict panel', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.spyOn(catalogueApi, 'revisions').mockResolvedValue(ok([]));
  });
  afterEach(() => {
    resolveConfirmation(false);
    closeProducts();
  });

  it('names the image both changed, and saves theirs with mine', async () => {
    const theirs = savedProduct(4, (document) => {
      document.media[0]!.alt = 'Their words';
      document.media.push(image('their-image', 'Their image'));
    });
    vi.spyOn(catalogueApi, 'getProduct')
      .mockResolvedValueOnce(ok(savedProduct(3)))
      .mockResolvedValue(ok(theirs));
    const update = vi.spyOn(catalogueApi, 'updateProduct').mockResolvedValueOnce(refused(409));
    const { wrapper } = await openProducts('/products/nimcha-v01');
    await wrapper.get('[aria-labelledby="images-heading"] textarea').setValue('My words');
    await button(wrapper, 'Save')!.trigger('click');
    await flushPromises();
    const rows = wrapper.findAll('.product-conflict li').map((row) => row.text().replace(/\s+/g, ' '));
    expect(rows).toEqual(['Images · 1. My words: changed by both', 'Images · Their image: changed by them']);

    update.mockResolvedValue(ok(savedProduct(5)));
    await button(wrapper, 'Keep mine')!.trigger('click');
    await flushPromises();
    const sent = update.mock.lastCall![1].media!;
    expect(sent.map(({ alt }) => alt)).toEqual([
      'My words',
      'Model 1',
      'Model 2',
      'Model 3',
      'Model 4',
      'Model 5',
      'Their image',
    ]);
  });
});
