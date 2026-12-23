import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';

type Translate = (source: string, variables?: Record<string, string | number>) => string;

/** Extends `ApiFailure` with the wait the API asks for when an address sent too many requests. */
export const RequestLimitExtensions = {
  /** Describes a 429 with the seconds its `Retry-After` names, when it does; null for any other failure. */
  describe({ status, headers }: ApiFailure, t: Translate): string | null {
    if (status !== 429) return null;
    const wait = Object.entries(headers).find(([name]) => name.toLowerCase() === 'retry-after')?.[1] ?? '';
    return /^[1-9]\d*$/.test(wait)
      ? t('Too many requests. Try again in {seconds} s.', { seconds: wait })
      : t('Too many requests. Wait a moment and try again.');
  },
} as const;
