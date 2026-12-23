import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { decodePublishedCatalogue } from '../src/domain/public/PublishedCatalogue';
import { createPublishedCatalogueApi, publishedCatalogueApi } from '../src/integration/public/PublishedCatalogueApi';
import { mountCatalogue, SelectStub } from './helpers/CatalogueApp';
import { firstHash, fixture, pinned, releaseId, secondHash } from './PublishedCatalogueFixture';

/** The fixture edition in `locale`, with a second section, and its PDF kept only when `pdf`. */
function edition({ locale = 'en', pdf = true, id = releaseId } = {}) {
  const source = JSON.parse(
    JSON.stringify(fixture()).replaceAll('locale=en', `locale=${locale}`).replaceAll(releaseId, id),
  ) as ReturnType<typeof fixture>;
  source.locale = locale;
  source.web.pages.push({ id: 'second-look', title: 'Second look', layout: 'grid', productIds: ['nimcha-v01'] });
  return { ...source, pdf: pdf ? source.pdf : null };
}
const decoded = (value: unknown) =>
  ResultExtensions.ok(decodePublishedCatalogue(value, 'woven-days', undefined, undefined)!);

let wrapper: VueWrapper;
const scrolled: string[] = [];
async function openReader(path: string) {
  const mounted = await mountCatalogue(path, { stubs: { CatalogueSelect: SelectStub } });
  wrapper = mounted.wrapper;
  return mounted.router;
}
let read: MockInstance<typeof publishedCatalogueApi.read>;

