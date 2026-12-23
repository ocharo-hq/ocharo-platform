import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import { ReleaseByteLimits } from '../src/domain/design/DesignBounds';
import { coverPage } from '../src/domain/design/CatalogueDesign';
import { DesignRefusal, type DesignPage, type DesignSnapshot } from '../src/domain/design/EditorModels';
import { exportDesignPdf, renderCatalogueBundle } from '../src/integration/design/DesignExport';
import {
  createDesignImageLoader,
  fetchDesignImage,
  ParallelImageLoads,
  type loadDesignImage,
} from '../src/integration/design/DesignImageLoader';
import { inspectDesign } from '../src/integration/design/DesignPreflight';
import { pageUnit, pdfResolution, RenderResolution } from '../src/integration/design/DesignRaster';
import { sizedBlob, stubDesignCanvas } from './helpers/DesignCanvasStub';
import { httpOver } from './helpers/TestHttp';
import { documentFixture } from './NativeDesignFixture';

/** The bytes the stubbed PDF writer reports: one page's document, and what each page adds to a longer one. */
const pdfSize = vi.hoisted(() => ({ page: 10 }));

vi.mock('jspdf', () => ({
  jsPDF: class {
    pages = 1;
    setProperties() {}
    addPage() {
      this.pages++;
    }
    addImage() {}
    output() {
      return sizedBlob(this.pages * pdfSize.page, 'application/pdf');
    }
  },
}));

const media = (digit: string) => `/api/catalogue/media/${digit.repeat(64)}`;

function photoPage(title: string, sources: ReadonlyArray<string>): DesignPage {
  const page = coverPage(title, '', 'en');
  page.elements = sources.map((src, index) => ({
    id: `${title}-${index}`,
    type: 'image',
    label: `Photo ${index}`,
    src,
    x: 0,
    y: 0,
    width: 50,
    height: 50,
  }));
  return page;
}
function catalogueOf(pages: ReadonlyArray<DesignPage>): DesignSnapshot {
  return { ...documentFixture().snapshot, pages: [...pages] };
}

