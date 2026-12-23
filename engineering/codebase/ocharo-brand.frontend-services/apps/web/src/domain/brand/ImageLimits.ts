/** The largest picture Brand's API takes. */
export const ImageLimits = { maximumPixels: 20_000_000, maximumSide: 8192 } as const;

const megapixels = ImageLimits.maximumPixels / 1_000_000;

/** The limits as a page names them before an upload. */
export const imageLimitWords = `up to ${megapixels} megapixels and ${ImageLimits.maximumSide} pixels a side`;

/** What the person is told about a picture over either limit. */
export const oversizedImageWords = `That image is over ${megapixels} megapixels or ${ImageLimits.maximumSide} pixels a side. Resize it and upload again; your changes are still kept.`;

/** Whether a picture of this size is over what Brand's API takes. */
export const isOverImageLimits = ({ width, height }: { readonly width: number; readonly height: number }): boolean =>
  width > ImageLimits.maximumSide || height > ImageLimits.maximumSide || width * height > ImageLimits.maximumPixels;
