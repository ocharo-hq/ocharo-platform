import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import type { TrackedEventModel, TrackingQuery } from '@wod-sdk-beta/fe-events/contracts';
import type { EventsClient, EventsResult } from '@wod-sdk-beta/fe-events/kit';

/** The events one page of a read asks for; Events serves at most 200. */
const pageSize = 100;
/** The most events one read keeps; a month or a year of showcase events is far below it. */
export const trackedEventCap = 1000;
/** The most pages one read asks for, so a read that keeps few of what it pages through still ends. */
export const trackedPageCap = 20;

/** Represents the events a read kept, and whether a cap left some out. */
export interface TrackedEventsRead {
  readonly items: readonly TrackedEventModel[];
  readonly truncated: boolean;
}

/** Pages the tracking list to its end or a cap; `keep` says whether an item is wanted, `null` ends the read there. */
export async function readTrackedEvents(
  client: EventsClient,
  catalog: string,
  query: TrackingQuery,
  signal: AbortSignal,
  keep: (item: TrackedEventModel) => boolean | null = () => true,
): EventsResult<TrackedEventsRead> {
  const items: TrackedEventModel[] = [];
  let cursor: string | undefined;
  let ended = false;
  let pages = 0;
  do {
    const page = await client.listTracking(
      catalog,
      { ...query, limit: pageSize, ...(cursor ? { cursor } : {}) },
      signal,
    );
    if (!page.ok) return page;
    for (const item of page.value.items) {
      const wanted = keep(item);
      if (wanted === null) {
        ended = true;
        break;
      }
      if (wanted) items.push(item);
    }
    cursor = page.value.nextCursor ?? undefined;
    pages += 1;
  } while (cursor && !ended && !signal.aborted && items.length < trackedEventCap && pages < trackedPageCap);
  const truncated = items.length > trackedEventCap || (!ended && cursor !== undefined);
  return ResultExtensions.ok({ items: items.slice(0, trackedEventCap), truncated });
}
