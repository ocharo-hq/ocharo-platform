import { vi } from 'vitest';

/** Stands in for the size observers a paged list asks for; jsdom lays nothing out, so they stay silent. */
export function stubLayout(): void {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
}
