import { ReleaseByteLimits, toMebibytes } from '../../domain/design/DesignBounds';
import { selectDesignPages } from '../../domain/design/DesignPageSelection';
import {
  DesignRefusal,
  type DesignElement,
  type DesignPage,
  type DesignSnapshot,
} from '../../domain/design/EditorModels';
import { createDesignImageLoader, type DesignImageLoader } from './DesignImageLoader';
import { pageUnit, pdfResolution, RenderResolution } from './DesignRaster';
import { layoutDesignText } from './DesignTextLayout';

/** Defines how one export runs beside the interface. */
export interface DesignExportOptions {
  /** Stops the work before its next image, element or page. */
  readonly signal?: AbortSignal;
  /** The image loads shared with the page check; the export's own when omitted. */
  readonly images?: DesignImageLoader;
  /** Emits the page being drawn, counted from 1, and how many there are. */
  readonly onPage?: (page: number, total: number) => void;
}

/** Represents the files a prepared release uploads. */
export interface CatalogueRenderBundle {
  pdf: Blob;
  pages: { id: string; png: Blob; pdf: Blob }[];
}

const PdfCreator = 'Ocharo Catalogue';
const PageImageType = 'image/jpeg';
const PageImageQuality = 0.96;
const Base64BytesPerCharacter = 3 / 4;

async function drawElement(
  context: CanvasRenderingContext2D,
  element: DesignElement,
  unit: number,
  images: DesignImageLoader,
): Promise<void> {
  if (element.opacity === 0) return;
  const { x, y, width, height } = element;
  context.save();
  context.translate((x + width / 2) * unit, (y + height / 2) * unit);
  context.rotate(((element.rotation ?? 0) * Math.PI) / 180);
  context.translate((-width * unit) / 2, (-height * unit) / 2);
  context.globalAlpha = element.opacity ?? 1;
  const w = width * unit,
    h = height * unit;
  context.beginPath();
  context.roundRect(0, 0, w, h, Math.min(element.radius ?? 0, width / 2, height / 2) * unit);
  if (element.background || element.type === 'shape') {
    context.fillStyle = element.background ?? element.color ?? '#ffffff';
    context.fill();
  }
  context.clip();
  if (element.type === 'image' && element.src) {
    const image = await images.load(element.src);
    const fit =
      element.fit === 'contain'
        ? Math.min(w / image.width, h / image.height)
        : Math.max(w / image.width, h / image.height);
    const scale = fit * (element.zoom ?? 1);
    const dw = image.width * scale,
      dh = image.height * scale;
    context.drawImage(
      image,
      ((w - dw) * (element.cropX ?? 50)) / 100,
      ((h - dh) * (element.cropY ?? 50)) / 100,
      dw,
      dh,
    );
  } else if (element.type === 'text') {
    context.fillStyle = element.color ?? '#292922';
    const { lines, anchor, baseline, lineHeight } = layoutDesignText(context, element, unit);
    lines.forEach((line, i) => context.fillText(line, anchor, baseline + i * lineHeight));
  }
  if (element.borderColor && element.borderWidth) {
    context.strokeStyle = element.borderColor;
    context.lineWidth = element.borderWidth * unit;
    const inset = (element.borderWidth * unit) / 2;
    context.beginPath();
    context.roundRect(
      inset,
      inset,
      Math.max(0, w - inset * 2),
      Math.max(0, h - inset * 2),
      Math.max(0, (element.radius ?? 0) * unit - inset),
    );
    context.stroke();
  }
  context.restore();
}

/** Draws a page with the editable preview's millimetre geometry and frees its canvas once `use` is done. */
async function withPageCanvas<T>(
  page: DesignPage,
  resolution: RenderResolution,
  { signal, images = createDesignImageLoader(signal) }: DesignExportOptions,
  use: (canvas: HTMLCanvasElement) => Promise<T> | T,
): Promise<T> {
  await document.fonts.ready;
  const unit = pageUnit(page, resolution);
  const canvas = document.createElement('canvas');
  try {
    canvas.width = Math.round(page.width * unit);
    canvas.height = Math.round(page.height * unit);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas export is unavailable in this browser.');
    context.fillStyle = page.background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    for (const element of page.elements) {
      signal?.throwIfAborted();
      await drawElement(context, element, unit, images);
    }
    signal?.throwIfAborted();
    return await use(canvas);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** Draws the pages in order, handing the browser a turn before each so the progress shows and Cancel is heard. */
async function drawPages(
  snapshot: DesignSnapshot,
  options: DesignExportOptions,
  use: (canvas: HTMLCanvasElement, page: DesignPage, index: number) => Promise<void> | void,
): Promise<void> {
  const { signal, onPage, images = createDesignImageLoader(signal) } = options;
  signal?.throwIfAborted();
  images.preload(snapshot.pages);
  for (const [index, page] of snapshot.pages.entries()) {
    onPage?.(index + 1, snapshot.pages.length);
    await new Promise((resolve) => setTimeout(resolve));
    await withPageCanvas(page, pdfResolution(snapshot.kind), { signal, images }, (canvas) => use(canvas, page, index));
  }
}

const orientation = (page: DesignPage) => (page.width > page.height ? 'landscape' : 'portrait');

/** Loads the PDF writer and answers a factory of documents that open on a page. */
async function pdfFactory(title: string) {
  const { jsPDF } = await import('jspdf');
  return (page: DesignPage) => {
    const pdf = new jsPDF({
      orientation: orientation(page),
      unit: 'mm',
      format: [page.width, page.height],
      compress: true,
    });
    pdf.setProperties({ title, creator: PdfCreator });
    return pdf;
  };
}

function toPng(canvas: HTMLCanvasElement, failure: string): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((value) => (value ? resolve(value) : reject(new Error(failure))), 'image/png'),
  );
}

