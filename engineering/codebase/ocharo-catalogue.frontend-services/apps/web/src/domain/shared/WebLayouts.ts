/** Defines how a web catalogue page lays out its products. */
export const WebLayout = {
  /** Refers to one product per row, a large image beside its copy. */
  Spread: 'spread',
  /** Refers to a grid of products with one image each. */
  Grid: 'grid',
  /** Refers to one product per row beside a collage of its images. */
  Collage: 'collage',
} as const;

export type WebLayout = (typeof WebLayout)[keyof typeof WebLayout];

/** Maps each layout to the most images it shows per product. */
export const WebLayoutImageLimits: Readonly<Record<WebLayout, number>> = {
  [WebLayout.Spread]: 3,
  [WebLayout.Grid]: 1,
  [WebLayout.Collage]: 6,
};
