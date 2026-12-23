import { computed, onScopeDispose, readonly, ref, shallowReadonly, shallowRef, watch } from 'vue';
import type { DesignKind } from '@/domain/common/models/EditorModels';
import {
  isRecovery,
  isRecoveryScope,
  validateRecovery,
  type DesignRecoveryInput,
  type DesignRecoveryRecord,
  type DesignRecoveryScope,
} from '@/domain/design/DesignRecovery';
import { createDesignRecoveryStorage, type DesignRecoveryStorage } from '@/integration/design/DesignRecoveryStorage';
import type { AccessControls } from '../../common/hooks/UseAccess';
import { useWorkKeeper, type KeptOutcome } from '../../common/hooks/UseTypedCopy';
import { handOverTyping } from '../../common/hooks/UseTypingHandover';

/** How long after the last edit the copy is written; one drag or one typed word is written once. */
export const RecoveryDelayMs = 300;

/** @internal What a version holds of a design, to compare. */
const contentOf = (input: DesignRecoveryInput | null): string | null =>
  input && JSON.stringify([input.title, input.snapshot, input.source]);

/**
 * Keeps versions of a kind's unsaved designs in this tab: one per design, each until it is saved or discarded.
 * `restoreCopy` opens a version as a new design; `isKept` tells that what it replaces waits in this tab already.
 */
