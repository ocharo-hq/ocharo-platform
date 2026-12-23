import { shallowRef } from 'vue';
import type { TrackingModel } from '@wod-sdk-beta/fe-events/contracts';
import type { EventCardSlotBase } from '@wod-sdk-beta/fe-events/kit';

import { notifyError } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';

import { isOvertaken, type StageChange, type StageWrites } from './UseStageWrites';

/** Manages the Feed's selected events, each with the tracking the page last knew. */
export function useEventSelection(source: {
  readonly canTrack: () => boolean;
  /** Whether a stage write is underway; the selection then stands still. */
  readonly pending: () => boolean;
  readonly save: (changes: readonly StageChange[]) => Promise<StageWrites>;
}) {
  const { t } = useUiLocale();
  const selected = shallowRef<ReadonlyMap<string, EventCardSlotBase>>(new Map());

  function toggle({ event, tracking }: EventCardSlotBase): void {
    if (source.pending()) return;
    const next = new Map(selected.value);
    if (!next.delete(event.id)) next.set(event.id, { event, tracking });
    selected.value = next;
  }

  function clear(): void {
    selected.value = new Map();
  }

  /** Takes the newest tracking of an event, when it is selected. */
  function update(eventId: string, tracking: TrackingModel | null): void {
    const item = selected.value.get(eventId);
    if (item && item.tracking?.revision !== tracking?.revision)
      selected.value = new Map(selected.value).set(eventId, { event: item.event, tracking });
  }

  function report(count: number, one: string, many: string): void {
    if (count) notifyError(t(count === 1 ? one : many, { count }), one);
  }

  /** Writes stages of selected events; those saved, or changed by someone else unseen, leave the selection. */
  async function apply(changes: readonly StageChange[]): Promise<StageWrites | null> {
    if (!source.canTrack() || source.pending() || !changes.length) return null;
    const writes = await source.save(changes);
    const overtaken = new Set([...writes.unseen].filter((id) => isOvertaken(writes.failed.get(id)!)));
    selected.value = new Map([...selected.value].filter(([id]) => !writes.saved.has(id) && !overtaken.has(id)));
    report(
      overtaken.size,
      '{count} selected event changed meanwhile and was left as it is.',
      '{count} selected events changed meanwhile and were left as they are.',
    );
    report(
      writes.unseen.size - overtaken.size,
      '{count} selected event could not be saved. Try again.',
      '{count} selected events could not be saved. Try again.',
    );
    return writes;
  }

  return { selected, toggle, clear, update, apply };
}
