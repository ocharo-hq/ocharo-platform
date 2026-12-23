import type { ApiFailure, ApiResponseValue } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions, type Result } from '@wod-sdk-beta/fe/foundation/results';

/** Which rows of a list one request asks for. */
export interface ListPage {
  readonly limit: number;
  readonly offset: number;
}

/** One page of a list, and the size of the whole list; `null` when the answer names none. */
export interface ListRows<T> {
  readonly items: T[];
  readonly total: number | null;
}

/** Pairs a page with the whole list's size, which the server sends in a header. */
export function withTotal<T>(answer: Result<ApiResponseValue<T[]>, ApiFailure>): Result<ListRows<T>, ApiFailure> {
  if (!answer.ok) return answer;
  const total = answer.value.headers['x-total-count'] ?? '';
  return ResultExtensions.ok({ items: answer.value.value, total: /^\d+$/.test(total) ? Number(total) : null });
}
