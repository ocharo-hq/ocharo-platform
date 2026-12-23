import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import type { DesignPage, DesignSnapshot } from '@/domain/common/models/EditorModels';
import { EditionLimits, oversizedEdition, oversizedPage } from '@/domain/design/catalogue/EditionLimits';
import { createDesignImageLoader, exportDesignPdf, renderCatalogueBundle } from '@/integration/design/DesignExport';

const MiB = 1024 * 1024;
/** The bytes of each drawn page's PNG, by the page's title. */
let pngBytes: Record<string, number>;
let pdfBytes = 1000;
vi.mock('jspdf', () => ({
  jsPDF: class {
    setProperties = () => {};
    addPage = () => {};
    addImage = () => {};
    output = () => ({ size: pdfBytes, type: 'application/pdf' });
  },
}));
let drawn: string[];
beforeEach(() => {
  pngBytes = {};
  pdfBytes = 1000;
  drawn = [];
  Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: Promise.resolve() } });
  const context = { fillRect: () => {}, fillStyle: '' };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,');
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) =>
    done({ size: pngBytes[drawn.at(-1)!] ?? 1000, type: 'image/png' } as Blob),
  );
});
afterEach(() => vi.restoreAllMocks());
const page = (id: string): DesignPage => ({
  id,
  title: `Page ${id}`,
  width: 210,
  height: 297,
  background: '#ffffff',
  elements: [],
});
const design = (...ids: string[]): DesignSnapshot => ({
  schemaVersion: 1,
  kind: 'catalogue',
  templateId: 'fixture',
  locale: 'en',
  pages: ids.map(page),
});
const render = (snapshot: DesignSnapshot, signal?: AbortSignal) =>
  renderCatalogueBundle(snapshot, 'Season', (index) => drawn.push(snapshot.pages[index - 1]!.title), signal);
const reason = async (answer: ReturnType<typeof render>) => {
  const result = await answer;
  return result.ok ? null : result.failure.message;
};

describe('a buyer edition the server would refuse for its size', () => {
  it('stops at the page that is too large, and names it', async () => {
    pngBytes['Page two'] = 15 * MiB + 1;
    expect(await reason(render(design('one', 'two', 'three')))).toBe(
      'Page “Page two” is 15.5 MB; one page may be 15 MB. Use fewer or smaller photos on it.',
    );
    expect(drawn).toEqual(['Page one', 'Page two']);
  });

  it('is refused as a whole when the pages are too large together', async () => {
    const ids = Array.from({ length: 18 }, (_, index) => `n${index}`);
    for (const id of ids) pngBytes[`Page ${id}`] = 15 * MiB;
    expect(await reason(render(design(...ids)))).toMatch(/^This edition is 270(\.5)? MB; it may be 256 MB\./);
  });

  it('is accepted at exactly the server’s limits', () => {
    expect(EditionLimits).toEqual({ pageBytes: 15 * MiB, pdfBytes: 64 * MiB, totalBytes: 256 * MiB });
    expect(oversizedPage('Cover', 15 * MiB, 15 * MiB)).toBeNull();
    expect(oversizedEdition(64 * MiB, 192 * MiB)).toBeNull();
    expect(oversizedEdition(64 * MiB + 1, 0)).toContain('64 MB');
    expect(oversizedEdition(64 * MiB, 192 * MiB + 1)).toContain('256 MB');
  });
});

describe('drawing pages after the operator left', () => {
  it('stops at the next page and downloads nothing', async () => {
    const leaving = new AbortController(),
      click = vi.spyOn(HTMLAnchorElement.prototype, 'click');
    const seen: number[] = [];
    const progress = (index: number) => {
      seen.push(index);
      if (index === 2) leaving.abort();
    };
    await expect(
      exportDesignPdf(design('one', 'two', 'three'), 'Season', progress, { signal: leaving.signal }),
    ).rejects.toThrow();
    expect(seen).toEqual([1, 2]);
    expect(click).not.toHaveBeenCalled();
  });

  it('asks for a photograph once, however many frames show it', async () => {
    const load = vi.fn().mockResolvedValue(ResultExtensions.ok({} as HTMLImageElement));
    const image = createDesignImageLoader(undefined, load);
    await Promise.all([image('/templates/a.jpg'), image('/templates/a.jpg'), image('/templates/b.jpg')]);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
