import { ResultExtensions, type AppError, type Result } from '@wod-sdk-beta/fe/foundation/results';
import type { StorageBroker } from '@wod-sdk-beta/fe/foundation/storage';

import {
  isRecovery,
  isRecoveryScope,
  validateRecovery,
  type DesignRecoveryRecord,
  type DesignRecoveryScope,
} from '@/domain/design/DesignRecovery';

import { createKeptVersions } from '../common/KeptVersions';

/** Why tab recovery could not store, read back or remove; `message` is the display-safe English source. */
export type DesignRecoveryFailure = AppError;

/** The SDK broker contract with tab-local browser storage; never shares mutable recovery between tabs. */
const tabRecoveryBroker: StorageBroker = {
  read<T>(key: string): T | null {
    try {
      const raw = window.sessionStorage.getItem(key);
      return raw === null ? null : (JSON.parse(raw) as T);
    } catch {
      return null;
    }
  },
  write<T>(key: string, value: T): boolean {
    try {
      window.sessionStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false; /* Verified by readback below. */
    }
  },
  remove(key: string): boolean {
    try {
      window.sessionStorage.removeItem(key);
      return true;
    } catch {
      return false; /* Verified by readback below. */
    }
  },
};

/** @internal A failed recovery operation with its display-safe reason. */
function recoveryFailure(message: string): Result<never, DesignRecoveryFailure> {
  return ResultExtensions.fail({ type: 'unavailable', message });
}

/** Keeps the versions of one kind's unsaved designs, written at once and read back; a refused write fails. */
export function createDesignRecoveryStorage(scope: DesignRecoveryScope, broker: StorageBroker = tabRecoveryBroker) {
  const supported = isRecoveryScope(scope);
  const key = `ocharo.design-recovery.v2:${scope.userId}:${scope.organizationId}:${scope.kind}`;
  const versions = createKeptVersions(key, broker);
  const preference = `${key}:enabled`;
  const unsupported = () => recoveryFailure('Local recovery requires an authenticated account and organization.');
  const unavailable = () =>
    recoveryFailure(
      'Tab recovery could not be stored. Browser storage may be full or unavailable. Save your design or download its editable file.',
    );
  function probe(): Result<void, DesignRecoveryFailure> {
    if (!supported) return unsupported();
    const probeKey = `${key}:probe:${crypto.randomUUID()}`,
      token = crypto.randomUUID();
    broker.write(probeKey, token);
    if (broker.read(probeKey) !== token) return unavailable();
    broker.remove(probeKey);
    return broker.read(probeKey) === null ? ResultExtensions.ok(undefined) : unavailable();
  }
  /** Everything kept, the last written first; the caller checks each. */
  function read(): readonly unknown[] {
    return supported ? versions.read() : [];
  }
  function enabled(): boolean {
    if (!supported) return false;
    const value = broker.read<{
      schemaVersion?: number;
      userId?: string;
      organizationId?: string;
      kind?: string;
      enabled?: boolean;
    }>(preference);
    return (
      value?.schemaVersion === 1 &&
      value.userId === scope.userId &&
      value.organizationId === scope.organizationId &&
      value.kind === scope.kind &&
      value.enabled === true
    );
  }
  function setEnabled(value: boolean): Result<void, DesignRecoveryFailure> {
    if (!supported) return unsupported();
    if (value) broker.write(preference, { schemaVersion: 1, ...scope, enabled: true });
    else {
      const probed = probe();
      if (!probed.ok) return probed;
      broker.remove(preference);
    }
    return enabled() === value ? ResultExtensions.ok(undefined) : unavailable();
  }
  /** Writes `record` in the place of the version with its token, or beside the others. */
  function write(record: DesignRecoveryRecord): Result<void, DesignRecoveryFailure> {
    if (!supported) return unsupported();
    return versions.put(validateRecovery(record, scope)) ? ResultExtensions.ok(undefined) : unavailable();
  }
  const removed = (isDone: boolean): Result<void, DesignRecoveryFailure> =>
    isDone
      ? ResultExtensions.ok(undefined)
      : recoveryFailure('The tab recovery could not be removed. Browser storage is unavailable.');
  /** Removes one version; the others stay. */
  const remove = (token: string) => (supported ? removed(versions.remove(token)) : unsupported());
  /** Removes the versions that cannot be read as a design of this scope. */
  function removeInvalid(): Result<void, DesignRecoveryFailure> {
    return supported ? removed(versions.removeWhere((version) => !isRecovery(version, scope))) : unsupported();
  }
  return { read, enabled, setEnabled, write, remove, removeInvalid, probe };
}
export type DesignRecoveryStorage = ReturnType<typeof createDesignRecoveryStorage>;
