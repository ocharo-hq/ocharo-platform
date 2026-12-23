import { onMounted, onScopeDispose, shallowRef, watch } from 'vue';
import type { TrackedEventModel, TrackingModel } from '@wod-sdk-beta/fe-events/contracts';
import { isEventPast, type EventsClient, type EventsFailure } from '@wod-sdk-beta/fe-events/kit';

import { ocharoPursuingStages, type EventStatus } from '@/domain/common/OcharoWorkflow';
import { previousIsoDate, trackingSpecAt } from '@/domain/events/models/Events';

/** The most events one read lists; a team closing more than this closes them a page at a time. */
const pageSize = 50;

/** Manages "Past, not closed" (OE12): the ended events Ocharo was still pursuing, and closing each. */
export function usePastToClose(source: {
  readonly client: () => EventsClient;
  readonly catalog: () => string;
  /** The person's calendar day, `YYYY-MM-DD`. */
  readonly today: () => string;
  /** Runs after each close, with the tracking it saved. */
  readonly closed?: (tracking: TrackingModel) => void;
  /** Whether to read; the list is read when it turns true. */
  readonly active?: () => boolean;
}) {
  const items = shallowRef<readonly TrackedEventModel[]>([]);
  const failure = shallowRef<EventsFailure | null>(null);
  /** The id of the event being closed, `null` while no write is in flight. */
  const writing = shallowRef<string | null>(null);
  const changedNotice = shallowRef(false);
  const count = shallowRef(0);
  let generation = 0;

  function setItems(next: readonly TrackedEventModel[]): void {
    items.value = next;
    count.value = next.length;
  }

  const active = () => source.active?.() ?? true;

  /** Reads the events waiting to be closed; the latest read wins when several overlap. */
  async function reload(): Promise<void> {
    if (!active()) return;
    const run = ++generation;
    const result = await source.client().listTracking(source.catalog(), {
      stages: [...ocharoPursuingStages],
      to: previousIsoDate(source.today()),
      includeUndated: false,
      limit: pageSize,
    });
    if (run !== generation) return;
    if (!result.ok) {
      failure.value = result.failure;
      return;
    }
    failure.value = null;
    setItems(result.value.items.filter((item) => item.tracking && isEventPast(item.event, source.today())));
  }

  /** Moves one event to `stage`, sending the rest of its tracking back as it was read, at the revision read. */
  async function close(item: TrackedEventModel, stage: EventStatus): Promise<void> {
    const tracking = item.tracking;
    if (!tracking || writing.value) return;
    writing.value = item.event.id;
    changedNotice.value = false;
    const result = await source.client().putTracking(source.catalog(), item.event.id, trackingSpecAt(tracking, stage));
    writing.value = null;
    if (result.ok) {
      setItems(items.value.filter((entry) => entry.event.id !== item.event.id));
      source.closed?.(result.value);
      return;
    }
    if (result.failure.reason === 'conflict' || result.failure.reason === 'notFound') {
      changedNotice.value = true;
      await reload();
      return;
    }
    failure.value = result.failure;
  }

  onMounted(reload);
  watch([source.today, source.client, source.catalog, active], () => void reload());
  onScopeDispose(() => {
    generation++;
  });
  return { items, failure, writing, changedNotice, count, reload, close };
}