beforeEach(() => {
  localStorage.clear();
  scrolled.length = 0;
  document.title = '';
  read = vi.spyOn(publishedCatalogueApi, 'read').mockResolvedValue(decoded(edition()));
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
    scrolled.push(this.id);
  });
});
afterEach(() => {
  wrapper?.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('sections of a published edition (CF-03)', () => {
  it('opens a section with one edition read and the page kept', async () => {
    const router = await openReader('/c/woven-days?locale=en');
    const reader = wrapper.get('.web-reader').element;
    const links = wrapper.findAll('.section-links a');
    expect(links.map((link) => link.attributes('href'))).toEqual([
      '/c/woven-days?locale=en#section-first-look',
      '/c/woven-days?locale=en#section-second-look',
    ]);
    expect(links.map((link) => link.attributes('aria-current'))).toEqual([undefined, undefined]);
    await links[1]!.trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe('/c/woven-days?locale=en#section-second-look');
    expect(wrapper.get('.web-reader').element).toBe(reader);
    expect(read).toHaveBeenCalledOnce();
    expect(scrolled).toContain('section-second-look');

    // The same section again, after scrolling away from it.
    scrolled.length = 0;
    await links[1]!.trigger('click');
    await flushPromises();
    expect(scrolled).toEqual(['section-second-look']);
    expect(read).toHaveBeenCalledOnce();
  });

  it('brings a copied section link into view once the edition has loaded', async () => {
    let finish!: (value: ReturnType<typeof decoded>) => void;
    read.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await openReader('/c/woven-days?locale=en#section-second-look');
    expect(scrolled).toEqual([]);
    finish(decoded(edition()));
    await flushPromises();
    expect(scrolled).toEqual(['section-second-look']);
  });
});

describe('the reader’s frame (CF-14)', () => {
  it('shows the mark without a way into the operator’s places', async () => {
    await openReader('/c/woven-days?locale=en');
    const header = wrapper.get('header[role="banner"]');
    expect(header.find('img[alt="Ocharo"]').exists()).toBe(true);
    expect(header.findAll('a')).toHaveLength(0);
    const targets = wrapper.findAll('a[href]').map((link) => link.attributes('href')!);
    expect(targets.length).toBeGreaterThan(0);
    expect(targets.filter((href) => !/^(?:\/c\/|\/api\/public\/|#)/.test(href))).toEqual([]);
  });
});

describe('the view an edition can show (CF-15)', () => {
  const pdfPages = () => wrapper.findAll('button').find((button) => button.text() === 'PDF pages')!;

  it('falls back to the web view when the next language has no PDF, and returns to the PDF with it', async () => {
    const router = await openReader('/c/woven-days?locale=en');
    await pdfPages().trigger('click');
    expect(wrapper.find('.pdf-reader').exists()).toBe(true);

    read.mockResolvedValue(decoded(edition({ locale: 'fr', pdf: false })));
    await router.push('/c/woven-days?locale=fr');
    await flushPromises();
    expect(wrapper.find('.web-reader').exists()).toBe(true);
    expect(wrapper.find('.pdf-reader').exists()).toBe(false);

    read.mockResolvedValue(decoded(edition()));
    await router.push('/c/woven-days?locale=en');
    await flushPromises();
    expect(wrapper.find('.pdf-reader').exists()).toBe(true);
  });

  it('shows the PDF pages of an edition without a web view', async () => {
    read.mockResolvedValue(decoded({ ...edition(), web: null }));
    await openReader('/c/woven-days?locale=en');
    expect(wrapper.find('.pdf-reader').exists()).toBe(true);
    expect(wrapper.findAll('main h1').map((heading) => heading.text())).toEqual(['Woven days']);
  });
});

describe('an address without a language (CF-27)', () => {
  it('asks for none and shows the language the catalogue answers with', async () => {
    read.mockResolvedValue(decoded(edition({ locale: 'fr' })));
    await openReader('/c/woven-days');
    expect(read).toHaveBeenCalledExactlyOnceWith('woven-days', undefined, undefined, expect.any(AbortSignal));
    expect(wrapper.get('.published-catalogue').attributes('lang')).toBe('fr');
    expect(wrapper.findAll('option').map((option) => option.attributes('value'))).toEqual(['en', 'fr']);
  });

  it('sends no `locale` and accepts the edition’s own, but never another one than asked', async () => {
    const calls: string[] = [];
    const api = createPublishedCatalogueApi(async (input) => {
      calls.push(String(input instanceof Request ? input.url : input));
      return Response.json({ data: edition({ locale: 'fr' }) });
    });
    const own = await api.read('woven-days');
    expect(own.ok && own.value.locale).toBe('fr');
    expect(calls[0]).toMatch(/\/api\/public\/catalogue\/editions\/woven-days$/);
    expect((await api.read('woven-days', 'en')).ok).toBe(false);
    expect(calls[1]).toContain('locale=en');
    expect(decodePublishedCatalogue({ ...edition(), locale: 'xx' }, 'woven-days')).toBeNull();
  });

  it('names the tab after the open edition, through its section links too', async () => {
    const router = await openReader('/c/woven-days?locale=en');
    expect(document.title).toBe('Woven days · Ocharo Catalogue');
    await wrapper.findAll('.section-links a')[1]!.trigger('click');
    await flushPromises();
    expect(document.title).toBe('Woven days · Ocharo Catalogue');

    read.mockResolvedValue(
      ResultExtensions.fail(ApiFailureFactory.create('http', new Response(null, { status: 404 }))),
    );
    await router.push('/c/another-one');
    await flushPromises();
    expect(document.title).toBe('Catalogue · Ocharo Catalogue');
  });
});

describe('images of a published edition (CO-02)', () => {
  /** The edition whose first product’s images offer `previewUrl`. */
  function offering(previewUrl: (sha256: string) => string | null) {
    const source = edition();
    for (const image of source.products[0]!.images) Object.assign(image, { previewUrl: previewUrl(image.sha256) });
    return source;
  }
  const sources = () => wrapper.findAll('.web-reader img').map((image) => image.attributes('src'));

  it('loads the preview the response offers, the first image ahead of the rest', async () => {
    read.mockResolvedValue(decoded(offering((sha256) => `/api/catalogue/media/${sha256}/preview`)));
    await openReader('/c/woven-days?locale=en');
    expect(sources()).toEqual(
      [secondHash, firstHash, secondHash].map((sha256) => `/api/catalogue/media/${sha256}/preview`),
    );
    const images = wrapper.findAll('.web-reader img');
    expect(images.map((image) => image.attributes('loading'))).toEqual(['eager', 'lazy', 'lazy']);
    expect(images.map((image) => image.attributes('fetchpriority'))).toEqual(['high', undefined, undefined]);
  });

  it.each([
    ['none', () => null],
    ['another image’s', () => `/api/catalogue/media/${'c'.repeat(64)}/preview`],
    ['another host’s', (sha256: string) => `https://evil.example/api/catalogue/media/${sha256}/preview`],
  ])('keeps the pinned original when the response offers %s', async (_case, previewUrl) => {
    read.mockResolvedValue(decoded(offering(previewUrl)));
    await openReader('/c/woven-days?locale=en');
    expect(sources()).toEqual([secondHash, firstHash, secondHash].map((sha256) => `/api/catalogue/media/${sha256}`));
  });

  it('still drops an image whose address is not its hash', () => {
    const source = offering((sha256) => `/api/catalogue/media/${sha256}/preview`);
    source.products[0]!.images[0]!.url = `/api/catalogue/media/${'c'.repeat(64)}`;
    const images = decodePublishedCatalogue(source, 'woven-days')!.products[0]!.images;
    expect(images.map((image) => image.sha256)).toEqual([secondHash]);
  });
});

describe('page previews of a published PDF', () => {
  const page = (previewUrl: unknown) => {
    const source = edition();
    Object.assign(source.pdf!.pages[0]!, { previewUrl });
    return decodePublishedCatalogue(source, 'woven-days')!.pdf!.pages[0]!;
  };

  it('keeps the page’s own preview beside its original', () => {
    expect(page(pinned('page-one.png/preview'))).toMatchObject({
      imageUrl: pinned('page-one.png'),
      previewUrl: pinned('page-one.png/preview'),
    });
  });

  it.each([
    ['none', undefined],
    ['another page’s', pinned('page-two.png/preview')],
    ['the PDF’s', pinned('page-one.pdf/preview')],
    ['another host’s', `https://evil.example${pinned('page-one.png/preview')}`],
    ['another release’s', pinned('page-one.png/preview').replace(releaseId, 'f'.repeat(8) + releaseId.slice(8))],
  ])('falls back to the original when the response offers %s', (_case, previewUrl) => {
    expect(page(previewUrl)).toMatchObject({ imageUrl: pinned('page-one.png'), previewUrl: null });
  });
});
