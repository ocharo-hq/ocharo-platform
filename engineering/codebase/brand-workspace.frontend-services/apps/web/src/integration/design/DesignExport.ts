import { downloadBlob, safeFileName } from '@wod-sdk-beta/fe/foundation/files';
import { createApiClient } from '@wod-sdk-beta/fe/foundation/http';
import { AppErrorType, ResultExtensions, type AppError, type Result } from '@wod-sdk-beta/fe/foundation/results';

import { oversizedEdition, oversizedPage } from '@/domain/design/catalogue/EditionLimits';
import { selectDesignPages } from '@/domain/design/DesignPageSelection';
import {
  isSafeDesignSource,
  type DesignElement,
  type DesignKind,
  type DesignPage,
  type DesignSnapshot,
} from '@/domain/common/models/EditorModels';

import { layoutDesignText } from './DesignTextLayout';

/** Why a design could not be rendered or exported; `message` is the display-safe English source. */
export type DesignExportFailure = AppError;

/** How long one image may take to arrive. @internal */
const ImageTimeoutMs = 30_000;

/** @internal The shared SDK transport; images come only from this origin's protected routes, with its cookies. */
const client = createApiClient({ credentials: 'same-origin', retry: false });

/** @internal A failed export with its display-safe reason. */
function exportFailure(
  message: string,
  type: AppErrorType = AppErrorType.Unavailable,
): Result<never, DesignExportFailure> {
  return ResultExtensions.fail({ type, message });
}

/** Loads only bundled or organization-protected image routes; never remote URLs. */
export async function loadDesignImage(
  src: string,
  signal?: AbortSignal,
): Promise<Result<HTMLImageElement, DesignExportFailure>> {
  if (!isSafeDesignSource(src)) return exportFailure('This image source cannot be exported.', AppErrorType.Validation);
  const timeout = AbortSignal.timeout(ImageTimeoutMs);
  const response = await client.get(src, {
    response: 'blob',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) return exportFailure('An image is unavailable. Sign in and retry the export.');
  const blob = response.value;
  if (!/^image\/(png|jpeg|svg\+xml|webp)/.test(blob.type))
    return exportFailure('Unsupported image in design.', AppErrorType.Validation);
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return ResultExtensions.ok(image);
  } catch {
    return exportFailure('Unsupported image in design.', AppErrorType.Validation);
  } finally {
    URL.revokeObjectURL(url);
  }
}
/** A loader that asks for each image once, however many frames show it. */
export function createDesignImageLoader(signal?: AbortSignal, load = loadDesignImage): typeof loadDesignImage {
  const images = new Map<string, ReturnType<typeof loadDesignImage>>();
  return (src) => {
    let image = images.get(src);
    if (!image) images.set(src, (image = load(src, signal)));
    return image;
  };
}
/** The dots per inch a design's PDF is drawn at: a card is small and seen close. */
export const designDpi = (kind: DesignKind): number => (kind === 'business-card' ? 600 : 240);
/** The pixels per millimetre a page is drawn at, inside the size a browser canvas can hold. */
export const designPageScale = (page: DesignPage, dpi: number): number =>
  Math.min(dpi / 25.4, 8192 / Math.max(page.width, page.height), Math.sqrt(12_000_000 / (page.width * page.height)));
