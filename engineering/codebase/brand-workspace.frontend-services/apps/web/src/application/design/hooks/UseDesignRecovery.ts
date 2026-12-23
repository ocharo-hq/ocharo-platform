import { computed, onScopeDispose, readonly, ref, shallowReadonly, shallowRef, watch } from 'vue';
import type { DesignKind } from '@/domain/common/models/EditorModels';
import {
  isRecoveryScope,
  validateRecovery,
  type DesignRecoveryInput,
  type DesignRecoveryRecord,
  type DesignRecoveryScope,
} from '@/domain/design/DesignRecovery';
import { createDesignRecoveryStorage, type DesignRecoveryStorage } from '@/integration/design/DesignRecoveryStorage';
import type { AccessControls } from '../../common/hooks/UseAccess';
import { useWorkKeeper } from '../../common/hooks/UseTypedCopy';

/** How long after the last edit the copy is written; one drag or one typed word is written once. */
export const RecoveryDelayMs = 300;

/** Opt-in, account-scoped recovery of unsaved input; restoration never overwrites its source document. */
export function useDesignRecovery(
  access: AccessControls,
  organizationId: string,
  kind: DesignKind,
  current: () => DesignRecoveryInput | null,
  restoreCopy: (value: DesignRecoveryRecord) => boolean | Promise<boolean>,
  factory: (scope: DesignRecoveryScope) => DesignRecoveryStorage = createDesignRecoveryStorage,
) {
  const scope: DesignRecoveryScope = { userId: access.session.value?.user?.id ?? '', organizationId, kind };
  const signedIn = () => access.session.value?.authenticated === true && access.session.value.user?.id === scope.userId;
  const authorized = () => signedIn() && !access.invalidated.value;
  const supported = computed(() => isRecoveryScope(scope) && authorized());
  const enabled = ref(false),
    available = shallowRef<DesignRecoveryRecord | null>(null),
    hasStored = ref(false);
  const status = ref('Off in this tab'),
    error = ref('');
  let storage: DesignRecoveryStorage | undefined,
    observed: unknown = null,
    ownedToken: string | null = null,
    pending = false,
    disposed = false;
  function refresh(): void {
    if (!storage || !supported.value || disposed) return;
    observed = storage.read();
    hasStored.value = observed !== null;
    pending = hasStored.value;
    ownedToken = null;
    available.value = null;
    if (observed !== null) available.value = validateRecovery(observed, scope);
    status.value = pending
      ? 'A recovery is waiting in this tab. Restore or discard it before keeping new edits.'
      : enabled.value
        ? 'Ready to keep unsaved changes in this tab'
        : 'Off in this tab';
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
      refresh();
    } catch (cause) {
      fail(cause);
    }
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Keeps the edits once they pause; `flush` keeps them at once. */
  function captureSoon(): void {
    if (!storage || !enabled.value || !supported.value || pending || disposed) return;
    clearTimeout(timer);
    timer = setTimeout(flush, RecoveryDelayMs);
  }
  /** Writes edits still waiting to be kept: the page is closing, or the open design is about to change. */
  function flush(): void {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    // An expired session still keeps the edits made while it was valid.
    if (signedIn()) write();
  }
  function capture(): void {
    clearTimeout(timer);
    timer = undefined;
    if (supported.value) write();
  }
  /** Writes the edits; `isOnce` writes them with recovery switched off too, and leaves it off. */
  function write(isOnce = false): void {
    if (!storage || !(enabled.value || isOnce) || pending || disposed) return;
    try {
      if (!isOnce && !storage.enabled()) {
        const probed = storage.probe();
        if (!probed.ok) {
          fail(probed.failure);
          return;
        }
        enabled.value = false;
        refresh();
        return;
      }
      const input = current();
      if (!input) {
        if (ownedToken) {
          saved(ownedToken);
          if (!hasStored.value) status.value = 'No unsaved edits remain. Tab recovery cleared.';
        }
        return;
      }
      const record = validateRecovery(
        { schemaVersion: 1, scope, token: crypto.randomUUID(), savedAt: new Date().toISOString(), ...input },
        scope,
      );
      const written = storage.write(record, ownedToken);
      if (!written.ok) {
        fail(written.failure);
        return;
      }
      if (!written.value) {
        refresh();
        return;
      }
      ownedToken = record.token;
      observed = record;
      hasStored.value = true;
      error.value = '';
      status.value = 'Unsaved changes kept in this tab';
    } catch (cause) {
      fail(cause);
    }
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
      if (!ownedToken) refresh();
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
      enabled.value = false;
      error.value = '';
      refresh();
    } catch (cause) {
      fail(cause);
    }
  }
  function discard(): void {
    if (!storage || !supported.value || disposed) return;
    flush();
    try {
      // Synchronous comparison and removal share this tab; a newer controller checkpoint stays intact.
      const removed = storage.remove(observed);
      if (!removed.ok) {
        fail(removed.failure);
        return;
      }
      if (!removed.value) {
        refresh();
        return;
      }
      observed = null;
      ownedToken = null;
      pending = false;
      available.value = null;
      hasStored.value = false;
      error.value = '';
      status.value = 'Tab recovery removed. The open design is unchanged.';
    } catch (cause) {
      fail(cause);
    }
  }
  async function restore(): Promise<void> {
    if (!storage || !supported.value || !available.value || disposed) return;
    try {
      if (JSON.stringify(storage.read()) !== JSON.stringify(observed)) {
        refresh();
        return;
      }
      const candidate = validateRecovery(available.value, scope);
      if (!(await restoreCopy(candidate)) || disposed) return;
      ownedToken = candidate.token;
      pending = false;
      available.value = null;
      error.value = '';
      status.value = 'Recovered as a new unsaved copy. Save it to keep a server revision.';
      capture();
    } catch (cause) {
      fail(cause);
    }
  }
  function saved(token: string | null): void {
    if (!storage || !supported.value || !token || disposed) return;
    try {
      const latest = storage.read() as Partial<DesignRecoveryRecord> | null;
      if (latest?.token !== token) {
        refresh();
        return;
      }
      const removed = storage.remove(latest);
      if (!removed.ok) {
        fail(removed.failure);
        return;
      }
      if (!removed.value) {
        refresh();
        return;
      }
      ownedToken = null;
      observed = null;
      pending = false;
      available.value = null;
      hasStored.value = false;
      error.value = '';
      status.value = enabled.value ? 'Saved design confirmed. Tab recovery cleared.' : 'Off in this tab';
    } catch (cause) {
      fail(cause);
    }
  }
  function preserve(): void {
    flush();
    if (!storage || !supported.value || disposed || !ownedToken) return;
    try {
      refresh();
    } catch (cause) {
      fail(cause);
    }
  }
  /** Writes the latest edits at once; `false` when this tab does not hold them now. */
  function keep(isOnce = false): boolean {
    clearTimeout(timer);
    timer = undefined;
    if (supported.value) write(isOnce);
    return ownedToken !== null && !error.value;
  }
  // The document is replaced when the session ends or the organization changes; what this tab holds outlives that.
  useWorkKeeper(() => keep(true));
  const flushHidden = () => {
    if (document.visibilityState === 'hidden') flush();
  };
  watch(() => access.invalidated.value, flush, { flush: 'sync' });
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', flushHidden);
  onScopeDispose(() => {
    flush();
    disposed = true;
    window.removeEventListener('pagehide', flush);
    document.removeEventListener('visibilitychange', flushHidden);
  });
  return {
    supported,
    enabled: readonly(enabled),
    available: shallowReadonly(available),
    hasStored: readonly(hasStored),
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
    /** Turns recovery on and keeps the edits at once; `false` when this tab cannot hold them. */
    keepNow: () => {
      enable();
      return keep();
    },
    /** Keeps the latest edits, then names the copy a save may clear. */
    checkpoint: () => {
      flush();
      return ownedToken;
    },
  };
}
export type DesignRecoveryControls = ReturnType<typeof useDesignRecovery>;