/** Downloads a file under a name, and frees it once the browser has taken it. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Builds a file name from a catalogue's title. */
export function safeFilename(title: string): string {
  return (
    title
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 100) || 'ocharo-design'
  );
}

/** Downloads the chosen pages as one PDF of page images, which keep source scripts and exact image crops. */
export async function exportDesignPdf(
  snapshot: DesignSnapshot,
  title: string,
  options: DesignExportOptions & { readonly pageIds?: ReadonlyArray<string> } = {},
): Promise<void> {
  const { pageIds, signal } = options;
  const checked = selectDesignPages(snapshot, pageIds);
  const createPdf = await pdfFactory(title);
  const pdf = createPdf(checked.pages[0]!);
  await drawPages(checked, options, (canvas, page, index) => {
    if (index) pdf.addPage([page.width, page.height], orientation(page));
    pdf.addImage(canvas.toDataURL(PageImageType, PageImageQuality), 'JPEG', 0, 0, page.width, page.height);
  });
  signal?.throwIfAborted();
  const numbers = checked.pages.map((page) => snapshot.pages.findIndex((item) => item.id === page.id) + 1);
  downloadBlob(pdf.output('blob'), `${safeFilename(title)}${pageIds ? `-pages-${numbers.join('-')}` : ''}.pdf`);
}

/** Downloads one page as a PNG. */
export async function exportDesignPng(
  page: DesignPage,
  title: string,
  options: DesignExportOptions = {},
): Promise<void> {
  const blob = await withPageCanvas(page, RenderResolution.Image, options, (canvas) =>
    toPng(canvas, 'PNG export failed.'),
  );
  options.signal?.throwIfAborted();
  downloadBlob(blob, `${safeFilename(title)}-${safeFilename(page.title)}.png`);
}

/** Tracks a release's size as its pages are drawn, refusing the page that passes a limit of the API. */
function releaseMeter(total: number) {
  let pageBytes = 0;
  const passed = (documentBytes: number): number | undefined => {
    if (documentBytes > ReleaseByteLimits.Document) return ReleaseByteLimits.Document;
    return pageBytes + documentBytes > ReleaseByteLimits.Total ? ReleaseByteLimits.Total : undefined;
  };
  const refusal = (copy: string, page: DesignPage, index: number, limit: number) =>
    new DesignRefusal(copy, { page: index + 1, total, title: page.title, limit: toMebibytes(limit) });
  return {
    /** Adds one page's own files. */
    addPage(page: DesignPage, index: number, files: ReadonlyArray<Blob>): void {
      for (const file of files) {
        if (file.size > ReleaseByteLimits.PageFile)
          throw refusal(
            'Page {page} of {total}, “{title}”, is over the {limit} MB a release page may hold. Use lighter images on it.',
            page,
            index,
            ReleaseByteLimits.PageFile,
          );
        pageBytes += file.size;
      }
    },
    /** Whether the whole PDF would pass a limit at an estimated size. */
    isNearLimit: (documentBytes: number): boolean => passed(documentBytes) !== undefined,
    /** Checks the whole PDF at its measured size, as it stands after a page. */
    checkDocument(page: DesignPage, index: number, documentBytes: number): void {
      const limit = passed(documentBytes);
      if (limit !== undefined)
        throw refusal(
          'Page {page} of {total}, “{title}”, takes the release past its {limit} MB limit. Use fewer pages or lighter images.',
          page,
          index,
          limit,
        );
    },
  };
}

/** Renders a release's files: each page's PNG and PDF, drawn once, and the whole PDF. */
export async function renderCatalogueBundle(
  snapshot: DesignSnapshot,
  title: string,
  options: DesignExportOptions = {},
): Promise<CatalogueRenderBundle> {
  const checked = selectDesignPages(snapshot);
  if (checked.kind !== 'catalogue') throw new Error('Only catalogues can become buyer editions.');
  const createPdf = await pdfFactory(title);
  const full = createPdf(checked.pages[0]!),
    pages: CatalogueRenderBundle['pages'] = [],
    meter = releaseMeter(checked.pages.length);
  let imageBytes = 0;
  await drawPages(checked, options, async (canvas, page, index) => {
    const png = await toPng(canvas, 'Unable to render page image.');
    const jpeg = canvas.toDataURL(PageImageType, PageImageQuality),
      single = createPdf(page);
    single.addImage(jpeg, 'JPEG', 0, 0, page.width, page.height);
    const pdf = single.output('blob');
    if (index) full.addPage([page.width, page.height], orientation(page));
    full.addImage(jpeg, 'JPEG', 0, 0, page.width, page.height);
    meter.addPage(page, index, [png, pdf]);
    imageBytes += Math.floor((jpeg.length - jpeg.indexOf(',') - 1) * Base64BytesPerCharacter);
    // Building the whole PDF is costly, so it is measured only once its page images suggest it is too large.
    if (meter.isNearLimit(imageBytes)) meter.checkDocument(page, index, full.output('blob').size);
    pages.push({ id: page.id, png, pdf });
  });
  options.signal?.throwIfAborted();
  const pdf = full.output('blob');
  meter.checkDocument(checked.pages.at(-1)!, checked.pages.length - 1, pdf.size);
  return { pdf, pages };
}
