import { computed, shallowRef } from 'vue';
import { useUndoableState } from '@wod-sdk-beta/fe/foundation/history';

import {
  assertSnapshot,
  cloneSnapshot,
  isSameContent,
  type DesignDocument,
  type DesignSnapshot,
} from '../../domain/design/EditorModels';

/** Represents what one save sends and one undo step restores. */
export interface DesignDraft {
  title: string;
  snapshot: DesignSnapshot;
}

/** Defines how one edit is recorded. */
export interface DraftEditOptions {
  /** Merges quick edits of one field into one undo step: the element's id and the field. */
  readonly coalesceKey?: string;
}

/** How many steps Undo keeps. */
export const DraftUndoLimit = 50;
/** How long after an edit one of the same field still joins its undo step (ms). */
export const DraftCoalesceMs = 1_000;

/** Narrows a stored document to the part a draft edits. */
export function draftOf({ title, snapshot }: DesignDocument): DesignDraft {
  return { title, snapshot };
}

/** Manages a catalogue's unsaved title and design as one undoable state, compared with what the server holds. */
export function useCatalogueDraft() {
  const { state, setState, history, canUndo, canRedo } = useUndoableState<DesignDraft | null>(null, {
    limit: DraftUndoLimit,
    coalesceMs: DraftCoalesceMs,
  });
  const saved = shallowRef<DesignDraft | null>(null);
  const settlements = shallowRef(0);

  /** The draft's content now; a settled save changes it without an undo step. */
  const current = computed<DesignDraft | null>(() => {
    void settlements.value;
    return state.value && { ...state.value };
  });
  const snapshot = computed(() => current.value?.snapshot ?? null);
  const title = computed(() => current.value?.title ?? '');
  const dirty = computed(() => !!current.value && !isSameContent(current.value, saved.value));

  /** Opens a document, or nothing, and forgets every undo step. */
  function reset(next: DesignDraft | null): void {
    setState(next && { ...next });
    history.clear();
    saved.value = next;
  }

  /** Compares the draft with newer server content from now on, keeping the draft and its undo steps. */
  function rebase(next: DesignDraft): void {
    saved.value = next;
  }

  /** Takes the content a save sent, refreshed product fields included, as the current step's own. */
  function settle(sent: DesignDraft): void {
    if (history.present) Object.assign(history.present, sent);
    saved.value = sent;
    settlements.value++;
  }

  /** Records the next content as an undo step; answers false when nothing changed, and a refused design throws. */
  function record(next: DesignDraft, { coalesceKey }: DraftEditOptions = {}): boolean {
    const present = history.present;
    if (!present || isSameContent(next, present)) return false;
    if (next.snapshot !== present.snapshot) assertSnapshot(next.snapshot);
    // A save ends a run of merged edits, so Undo always stops at the saved content.
    setState({ ...next }, { coalesceKey: coalesceKey && `${settlements.value}:${coalesceKey}` });
    return true;
  }

  /** Edits a copy of the design and records it. */
  function change(edit: (next: DesignSnapshot) => void, options?: DraftEditOptions): boolean {
    if (!history.present) return false;
    const next = cloneSnapshot(history.present.snapshot);
    edit(next);
    return record({ title: history.present.title, snapshot: next }, options);
  }

  return {
    current,
    snapshot,
    title,
    dirty,
    canUndo,
    canRedo,
    reset,
    rebase,
    settle,
    record,
    change,
    undo: history.undo,
    redo: history.redo,
  };
}

export type CatalogueDraftControls = ReturnType<typeof useCatalogueDraft>;
