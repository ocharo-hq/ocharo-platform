import type { DesignElement, DesignPage } from './EditorModels';

/** Defines how much a finding of the page check weighs. */
export const PreflightSeverity = {
  /** Refers to a finding the export may go past. */
  Warning: 'warning',
  /** Refers to a finding that stops the export. */
  Error: 'error',
} as const;

export type PreflightSeverity = (typeof PreflightSeverity)[keyof typeof PreflightSeverity];

/** Defines what the page check looks for. */
export const PreflightCode = {
  /** Refers to an element that crosses the page's edge. */
  OutsidePage: 'outside-page',
  /** Refers to text its frame cuts. */
  TextOverflow: 'text-overflow',
  /** Refers to an image that is unset or does not load. */
  MissingImage: 'missing-image',
  /** Refers to catalogue text the design's language lacks. */
  MissingTranslation: 'missing-translation',
  /** Refers to a text kept apart from its product. */
  IndependentCopy: 'independent-copy',
} as const;

export type PreflightCode = (typeof PreflightCode)[keyof typeof PreflightCode];

/** Represents one finding of the page check, on one element. */
export interface DesignPreflightIssue {
  pageId: string;
  pageNumber: number;
  pageTitle: string;
  elementId: string;
  elementLabel: string;
  severity: PreflightSeverity;
  code: PreflightCode;
  message: string;
  variables?: Record<string, string | number>;
}
/** Represents what the page check found. */
export interface DesignPreflightReport {
  pageCount: number;
  issues: DesignPreflightIssue[];
}
/** Rotated frames can cross an edge even when their unrotated coordinates fit. */
export function crossesPageEdge(element: DesignElement, page: DesignPage): boolean {
  const angle = ((element.rotation ?? 0) * Math.PI) / 180;
  const width = Math.abs(element.width * Math.cos(angle)) + Math.abs(element.height * Math.sin(angle));
  const height = Math.abs(element.width * Math.sin(angle)) + Math.abs(element.height * Math.cos(angle));
  const x = element.x + element.width / 2,
    y = element.y + element.height / 2;
  const tolerance = 0.05; // Import rounding below 0.05 mm is not a meaningful crop.
  return (
    x - width / 2 < -tolerance ||
    y - height / 2 < -tolerance ||
    x + width / 2 > page.width + tolerance ||
    y + height / 2 > page.height + tolerance
  );
}
