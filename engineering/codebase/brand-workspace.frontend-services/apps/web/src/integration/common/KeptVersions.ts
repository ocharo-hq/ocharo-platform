import { sessionStorageStorageBroker, type StorageBroker } from '@wod-sdk-beta/fe/foundation/storage';

import { isRecord } from '@/domain/common/WireGuards';

/** One version of a text that was typed and not saved. */
export interface KeptVersion {
  /** Names the version for as long as it waits; its next edits are written in its place. */
  readonly token: string;
}

/** Keeps the versions of one thing side by side in this tab; writing or removing one leaves the others alone. */
export function createKeptVersions(key: string, broker: StorageBroker = sessionStorageStorageBroker) {
  /** Reads everything kept, the last written first; the caller checks what it finds. */
  function read(): readonly unknown[] {
    const stored = broker.read<unknown>(key);
    return Array.isArray(stored) ? stored : [];
  }
  /** Replaces the whole list; `false` when the tab holds anything else afterwards. */
  function store(versions: readonly unknown[]): boolean {
    if (versions.length) broker.write(key, versions);
    else broker.remove(key);
    return JSON.stringify(read()) === JSON.stringify(versions);
  }
  const others = (token: string) => read().filter((version) => !isRecord(version) || version.token !== token);
  return {
    read,
    /** Writes a version in its own place, or as a new one; a refused write leaves everything as it was. */
    put: (version: KeptVersion): boolean => store([version, ...others(version.token)]),
    remove: (token: string): boolean => store(others(token)),
    /** Removes what `isBroken` finds, and nothing else. */
    removeWhere: (isBroken: (version: unknown) => boolean): boolean =>
      store(read().filter((version) => !isBroken(version))),
  };
}
export type KeptVersions = ReturnType<typeof createKeptVersions>;
