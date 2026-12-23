import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';

type Translate = (source: string, variables?: Record<string, string | number>) => string;

/** Extends `ApiFailure` with the doubt a lost answer leaves: the write may have happened all the same. */
export const LostAnswerExtensions = {
  /** Whether a write's outcome never arrived: the connection broke, or the API failed after it took the write. */
  is({ status }: ApiFailure): boolean {
    return status === 0 || status >= 500;
  },

  /** Adds to a write's `reason` that the history says whether it happened, when its answer was lost. */
  describe(failure: ApiFailure, reason: string, t: Translate): string {
    return LostAnswerExtensions.is(failure) ? `${reason} ${t('Check the history before you try again.')}` : reason;
  },
} as const;
