import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions, type Result } from '@wod-sdk-beta/fe/foundation/results';
import { offsetPaging, type LoadMoreSource } from '@wod-sdk-beta/fe/foundation/virtualization';

import type { ListPage, ListRows } from '@/integration/common/ListRows';

import { failureMessage } from './hooks/UseAccess';
import { notifyError } from './hooks/UseFeedback';

/** Feeds `useLoadMore` from a list the server pages and counts; every failed read is said, the same one twice too. */
export function serverPaging<T>(
  read: (page: ListPage, signal: AbortSignal) => Promise<Result<ListRows<T>, ApiFailure>>,
): LoadMoreSource<T, number, undefined, ApiFailure> {
  return offsetPaging<T>(async ({ offset, limit, signal }) => {
    const page = await read({ limit, offset }, signal);
    if (!page.ok) {
      // Said here and not in `onFailure`, which keeps silent when the same read fails again.
      if (!signal.aborted) notifyError(failureMessage(page.failure));
      return page;
    }
    const { items, total } = page.value;
    return ResultExtensions.ok({ items, ...(total === null ? {} : { total }) });
  });
}
