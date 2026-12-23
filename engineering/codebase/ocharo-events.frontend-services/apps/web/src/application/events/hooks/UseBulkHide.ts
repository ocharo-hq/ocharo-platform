import { computed, onScopeDispose, shallowRef } from 'vue';
import type { EventCardSlotBase } from '@wod-sdk-beta/fe-events/kit';

import { notifyError, requestConfirmation, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';

import { isOvertaken, type StageChange, type StageWrites } from './UseStageWrites';

/** The stages whose events a bulk Hide asks about first: Ocharo has applied, or is confirmed. */
const committedStages: readonly string[] = ['applied', 'confirmed'];
/** The stage a Hide moves an event to. */
const hiddenStage = 'skipped';

/** Manages the Feed's bulk Hide and the bar that undoes it. */
export function useBulkHide(source: {
  readonly selection: () => readonly EventCardSlotBase[];
  readonly defaultStage: string;
  /** Writes the stages and takes the events saved off the selection; `null` when nothing was tried. */
  readonly apply: (changes: readonly StageChange[]) => Promise<StageWrites | null>;
  /** Writes the stages. */
  readonly save: (changes: readonly StageChange[]) => Promise<StageWrites>;
}) {
  const { t } = useUiLocale();
  /** The writes that would undo the Hide: each event's earlier stage, at the tracking the Hide left. */
  const hidden = shallowRef<readonly StageChange[]>([]);
  /** Counts the bars shown, so each one starts its own timer. */
  const batch = shallowRef(0);
  /** Whether the last undo left events behind. */
  const undoFailed = shallowRef(false);
  /** Whether the bar holds events an undo left behind, and so stays until it is answered. */
  const stays = shallowRef(false);
  /** The writes of each Hide and undo under way, which neither the bar nor a saved stage speaks for yet. */
  const moving = shallowRef<readonly (readonly StageChange[])[]>([]);
  let asking = false;
  let disposed = false;
  onScopeDispose(() => {
    disposed = true;
    if (asking) resolveConfirmation(false);
  });

  const changes = (): StageChange[] =>
    source
      .selection()
      .filter(({ tracking }) => tracking?.stage !== hiddenStage && tracking?.stage !== 'rejected')
      .map(({ event, tracking }) => ({ eventId: event.id, stage: hiddenStage, tracking }));

  const failureText = (count: number) =>
    t(count === 1 ? '{count} event could not be moved back.' : '{count} events could not be moved back.', { count });
  const message = computed(() => {
    const count = hidden.value.length;
    if (undoFailed.value) return failureText(count);
    return t(count === 1 ? '{count} event moved to Skipped' : '{count} events moved to Skipped', { count });
  });

  function show(next: readonly StageChange[], failed: boolean): void {
    batch.value += 1;
    undoFailed.value = failed;
    stays.value ||= failed;
    hidden.value = next;
  }

  /** Holds the events while their stages are written; the answer lets them go. */
  function move(batch: readonly StageChange[]): () => void {
    moving.value = [...moving.value, batch];
    return () => (moving.value = moving.value.filter((other) => other !== batch));
  }

  /** Whether an event's Hide can still be undone, or is being written: its card stays where it is. */
  const holds = (eventId: string): boolean =>
    [hidden.value, ...moving.value].some((batch) => batch.some((change) => change.eventId === eventId));

  async function hide(): Promise<void> {
    if (!changes().length || asking) return;
    if (source.selection().some(({ tracking }) => committedStages.includes(tracking?.stage ?? ''))) {
      asking = true;
      const accepted = await requestConfirmation(
        'The selection holds an event Ocharo applied to or is confirmed at. Move the selected events to Skipped?',
        { title: 'Hide these events?', confirmLabel: 'Hide' },
      );
      asking = false;
      if (!accepted) return;
    }
    const wanted = changes();
    const release = move(wanted);
    try {
      const writes = await source.apply(wanted);
      const moved = wanted.flatMap(({ eventId, tracking }) => {
        const saved = writes?.saved.get(eventId);
        return saved ? [{ eventId, stage: tracking?.stage ?? source.defaultStage, tracking: saved }] : [];
      });
      if (moved.length) show([...(stays.value ? hidden.value : []), ...moved], false);
    } finally {
      release();
    }
  }

  async function undo(): Promise<void> {
    const wanted = hidden.value;
    dismiss();
    if (!wanted.length) return;
    const release = move(wanted);
    try {
      await restore(wanted);
    } finally {
      release();
    }
  }

  async function restore(wanted: readonly StageChange[]): Promise<void> {
    const { failed } = await source.save(wanted);
    const overtaken = [...failed.values()].filter(isOvertaken).length;
    if (overtaken)
      notifyError(
        t(
          overtaken === 1
            ? '{count} event changed after you hid it, so it stays as it is now.'
            : '{count} events changed after you hid them, so they stay as they are now.',
          { count: overtaken },
        ),
        'undo-hide-overtaken',
      );
    const left = wanted.filter(({ eventId }) => failed.has(eventId) && !isOvertaken(failed.get(eventId)!));
    if (!left.length) return;
    // A Hide that landed meanwhile holds the bar, which then takes these too.
    const landed = hidden.value;
    // The failure is told aside when no bar says it: the page was left, or the bar is that Hide's.
    if (disposed || landed.length) notifyError(failureText(left.length), 'undo-hide');
    if (disposed) return;
    stays.value = true;
    show([...left, ...landed], !landed.length);
  }

  function dismiss(): void {
    hidden.value = [];
    stays.value = false;
  }

  return { changes, hidden, batch, message, undoFailed, stays, holds, hide, undo, dismiss };
}