export function useDesignRecovery(
  access: AccessControls,
  organizationId: string,
  kind: DesignKind,
  current: () => DesignRecoveryInput | null,
  restoreCopy: (value: DesignRecoveryRecord, isKept: boolean) => boolean | Promise<boolean>,
  factory: (scope: DesignRecoveryScope) => DesignRecoveryStorage = createDesignRecoveryStorage,
) {
  const scope: DesignRecoveryScope = { userId: access.session.value?.user?.id ?? '', organizationId, kind };
  const signedIn = () => access.session.value?.authenticated === true && access.session.value.user?.id === scope.userId;
  const authorized = () => signedIn() && !access.invalidated.value;
  const supported = computed(() => isRecoveryScope(scope) && authorized());
  const enabled = ref(false),
    offered = shallowRef<readonly DesignRecoveryRecord[]>([]),
    /** The version of the open design, as it was written last; its next edits are written in its place. */
    own = shallowRef<DesignRecoveryRecord | null>(null),
    hasInvalid = ref(false);
  const status = ref('Off in this tab'),
    error = ref('');
  let storage: DesignRecoveryStorage | undefined,
    /** The design on screen when its version was written or restored last. */
    held: string | null = null,
    restoring = false,
    disposed = false;
  function refresh(): void {
    if (!storage || !supported.value || disposed) return;
    const stored = storage.read();
    const found = stored.filter((version) => isRecovery(version, scope));
    offered.value = found
      .filter(({ token }) => token !== own.value?.token)
      .map((version) => validateRecovery(version, scope));
    hasInvalid.value = found.length < stored.length;
    if (hasInvalid.value)
      error.value = 'This local recovery record is invalid. Discard it or keep working from a saved design.';
  }
  /** Lets go of the open design's version, which is offered from now on. */
  function release(): void {
    own.value = null;
    status.value = enabled.value ? 'Ready to keep unsaved changes in this tab' : 'Off in this tab';
    refresh();
  }
  /** Shows why recovery stopped: a storage failure's reason, or a rejected record's. */
  function fail(cause: unknown): void {
    const message =
      cause instanceof Error
        ? cause.message
        : typeof cause === 'object' && cause !== null && 'message' in cause && typeof cause.message === 'string'
          ? cause.message
          : '';
    error.value = message || 'Tab recovery is unavailable. Download the editable file to keep your changes.';
    status.value = 'Tab recovery needs attention';
  }
  if (supported.value) {
    storage = factory(scope);
    try {
      enabled.value = storage.enabled();
      release();
    } catch (cause) {
      fail(cause);
    }
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Drops the write that waits for a pause, if one does. */
  function stopWaiting(): boolean {
    const isWaiting = timer !== undefined;
    clearTimeout(timer);
    timer = undefined;
    return isWaiting;
  }
  /** Keeps the edits once they pause; `flush` keeps them at once. */
  function captureSoon(): void {
    if (!storage || !enabled.value || !supported.value || disposed) return;
    stopWaiting();
    timer = setTimeout(flush, RecoveryDelayMs);
  }
  /** Writes edits still waiting to be kept: the page is closing, or the open design is about to change. */
  function flush(): void {
    // An expired session still keeps the edits made while it was valid.
    if (stopWaiting() && signedIn()) write();
  }
  function capture(): void {
    stopWaiting();
    if (supported.value) write();
  }
  /** Writes the edits; `isOnce` writes them with recovery switched off too, and leaves it off. */
  function write(isOnce = false): boolean {
    if (!storage || !(enabled.value || isOnce) || restoring || disposed) return false;
    try {
      if (!isOnce && !storage.enabled()) {
        const probed = storage.probe();
        if (!probed.ok) {
          fail(probed.failure);
          return false;
        }
        enabled.value = false;
        release();
        return false;
      }
      const input = current();
      if (!input) {
        if (own.value && forget(own.value.token)) status.value = 'No unsaved edits remain. Tab recovery cleared.';
        return true;
      }
      const record = validateRecovery(
        {
          schemaVersion: 1,
          scope,
          token: own.value?.token ?? crypto.randomUUID(),
          savedAt: new Date().toISOString(),
          ...input,
        },
        scope,
      );
      const written = storage.write(record);
      if (!written.ok) {
        fail(written.failure);
        return false;
      }
      own.value = record;
      held = contentOf(input);
      error.value = '';
      status.value = 'Unsaved changes kept in this tab';
      return true;
    } catch (cause) {
      fail(cause);
      return false;
    }
  }
  /** Removes one version; `false` when the tab still holds it, which is said. */
  function forget(token: string): boolean {
    const removed = storage!.remove(token);
    if (!removed.ok) {
      fail(removed.failure);
      return false;
    }
    if (own.value?.token === token) own.value = null;
    error.value = '';
    refresh();
    return true;
  }
  function enable(): void {
    if (!storage || !supported.value || disposed) return;
    try {
      const set = storage.setEnabled(true);
      if (!set.ok) {
        fail(set.failure);
        return;
      }
      enabled.value = true;
      error.value = '';
      if (!own.value) release();
      capture();
    } catch (cause) {
      fail(cause);
    }
  }
  function disable(): void {
    if (!storage || !supported.value || disposed) return;
    try {
      const set = storage.setEnabled(false);
      if (!set.ok) {
        fail(set.failure);
        return;
      }
      stopWaiting();
      enabled.value = false;
      error.value = '';
      release();
    } catch (cause) {
      fail(cause);
    }
  }
  /** Removes a version that waits, or without a token the open design's own and those nobody can read. */
  function discard(token?: string): void {
    if (!storage || !supported.value || disposed) return;
    try {
      if (token !== undefined) {
        forget(token);
        return;
      }
      stopWaiting();
      const cleared = hasInvalid.value ? storage.removeInvalid() : null;
      if (cleared && !cleared.ok) {
        fail(cleared.failure);
        return;
      }
      if (own.value) forget(own.value.token);
      else {
        error.value = '';
        refresh();
      }
      if (!error.value) status.value = 'Tab recovery removed. The open design is unchanged.';
    } catch (cause) {
      fail(cause);
    }
  }
  /** Opens a version as a new design; unsaved work on screen waits in its place, or is asked about. */
  async function restore(token: string): Promise<void> {
    if (!storage || !supported.value || restoring || disposed) return;
    const candidate = offered.value.find((version) => version.token === token);
    if (!candidate) return;
    handOverTyping();
    const isKept = keep() === 'kept';
    restoring = true;
    try {
      if (!(await restoreCopy(candidate, isKept)) || disposed) return;
      own.value = candidate;
      held = contentOf(current());
      error.value = '';
      status.value = 'Recovered as a new unsaved copy. Save it to keep a server revision.';
      refresh();
    } catch (cause) {
      fail(cause);
    } finally {
      restoring = false;
    }
    capture();
  }
  /** Forgets the open design's version, which the server confirmed. */
  function saved(): void {
    stopWaiting();
    if (!storage || !supported.value || !own.value || disposed) return;
    try {
      if (forget(own.value.token))
        status.value = enabled.value ? 'Saved design confirmed. Tab recovery cleared.' : 'Off in this tab';
    } catch (cause) {
      fail(cause);
    }
  }
  /** Keeps the latest edits of the open design as a version of their own, before another design is opened. */
  function preserve(): void {
    flush();
    if (!storage || !supported.value || disposed || !own.value) return;
    try {
      release();
    } catch (cause) {
      fail(cause);
    }
  }
  /** Writes the latest edits at once, with recovery off too, and says what this tab holds of them. */
  function keep(): KeptOutcome | null {
    stopWaiting();
    const input = current();
    if (!input) return null;
    if (supported.value && write(true)) return 'kept';
    if (!own.value) return 'lost';
    return contentOf(input) === held ? 'kept' : 'partly';
  }
  // The document is replaced when the session ends or the organization changes; what this tab holds outlives that.
  useWorkKeeper({ keep });
  const flushHidden = () => {
    if (document.visibilityState === 'hidden') flushTyped();
  };
  /** Keeps the words of the field being typed in too: the tab may not come back. */
  function flushTyped(): void {
    if (enabled.value) handOverTyping();
    flush();
  }
  watch(() => access.invalidated.value, flush, { flush: 'sync' });
  window.addEventListener('pagehide', flushTyped);
  document.addEventListener('visibilitychange', flushHidden);
  onScopeDispose(() => {
    flush();
    disposed = true;
    window.removeEventListener('pagehide', flushTyped);
    document.removeEventListener('visibilitychange', flushHidden);
  });
  return {
    supported,
    enabled: readonly(enabled),
    /** The versions waiting for an answer, the last kept first; the open design's own is not among them. */
    offered: shallowReadonly(offered),
    /** This tab holds the open design's edits, or something nobody can read. */
    hasOwn: computed(() => own.value !== null || hasInvalid.value),
    status: readonly(status),
    error: readonly(error),
    enable,
    disable,
    discard,
    restore,
    capture,
    captureSoon,
    saved,
    preserve,
    flush,
    /** Turns recovery on and keeps the edits at once; `false` when this tab cannot hold all of them. */
    keepNow: () => {
      enable();
      return keep() === 'kept';
    },
  };
}
export type DesignRecoveryControls = ReturnType<typeof useDesignRecovery>;