let saved: MockInstance<() => void>;
beforeEach(() => {
  pdfSize.page = 10;
  saved = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

describe('stored media bytes (CF-01)', () => {
  it('reads stored media, preview or original, at the route that answers bytes instead of a redirect', async () => {
    const fetch = vi.fn(async () => new Response(new Blob(['png'], { type: 'image/png' }), { status: 200 }));
    const client = httpOver(fetch as unknown as typeof globalThis.fetch);
    for (const src of [media('a'), `${media('a')}/preview`, '/templates/catalogue-original/assets/mark.svg'])
      expect((await fetchDesignImage(src, undefined, client)).ok).toBe(true);
    expect(fetch.mock.calls.map((call) => String((call as unknown as [string])[0]))).toEqual([
      `${media('a')}/content`,
      `${media('a')}/content`,
      '/templates/catalogue-original/assets/mark.svg',
    ]);
  });

  it('still refuses a source the design model refuses', async () => {
    const fetch = vi.fn();
    const read = await fetchDesignImage(`${media('a')}/content`, undefined, httpOver(fetch as never));
    expect(!read.ok && read.failure.code).toBe('validation');
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('one image loader per job (CO-06, CX-08)', () => {
  it('reads each source once, a few at a time, for the page check and the export together', async () => {
    stubDesignCanvas();
    let active = 0,
      peak = 0;
    const read = vi.fn(async () => {
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active--;
      return new Image();
    });
    const images = createDesignImageLoader(undefined, read as typeof loadDesignImage);
    const sources = [...'0123456789ab'].map(media);
    const snapshot = catalogueOf([photoPage('One', sources), photoPage('Two', sources)]);

    expect((await inspectDesign(snapshot, { images })).issues).toEqual([]);
    await exportDesignPdf(snapshot, 'Looks', { images });

    expect(read).toHaveBeenCalledTimes(sources.length);
    expect(peak).toBe(ParallelImageLoads);
    expect(saved).toHaveBeenCalledOnce();
  });

  it('reports a photo that fails on its own element and goes on with the rest', async () => {
    stubDesignCanvas();
    const images = createDesignImageLoader(undefined, async (src) => {
      if (src === media('1')) throw new Error('gone');
      return new Image();
    });
    const report = await inspectDesign(catalogueOf([photoPage('One', [media('0'), media('1'), media('2')])]), {
      images,
    });
    expect(report.issues.map((issue) => [issue.elementLabel, issue.code])).toEqual([['Photo 1', 'missing-image']]);
  });

  it('draws and checks a page at one resolution, within the canvas limits', () => {
    expect(pageUnit({ width: 100, height: 100 }, pdfResolution('catalogue'))).toBeCloseTo(240 / 25.4);
    expect(pageUnit({ width: 90, height: 50 }, pdfResolution('business-card'))).toBeCloseTo(600 / 25.4);
    expect(pageUnit({ width: 1000, height: 10 }, RenderResolution.BusinessCard)).toBeCloseTo(8.192);
    expect(pageUnit({ width: 1000, height: 1000 }, RenderResolution.Catalogue) * 1000).toBeCloseTo(3464.1, 0);
  });
});

describe('stopping an export (CF-17)', () => {
  it('stops before the next page and saves no file', async () => {
    stubDesignCanvas();
    const controller = new AbortController();
    const drawn: number[] = [];
    const export_ = exportDesignPdf(catalogueOf(['A', 'B', 'C'].map((title) => photoPage(title, []))), 'Looks', {
      signal: controller.signal,
      onPage(page) {
        drawn.push(page);
        if (page === 2) controller.abort();
      },
    });
    await expect(export_).rejects.toHaveProperty('name', 'AbortError');
    expect(drawn).toEqual([1, 2]);
    expect(saved).not.toHaveBeenCalled();
  });

  it('drops the image loads still waiting and hands the signal to the running ones', async () => {
    const controller = new AbortController();
    const read = vi.fn(
      (_src: string, signal?: AbortSignal) =>
        new Promise<HTMLImageElement>((_resolve, reject) =>
          signal?.addEventListener('abort', () => reject(signal.reason), { once: true }),
        ),
    );
    const images = createDesignImageLoader(controller.signal, read);
    const loads = [...'0123456789'].map((digit) => images.load(media(digit)));
    controller.abort();
    const outcomes = await Promise.allSettled(loads);
    expect(outcomes.every((outcome) => outcome.status === 'rejected')).toBe(true);
    expect(read).toHaveBeenCalledTimes(ParallelImageLoads);
  });
});

describe('release limits (CP-03)', () => {
  const pages = (count: number) => Array.from({ length: count }, (_, index) => photoPage(`Look ${index + 1}`, []));
  async function refusalOf(count: number): Promise<{ refusal: DesignRefusal; drawn: number }> {
    let drawn = 0;
    const refusal = await renderCatalogueBundle(catalogueOf(pages(count)), 'Looks', {
      onPage: (page) => (drawn = page),
    }).catch((cause: unknown) => cause);
    expect(refusal).toBeInstanceOf(DesignRefusal);
    return { refusal: refusal as DesignRefusal, drawn };
  }

  it('renders every page file and the whole PDF within the limits', async () => {
    stubDesignCanvas();
    const bundle = await renderCatalogueBundle(catalogueOf(pages(3)), 'Looks');
    expect(bundle.pages.map((page) => [page.png.size, page.pdf.size])).toEqual([
      [10, 10],
      [10, 10],
      [10, 10],
    ]);
    expect(bundle.pdf.size).toBe(30);
  });

  it('stops at the page that takes the files past the total, naming it', async () => {
    stubDesignCanvas({ pngBytes: ReleaseByteLimits.PageFile, jpegBytes: 1024 });
    const { refusal, drawn } = await refusalOf(40);
    // 17 PNGs of 15 MB fit in 256 MB; the 18th does not.
    expect(drawn).toBe(18);
    expect(refusal.variables).toEqual({ page: 18, total: 40, title: 'Look 18', limit: 256 });
  });

  it('stops at the page that takes the whole PDF past its own limit', async () => {
    pdfSize.page = 10 * 1024 * 1024;
    stubDesignCanvas({ jpegBytes: pdfSize.page });
    const { refusal, drawn } = await refusalOf(20);
    expect(drawn).toBe(7);
    expect(refusal.variables).toMatchObject({ page: 7, limit: 64 });
  });

  it('names a single page too large for the API', async () => {
    stubDesignCanvas({ pngBytes: ReleaseByteLimits.PageFile + 1 });
    const { refusal, drawn } = await refusalOf(3);
    expect(drawn).toBe(1);
    expect(refusal.variables).toMatchObject({ page: 1, title: 'Look 1', limit: 15 });
  });

  it('measures the real PDF before refusing on an estimate', async () => {
    // The page images suggest 70 MB, while the writer packs them into 7 bytes.
    pdfSize.page = 1;
    stubDesignCanvas({ jpegBytes: 10 * 1024 * 1024 });
    await expect(renderCatalogueBundle(catalogueOf(pages(7)), 'Looks')).resolves.toHaveProperty('pdf.size', 7);
  });
});
