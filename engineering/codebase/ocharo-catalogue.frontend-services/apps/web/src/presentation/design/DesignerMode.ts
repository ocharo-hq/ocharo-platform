/** Defines which output of a catalogue a designer edits. */
export const DesignerMode = {
  /** Refers to the responsive website. */
  Web: 'web',
  /** Refers to the paged PDF. */
  Pdf: 'pdf',
} as const;

export type DesignerMode = (typeof DesignerMode)[keyof typeof DesignerMode];
