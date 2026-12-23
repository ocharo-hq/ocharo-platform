/** How long a read or a JSON write may take. */
export const RequestTimeoutMs = 30_000;

/** The slowest uplink an upload is still given time to finish on: 256 kbit/s. */
export const SlowestUploadBytesPerSecond = 32 * 1024;

/** How long an upload whose progress is known may go without sending a byte. */
export const StalledUploadMs = 60_000;

/** The time limit of a request that carries `uploadBytes` of file content. */
export const requestTimeoutMs = (uploadBytes = 0): number =>
  RequestTimeoutMs + Math.ceil(uploadBytes / SlowestUploadBytesPerSecond) * 1000;

/** The caller's signal, also aborted once the request passes its time limit. */
export const limitedSignal = (signal?: AbortSignal, uploadBytes = 0): AbortSignal =>
  AbortSignal.any([AbortSignal.timeout(requestTimeoutMs(uploadBytes)), ...(signal ? [signal] : [])]);

/** A signal that ends an upload once no byte leaves for `StalledUploadMs`; the upload reports what it sent. */
export interface StallWatch {
  readonly signal: AbortSignal;
  /** Takes the bytes sent so far; only more of them count as progress. */
  sent(bytes: number): void;
  stop(): void;
}
/** Watches an upload that reports its progress, so its limit follows the uplink it gets and not its size. */
export function watchStalls(signal: AbortSignal): StallWatch {
  const controller = new AbortController();
  const start = () =>
    setTimeout(
      () => controller.abort(new DOMException('The upload stopped sending.', 'TimeoutError')),
      StalledUploadMs,
    );
  let timer = start();
  let most = 0;
  return {
    signal: AbortSignal.any([controller.signal, signal]),
    sent(bytes) {
      if (bytes <= most) return;
      most = bytes;
      clearTimeout(timer);
      timer = start();
    },
    stop: () => clearTimeout(timer),
  };
}

/** The bytes of a multipart body's files and texts, without its boundaries. */
export const formBytes = (body: FormData): number =>
  [...body.values()].reduce((total, value) => total + (typeof value === 'string' ? value.length : value.size), 0);
