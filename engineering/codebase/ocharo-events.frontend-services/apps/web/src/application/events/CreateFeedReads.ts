import { shallowReactive, shallowRef } from 'vue';
import type { TrackedEventModel, TrackingModel, TrackingPage, TrackingQuery } from '@wod-sdk-beta/fe-events/contracts';
import type { EventsClient, EventsResult } from '@wod-sdk-beta/fe-events/kit';

import { isHiddenStage, namesStages } from '@/domain/events/builders/HiddenEvents';

/** One read as it was asked, with what it answered, to ask it again and compare. */
interface Held<Answer> {
  readonly catalog: string;
  readonly query: TrackingQuery;
  answer: Answer;
}

/** What one tracking write came to, by the event written. */
export type TrackingWrites = Map<string, Awaited<EventsResult<TrackingModel>>>;

/** What of a page the cards show: which events, in which order, at which revisions. */
const rowsOf = (page: TrackingPage) =>
  page.items.map((item) => [item.event.id, item.event.revision, item.tracking?.revision ?? null] as const);

/** Creates the client the Feed reads and writes through, which remembers what the Feed shows. */
export function createFeedReads(
  client: EventsClient,
  currentQuery: () => TrackingQuery,
  /** Hears the events of every page the Feed lists. */
  listed?: (items: readonly TrackedEventModel[]) => void,
) {
  let page: Held<ReturnType<typeof rowsOf>> | undefined;
  let counts: Held<string> | undefined;
  let writes: TrackingWrites | null = null;
  /** Whether the last read of the counts shown failed, so none is on its way. */
  const countsFailed = shallowRef(false);
  /** The events the Feed lists, each at its newest tracking, `null` for an untracked one. */
  const listing = shallowReactive(new Map<string, TrackingModel | null>());
  /** Whether the Feed holds its whole list: the last page has answered and no new list is on its way. */
  const isWhole = shallowRef(false);

  const remembering: EventsClient = {
    ...client,
    listTracking: async (catalog, query, signal) => {
      isWhole.value = false;
      const result = await client.listTracking(catalog, query, signal);
      if (!result.ok) return result;
      if (query && !query.cursor) {
        page = { catalog, query, answer: rowsOf(result.value) };
        listing.clear();
      }
      for (const { event, tracking } of result.value.items) listing.set(event.id, tracking ?? null);
      isWhole.value = !result.value.nextCursor && !signal?.aborted;
      listed?.(result.value.items);
      return result;
    },
    getTrackingFacets: async (catalog, query, signal) => {
      const result = await client.getTrackingFacets(catalog, query, signal);
      if (signal?.aborted || !query || JSON.stringify(query) !== JSON.stringify(currentQuery())) return result;
      countsFailed.value = !result.ok;
      if (result.ok) counts = { catalog, query, answer: JSON.stringify(result.value) };
      return result;
    },
    // A write goes on when the page is left, so what it came to is always known.
    putTracking: async (catalog, eventId, spec) => {
      const result = await client.putTracking(catalog, eventId, spec);
      writes?.set(eventId, result);
      if (!result.ok) return result;
      // The card shows this write already, and the next read leaves out an event it hid.
      if (page) {
        const gone = isHiddenStage(result.value.stage) && !namesStages(page.query);
        page.answer = page.answer.flatMap((row) =>
          row[0] !== eventId ? [row] : gone ? [] : [[row[0], row[1], result.value.revision] as const],
        );
      }
      if (listing.has(eventId)) listing.set(eventId, result.value);
      return result;
    },
  };

  /** Whether the Feed lists the event at this tracking, so a write through it is made at the same revision. */
  function lists(eventId: string, tracking: TrackingModel | null): boolean {
    return listing.has(eventId) && (listing.get(eventId)?.revision ?? null) === (tracking?.revision ?? null);
  }

  /** Runs `write`, one at a time, and answers what each tracking write the Feed sent meanwhile came to. */
  async function writesOf(write: () => Promise<unknown>): Promise<TrackingWrites> {
    const sent: TrackingWrites = (writes = new Map());
    try {
      await write();
      return sent;
    } finally {
      writes = null;
    }
  }

  /** Whether the first page or the counts differ from what the Feed holds; a read that fails finds nothing new. */
  async function changed(): Promise<boolean> {
    if (!page) return false;
    // Counts that failed are read again on their own, and the ones held are of an earlier query.
    const held = countsFailed.value ? undefined : counts;
    const [rows, facets] = await Promise.all([
      client.listTracking(page.catalog, page.query),
      held ? client.getTrackingFacets(held.catalog, held.query) : null,
    ]);
    if (rows.ok && JSON.stringify(rowsOf(rows.value)) !== JSON.stringify(page.answer)) return true;
    return facets?.ok === true && JSON.stringify(facets.value) !== held?.answer;
  }

  return { client: remembering, countsFailed, listing, isWhole, lists, writesOf, changed };
}
export type FeedReads = ReturnType<typeof createFeedReads>;
