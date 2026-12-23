/** Defines an inclusive range a design number stays in. */
export interface NumberBounds {
  readonly min: number;
  readonly max: number;
}

/** Holds the range of a page's width and height, in millimetres. */
export const PageSizeBounds = { min: 10, max: 1000 } as const satisfies NumberBounds;

/** Holds the range of each number an element carries, in millimetres unless the field says otherwise. */
export const ElementBounds = {
  x: { min: -1000, max: 1000 },
  y: { min: -1000, max: 1000 },
  width: { min: 0.1, max: 2000 },
  height: { min: 0.1, max: 2000 },
  fontSize: { min: 0.5, max: 200 },
  // A multiple of the font size.
  lineHeight: { min: 0.5, max: 4 },
  letterSpacing: { min: -5, max: 30 },
  // Percent of the free space beside the image.
  cropX: { min: 0, max: 100 },
  cropY: { min: 0, max: 100 },
  zoom: { min: 1, max: 5 },
  opacity: { min: 0, max: 1 },
  // Degrees.
  rotation: { min: -360, max: 360 },
  radius: { min: 0, max: 1000 },
  borderWidth: { min: 0, max: 20 },
} as const satisfies Record<string, NumberBounds>;

/** Defines the numbers an element carries. */
export type ElementNumber = keyof typeof ElementBounds;

/** Holds how many items, and how many characters, a design may carry. */
export const DesignLimits = {
  Pages: 100,
  PageElements: 300,
  PageProducts: 300,
  PageSourceImages: 6,
  WebPageProducts: 1000,
  ProductRevisions: 1000,
  PriceTierIndex: 49,
  IdLength: 256,
  WebPageIdLength: 100,
  ProductIdLength: 120,
  SlugLength: 100,
  TitleLength: 160,
  LabelLength: 256,
  DescriptionLength: 2000,
  CopyLength: 1000,
  TextLength: 10_000,
} as const;

const Mebibyte = 1024 * 1024;

/** Holds the most bytes a prepared release may carry; the API refuses more. */
export const ReleaseByteLimits = {
  /** Every file together. */
  Total: 256 * Mebibyte,
  /** The whole catalogue's PDF. */
  Document: 64 * Mebibyte,
  /** One page's PNG or PDF. */
  PageFile: 15 * Mebibyte,
} as const;

/** Whether a value is a number inside its range. */
export function isWithinBounds(value: unknown, bounds: NumberBounds): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= bounds.min && value <= bounds.max;
}

/** Reads a typed number; undefined when it is empty, not a number or out of range, so the field keeps its value. */
export function readBoundedNumber(text: string, bounds: NumberBounds): number | undefined {
  const value = text.trim() ? Number(text) : Number.NaN;
  return isWithinBounds(value, bounds) ? value : undefined;
}

/** Whole mebibytes, as an interface names a limit. */
export function toMebibytes(bytes: number): number {
  return Math.round(bytes / Mebibyte);
}
