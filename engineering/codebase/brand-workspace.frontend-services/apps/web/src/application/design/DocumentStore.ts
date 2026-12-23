import { requestConfirmation, useErrorToast } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { createSnapshotHistory } from '@wod-sdk-beta/fe/foundation/history';
import { computed, onScopeDispose, readonly, ref, shallowReadonly, shallowRef, watch } from 'vue';
import {
  cloneSnapshot,
  validateSnapshot,
  type DesignDocument,
  type DesignKind,
  type DesignSnapshot,
} from '@/domain/common/models/EditorModels';
import { isSameDesign, keepUnchangedPages } from '@/domain/design/DesignPages';
import { useDesignRecovery } from './hooks/UseDesignRecovery';
import type { DesignRecoverySource } from '@/domain/design/DesignRecovery';
import { failureMessage, type AccessControls } from '../common/hooks/UseAccess';
import { handOverTyping } from '../common/hooks/UseTypingHandover';

/** How many edits can be undone. */
const HistoryLimit = 50;

/** Owns immutable edits, bounded history, and server-confirmed revision saves; `onSaved` follows each saved one. */
export function useDesignDocument(
  access: AccessControls,
  organizationId: string,
  kind: DesignKind,
  onSaved: () => void = () => {},
) {
  const { t } = useUiLocale();
  const history = createSnapshotHistory<DesignSnapshot | null>(null, { limit: HistoryLimit });
  const edits = ref(0);
  onScopeDispose(history.subscribe(() => (edits.value += 1)));
  /** Reads the history through its change counter, so what it returns follows every edit, undo and redo. */
  const tracked = <T>(read: () => T) => computed(() => (void edits.value, read()));
  const snapshot = tracked(() => history.present);
  const title = ref('');
  const record = shallowRef<DesignDocument | null>(null);
  // A confirmed write receipt protects retry identity without replacing the editable projection.
  const receipt = shallowRef<{ id: string; revision: number } | null>(null);
  const error = ref('');
  const status = ref('');
  const loading = ref(false);
  const busy = ref(false);
  /** The design as the server last confirmed it; `null` until a new one is saved. */
  const saved = shallowRef<{ title: string; snapshot: DesignSnapshot } | null>(null);
  const controller = new AbortController();
  let changing = false;
  let recoveryOrigin: DesignRecoverySource | null = null;
  const dirty = computed(
    () =>
      snapshot.value !== null &&
      !(saved.value && title.value === saved.value.title && isSameDesign(snapshot.value, saved.value.snapshot)),
  );
  const recovery = useDesignRecovery(
    access,
    organizationId,
    kind,
    () =>
      snapshot.value && dirty.value
        ? {
            title: title.value,
            snapshot: snapshot.value,
            source: record.value ? { documentId: record.value.id, revision: record.value.revision } : recoveryOrigin,
          }
        : null,
    async (candidate, isKept) => {
      const name = `${candidate.title || 'Untitled design'} · recovered copy`.slice(0, 160);
      if (!(await create(candidate.snapshot, name, isKept))) return false;
      recoveryOrigin = candidate.source;
      return true;
    },
  );
  watch(
    [snapshot, title],
    () => {
      if (!changing) recovery.captureSoon();
    },
    { flush: 'sync' },
  );
  watch(dirty, (value) => access.setDirty(value), { flush: 'sync' });
  // A toast follows each set, so every action clears `error` first and the same failure is said again.
  useErrorToast(error);
  onScopeDispose(() => {
    controller.abort();
    access.setDirty(false);
  });
  /** Says why something done with the open design failed; the same failure is said again. */
  function fail(message: string): void {
    error.value = '';
    error.value = message;
  }
  const rename = (name: string): void => void (title.value = name);
  /** Starts a history at `next`; nothing before it can be undone. */
  function open(next: DesignSnapshot): void {
    history.record(next);
    history.clear();
  }
  /** Takes an edit; one made while this design is being saved stays, and waits for the next save. */
  function replace(next: DesignSnapshot): void {
    if (loading.value || (access.busy.value && !busy.value)) return;
    error.value = '';
    let checked: DesignSnapshot;
    try {
      checked = validateSnapshot(next);
      if (checked.kind !== kind) throw new Error('This file belongs in the other editor.');
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : 'Invalid design edit.';
      return;
    }
    if (snapshot.value) {
      if (isSameDesign(snapshot.value, checked)) return;
      history.record(keepUnchangedPages(snapshot.value, checked));
    } else open(checked);
    status.value = '';
  }
  /** Opens a new design, asking before unsaved changes are lost; `isKept` tells that this tab holds them. */
  async function create(next: DesignSnapshot, name: string, isKept = false): Promise<boolean> {
    if (busy.value || loading.value || access.busy.value) return false;
    if (dirty.value && !isKept && !(await requestConfirmation(t('Discard unsaved changes and create a new design?'))))
      return false;
    const checked = validateSnapshot(next);
    error.value = '';
    if (checked.kind !== kind) {
      error.value = 'This file belongs in the other editor.';
      return false;
    }
    recovery.preserve();
    changing = true;
    recoveryOrigin = null;
    record.value = null;
    receipt.value = null;
    open(checked);
    title.value = name;
    saved.value = null;
    status.value = 'New draft · not saved';
    changing = false;
    recovery.capture();
    return true;
  }
  async function load(id: string): Promise<boolean> {
    if (loading.value || busy.value || access.busy.value) return false;
    if (dirty.value && !(await requestConfirmation(t('Discard unsaved changes and open this saved design?'))))
      return false;
    loading.value = true;
    error.value = '';
    const result = await access.api.getDesign(organizationId, id, controller.signal);
    if (result.ok && result.value.kind === kind) {
      recovery.preserve();
      changing = true;
      recoveryOrigin = null;
      record.value = result.value;
      receipt.value = { id: result.value.id, revision: result.value.revision };
      title.value = result.value.title;
      open(cloneSnapshot(result.value.snapshot));
      saved.value = { title: title.value, snapshot: snapshot.value! };
      status.value = t('Saved revision {revision}', { revision: result.value.revision });
      changing = false;
    } else if (!result.ok) error.value = failureMessage(result.failure);
    else error.value = 'This design belongs in the other editor.';
    loading.value = false;
    return result.ok && result.value.kind === kind;
  }
  async function save(asCopy = false): Promise<void> {
    if (!snapshot.value || busy.value || loading.value || access.busy.value) return;
    error.value = '';
    if (!title.value.trim()) {
      error.value = 'Give your design a name.';
      return;
    }
    recovery.flush();
    busy.value = true;
    status.value = '';
    const sent = snapshot.value;
    const input = {
      kind,
      title: title.value.trim(),
      snapshot: cloneSnapshot(sent),
      expectedRevision: asCopy ? null : (receipt.value?.revision ?? record.value?.revision ?? null),
    };
    try {
      const result = await access.write(
        (signal) =>
          access.api.saveDesign(
            organizationId,
            asCopy ? null : (receipt.value?.id ?? record.value?.id ?? null),
            input,
            signal,
          ),
        controller.signal,
      );
      if (result.ok) {
        receipt.value = { id: result.value.id, revision: result.value.revision };
        status.value = t('Saved revision {revision}', { revision: result.value.revision });
        onSaved();
        const current = await access.api.getDesign(organizationId, result.value.id, controller.signal);
        if (!current.ok) {
          error.value = 'Saved successfully. The current view could not refresh. Your local edits are preserved.';
          return;
        }
        if (current.value.kind !== kind) {
          error.value = 'This design belongs in the other editor.';
          return;
        }
        // Saved again before this read: what was typed stays on this save, so the next one is refused.
        const isOvertaken = current.value.revision > result.value.revision;
        if (isOvertaken) handOverTyping();
        const isEdited = title.value.trim() !== input.title || !isSameDesign(snapshot.value!, sent);
        const server = isOvertaken && isEdited ? result.value : current.value;
        changing = true;
        recoveryOrigin = null;
        record.value = server;
        receipt.value = { id: server.id, revision: server.revision };
        saved.value = settle(server, { title: input.title, snapshot: sent });
        status.value = t('Saved revision {revision}', { revision: server.revision });
        changing = false;
        if (dirty.value) recovery.capture();
        else recovery.saved();
      } else
        error.value =
          result.failure.status === 409
            ? 'A newer revision exists. Your edits are retained. Save a copy, or open the saved design to reload.'
            : failureMessage(result.failure);
    } finally {
      busy.value = false;
    }
  }
  /** Shows what the server saved where nothing changed since it was sent, and names the saved state. */
  function settle(server: DesignDocument, sent: { title: string; snapshot: DesignSnapshot }) {
    if (title.value.trim() === sent.title && sent.title !== server.title) title.value = server.title;
    const local = snapshot.value ?? sent.snapshot;
    const received = keepUnchangedPages(local, server.snapshot);
    // The server answers with what was sent; a difference is shown, and can be undone like any edit.
    if (isSameDesign(local, sent.snapshot) && !isSameDesign(local, received)) history.record(received);
    // Spaces around a name are not saved; the field keeps the one just typed before the next word.
    return { title: title.value.trim() === server.title ? title.value : server.title, snapshot: received };
  }
  const travelHeld = () => busy.value || loading.value || access.busy.value;
  const undo = (): boolean => !travelHeld() && history.undo();
  const redo = (): boolean => !travelHeld() && history.redo();
  return {
    snapshot,
    title: readonly(title),
    record: shallowReadonly(record),
    receipt: shallowReadonly(receipt),
    error: readonly(error),
    status: readonly(status),
    loading: readonly(loading),
    busy: readonly(busy),
    dirty,
    canUndo: tracked(() => history.canUndo),
    canRedo: tracked(() => history.canRedo),
    recovery,
    rename,
    fail,
    replace,
    create,
    load,
    save,
    undo,
    redo,
  };
}
export type DesignDocumentControls = ReturnType<typeof useDesignDocument>;
