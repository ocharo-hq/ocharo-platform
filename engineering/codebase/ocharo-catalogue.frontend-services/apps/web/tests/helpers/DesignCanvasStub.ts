import { vi } from 'vitest';

/** Defines what the stubbed canvas answers for every page it draws. */
export interface DesignCanvasStubOptions {
  /** The bytes of a page's PNG. */
  readonly pngBytes?: number;
  /** The bytes of a page's JPEG. */
  readonly jpegBytes?: number;
}

/** A blob that reports a size without holding the bytes, so a release limit is reached cheaply. */
export function sizedBlob(size: number, type = ''): Blob {
  const blob = new Blob(['x'], { type });
  Object.defineProperty(blob, 'size', { value: size });
  return blob;
}

/** Gives happy-dom a drawing canvas, loaded fonts and decodable images; answers the recorded draws. */
export function stubDesignCanvas({ pngBytes = 10, jpegBytes = 9 }: DesignCanvasStubOptions = {}) {
  const drawImage = vi.fn();
  const context = new Proxy(
    { drawImage, measureText: () => ({ width: 1 }) },
    { get: (target, key) => (key in target ? target[key as keyof typeof target] : () => undefined), set: () => true },
  );
  Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: Promise.resolve() } });
  const canvas = HTMLCanvasElement.prototype;
  vi.spyOn(canvas, 'getContext').mockImplementation((() => context) as never);
  vi.spyOn(canvas, 'toBlob').mockImplementation((done) => done(sizedBlob(pngBytes, 'image/png')));
  const jpeg = { length: Math.ceil((jpegBytes * 4) / 3) + 1, indexOf: () => 0 };
  vi.spyOn(canvas, 'toDataURL').mockImplementation((() => jpeg) as never);
  vi.spyOn(HTMLImageElement.prototype, 'decode').mockResolvedValue(undefined);
  return { drawImage };
}