async function drawElement(
  context: CanvasRenderingContext2D,
  element: DesignElement,
  unit: number,
  imageLoader: typeof loadDesignImage,
): Promise<Result<void, DesignExportFailure>> {
  if (element.opacity === 0) return ResultExtensions.ok(undefined);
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
    const loaded = await imageLoader(element.src);
    if (!loaded.ok) {
      context.restore();
      return loaded;
    }
    const image = loaded.value;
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
  return ResultExtensions.ok(undefined);
}
/** Renders the same normalized millimetre geometry used by the editable preview. */
export async function renderDesignPage(
  page: DesignPage,
  dpi = 240,
  imageLoader: typeof loadDesignImage = loadDesignImage,
): Promise<Result<HTMLCanvasElement, DesignExportFailure>> {
  await document.fonts.ready;
  const unit = designPageScale(page, dpi);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(page.width * unit);
  canvas.height = Math.round(page.height * unit);
  const context = canvas.getContext('2d');
  if (!context) return exportFailure('Canvas export is unavailable in this browser.');
  context.fillStyle = page.background;
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (const element of page.elements) {
    const drawn = await drawElement(context, element, unit, imageLoader);
    if (!drawn.ok) {
      releaseCanvas(canvas);
      return drawn;
    }
  }
  return ResultExtensions.ok(canvas);
}
/** @internal Encodes a rendered page; a browser that cannot encode it is a failed export. */
function canvasBlob(
  canvas: HTMLCanvasElement,
  type: string,
  message: string,
): Promise<Result<Blob, DesignExportFailure>> {
  return new Promise((resolve) =>
    canvas.toBlob((value) => resolve(value ? ResultExtensions.ok(value) : exportFailure(message)), type),
  );
}
/** @internal A download's name from a design's title, without its extension. */
const downloadName = (title: string): string => safeFileName(title.trim() || 'Ocharo design', { maxLength: 100 });
/** Downloads the design's editable backup: compact JSON the editor imports again. */
export function downloadDesignBackup(title: string, snapshot: DesignSnapshot): void {
  downloadBlob(
    new Blob([JSON.stringify({ title, snapshot })], { type: 'application/json' }),
    `${downloadName(title)}.ocharo.json`,
  );
}
/** @internal Loads jsPDF once and starts documents with one title; each page keeps its own size. */
async function pdfWriter(title: string, creator: string) {
  const { jsPDF } = await import('jspdf');
  const direction = (page: DesignPage) => (page.width > page.height ? 'landscape' : 'portrait');
  return {
    start(first: DesignPage) {
      const pdf = new jsPDF({
        orientation: direction(first),
        unit: 'mm',
        format: [first.width, first.height],
        compress: true,
      });
      pdf.setProperties({ title, creator });
      return {
        /** Adds one page image; the first fills the page the document opened with. */
        add(page: DesignPage, jpeg: string, isFirst: boolean): void {
          if (!isFirst) pdf.addPage([page.width, page.height], direction(page));
          pdf.addImage(jpeg, 'JPEG', 0, 0, page.width, page.height);
        },
        blob: (): Blob => pdf.output('blob'),
      };
    },
  };
}
/** @internal Frees a canvas's pixels at once; the browser may keep them for long otherwise. */
function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}
/** PDF uses high-resolution page images to retain source scripts and exact image crops. */
export async function exportDesignPdf(
  snapshot: DesignSnapshot,
  title: string,
  progress: (page: number, total: number) => void,
  options: { pageIds?: readonly string[] | undefined; signal?: AbortSignal } = {},
): Promise<Result<void, DesignExportFailure>> {
  const { pageIds, signal } = options;
  const checked = selectDesignPages(snapshot, pageIds);
  const imageLoader = createDesignImageLoader(signal);
  const pdf = (await pdfWriter(title, 'Ocharo Brand Workspace')).start(checked.pages[0]!);
  for (const [index, page] of checked.pages.entries()) {
    signal?.throwIfAborted();
    progress(index + 1, checked.pages.length);
    const rendered = await renderDesignPage(page, designDpi(checked.kind), imageLoader);
    if (!rendered.ok) return rendered;
    pdf.add(page, rendered.value.toDataURL('image/jpeg', 0.96), index === 0);
    releaseCanvas(rendered.value);
  }
  signal?.throwIfAborted();
  const numbers = checked.pages.map((page) => snapshot.pages.findIndex((item) => item.id === page.id) + 1);
  downloadBlob(pdf.blob(), `${downloadName(title)}${pageIds ? `-pages-${numbers.join('-')}` : ''}.pdf`);
  return ResultExtensions.ok(undefined);
}
export async function exportDesignPng(
  page: DesignPage,
  title: string,
  signal?: AbortSignal,
): Promise<Result<void, DesignExportFailure>> {
  const rendered = await renderDesignPage(page, 300, createDesignImageLoader(signal));
  if (!rendered.ok) return rendered;
  const blob = await canvasBlob(rendered.value, 'image/png', 'PNG export failed.');
  releaseCanvas(rendered.value);
  signal?.throwIfAborted();
  if (!blob.ok) return blob;
  downloadBlob(blob.value, `${downloadName(title)}-${downloadName(page.title)}.png`);
  return ResultExtensions.ok(undefined);
}

export interface CatalogueRenderBundle {
  pdf: Blob;
  pages: { id: string; png: Blob; pdf: Blob }[];
}
/** Draws each page once for its PNG, its own PDF and the whole one; stops at a file the server would refuse. */
export async function renderCatalogueBundle(
  snapshot: DesignSnapshot,
  title: string,
  progress: (page: number, total: number) => void,
  signal?: AbortSignal,
): Promise<Result<CatalogueRenderBundle, DesignExportFailure>> {
  const checked = selectDesignPages(snapshot);
  if (checked.kind !== 'catalogue')
    return exportFailure('Only catalogues can become buyer editions.', AppErrorType.Validation);
  const writer = await pdfWriter(title, 'Ocharo Catalogue');
  const full = writer.start(checked.pages[0]!),
    pages: CatalogueRenderBundle['pages'] = [],
    imageLoader = createDesignImageLoader(signal);
  for (const [index, page] of checked.pages.entries()) {
    signal?.throwIfAborted();
    progress(index + 1, checked.pages.length);
    const rendered = await renderDesignPage(page, designDpi(checked.kind), imageLoader);
    if (!rendered.ok) return rendered;
    const canvas = rendered.value;
    try {
      signal?.throwIfAborted();
      const png = await canvasBlob(canvas, 'image/png', 'Unable to render page image.');
      if (!png.ok) return png;
      const jpeg = canvas.toDataURL('image/jpeg', 0.96),
        single = writer.start(page);
      single.add(page, jpeg, true);
      full.add(page, jpeg, index === 0);
      const pdf = single.blob(),
        oversized = oversizedPage(page.title, png.value.size, pdf.size);
      if (oversized) return exportFailure(oversized, AppErrorType.Validation);
      pages.push({ id: page.id, png: png.value, pdf });
    } finally {
      releaseCanvas(canvas);
    }
  }
  const pdf = full.blob(),
    oversized = oversizedEdition(
      pdf.size,
      pages.reduce((total, page) => total + page.png.size + page.pdf.size, 0),
    );
  return oversized ? exportFailure(oversized, AppErrorType.Validation) : ResultExtensions.ok({ pdf, pages });
}
