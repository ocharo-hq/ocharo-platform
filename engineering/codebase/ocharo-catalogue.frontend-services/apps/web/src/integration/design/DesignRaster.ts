import type { DesignKind, DesignPage } from '../../domain/design/EditorModels';

const MillimetresPerInch = 25.4;
/** The longest canvas side every supported browser draws (px). */
const MaximumCanvasSide = 8192;
/** The largest canvas a phone keeps in memory (px). */
const MaximumCanvasPixels = 12_000_000;

/** Defines the resolution a page is drawn at, in dots per inch. */
export const RenderResolution = {
  /** Refers to a catalogue page inside a PDF. */
  Catalogue: 240,
  /** Refers to a page downloaded as one image. */
  Image: 300,
  /** Refers to a business card inside a PDF. */
  BusinessCard: 600,
} as const;

export type RenderResolution = (typeof RenderResolution)[keyof typeof RenderResolution];

/** Resolves the resolution a design's PDF pages are drawn at. */
export function pdfResolution(kind: DesignKind): RenderResolution {
  return kind === 'business-card' ? RenderResolution.BusinessCard : RenderResolution.Catalogue;
}

/** Resolves how many pixels draw one millimetre of a page, within the canvas limits. */
export function pageUnit(page: Pick<DesignPage, 'width' | 'height'>, resolution: RenderResolution): number {
  return Math.min(
    resolution / MillimetresPerInch,
    MaximumCanvasSide / Math.max(page.width, page.height),
    Math.sqrt(MaximumCanvasPixels / (page.width * page.height)),
  );
}
