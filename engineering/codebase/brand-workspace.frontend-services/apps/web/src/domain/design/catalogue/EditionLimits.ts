/** The largest files the server takes for one buyer edition. */
export const EditionLimits = {
  pageBytes: 15 * 1024 * 1024,
  pdfBytes: 64 * 1024 * 1024,
  totalBytes: 256 * 1024 * 1024,
} as const;

/** @internal A size in whole or half megabytes, as the message shows it. */
const megabytes = (bytes: number) => `${Math.ceil((bytes / (1024 * 1024)) * 2) / 2} MB`;

/** Why a rendered page is too large for an edition, naming the page; `null` when both of its files fit. */
export function oversizedPage(title: string, pngBytes: number, pdfBytes: number): string | null {
  const bytes = Math.max(pngBytes, pdfBytes);
  return bytes > EditionLimits.pageBytes
    ? `Page “${title}” is ${megabytes(bytes)}; one page may be ${megabytes(EditionLimits.pageBytes)}. Use fewer or smaller photos on it.`
    : null;
}
/** Why a rendered edition is too large as a whole; `null` when it fits. */
export function oversizedEdition(pdfBytes: number, pageBytes: number): string | null {
  if (pdfBytes > EditionLimits.pdfBytes)
    return `The whole PDF is ${megabytes(pdfBytes)}; it may be ${megabytes(EditionLimits.pdfBytes)}. Deactivate pages or use smaller photos.`;
  return pdfBytes + pageBytes > EditionLimits.totalBytes
    ? `This edition is ${megabytes(pdfBytes + pageBytes)}; it may be ${megabytes(EditionLimits.totalBytes)}. Deactivate pages or use smaller photos.`
    : null;
}
