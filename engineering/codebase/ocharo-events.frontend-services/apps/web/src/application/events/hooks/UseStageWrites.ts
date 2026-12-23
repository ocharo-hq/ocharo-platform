import { shallowRef } from 'vue';
import type { TrackingModel } from '@wod-sdk-beta/fe-events/contracts';
import type { EventsClient, EventsFailure } from '@wod-sdk-beta/fe-events/kit';

import type { FeedReads } from '@/application/events/CreateFeedReads';
import { OcharoEventsCatalog } from '@/domain/common/OcharoWorkflow';
import { trackingSpecAt } from '@/domain/events/models/Events';
import { holdTab } from '@/integration/common/IdentitySession';

/** Defines one event to move to a stage, from the tracking the page last knew. */
export interface StageChange {
  readonly eventId: string;
  readonly stage: string;
  readonly tracking: TrackingModel | null;
}

/** Represents what a run of stage writes came to. */
export interface StageWrites {
  /** The tracking each write saved, by event. */
  readonly saved: ReadonlyMap<string, TrackingModel>;
  /** Why each other write failed, by event. */
  readonly failed: ReadonlyMap<string, EventsFailure>;
  /** The failures made outside the Feed, which shows none of them. */
  readonly unseen: ReadonlySet<string>;
}

/** Whether a write failed because the event is no longer as it was read, so the same write can never land. */
export const isOvertaken = (failure: EventsFailure): boolean =>
  failure.reason === 'conflict' || failure.reason === 'notFound';

/** Manages stage writes of several events, each at the revision the page last knew. */
export function useStageWrites(source: {
  readonly client: EventsClient;
  readonly reads: FeedReads;
  /** Writes through the Feed, whose cards then follow in place. */
  readonly throughFeed: (changes: readonly StageChange[]) => Promise<unknown>;
  /** Runs after a write the Feed did not make landed, or met a newer version. */
  readonly outdated: () => void;
}) {
  const writing = shallowRef(false);
  /** The runs asked for and not ended yet. */
  let queued = 0;
  /** Settles when the last run asked for has ended. */
  let last: Promise<unknown> = Promise.resolve();

  async function run(changes: readonly StageChange[], isOwnTab: () => boolean): Promise<StageWrites> {
    const saved = new Map<string, TrackingModel>();
    const failed = new Map<string, EventsFailure>();
    const unseen = new Set<string>();
    const listed = changes.filter(({ eventId, tracking }) => source.reads.lists(eventId, tracking));
    const sent = await source.reads.writesOf(async () => listed.length && (await source.throughFeed(listed)));
    let outdated = false;
    for (const { eventId, stage, tracking } of changes) {
      if (!isOwnTab()) break;
      const through = sent.get(eventId);
      const result =
        through ?? (await source.client.putTracking(OcharoEventsCatalog, eventId, trackingSpecAt(tracking, stage)));
      if (result.ok) saved.set(eventId, result.value);
      else failed.set(eventId, result.failure);
      if (through) continue;
      if (!result.ok) unseen.add(eventId);
      outdated ||= result.ok || isOvertaken(result.failure);
    }
    // What a run did for a person who has left the tab is reported to nobody.
    if (!isOwnTab()) return { saved: new Map(), failed: new Map(), unseen: new Set() };
    if (outdated) source.outdated();
    return { saved, failed, unseen };
  }

  /** Writes the stages once every run asked for before has ended, so each run hears its own writes alone. */
  function write(changes: readonly StageChange[]): Promise<StageWrites> {
    queued += 1;
    writing.value = true;
    const isOwnTab = holdTab();
    const answer = last
      .then(() => run(changes, isOwnTab))
      .finally(() => {
        queued -= 1;
        writing.value = queued > 0;
      });
    last = answer.catch(() => undefined);
    return answer;
  }

  return { writing, write };
}
