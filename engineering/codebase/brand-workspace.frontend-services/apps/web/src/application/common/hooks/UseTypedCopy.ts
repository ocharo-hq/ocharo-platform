import { onScopeDispose, shallowReadonly, shallowRef, watch, type ShallowRef } from 'vue';

import { sessionStorageStorageBroker, type StorageBroker } from '@wod-sdk-beta/fe/foundation/storage';

import { isRecord } from '@/domain/common/WireGuards';

import type { AccessControls } from './UseAccess';

/** What someone typed and had not saved when the session ended or the organization changed. */
export interface TypedCopy<T> {
  readonly value: T;
  /** The saved revision it was typed over; `null` for a record that was not saved yet. */
  readonly revision: number | null;
}
/** What a page keeps, and under which record. */
export interface TypedCopyOptions<T> {
  /** Names the record inside the organization; `null` while none is open. */
  readonly place: () => string | null;
  /** The unsaved work of this moment; `null` when everything is saved. */
  readonly typed: () => TypedCopy<T> | null;
  readonly isValue: (value: unknown) => value is T;
  readonly broker?: StorageBroker;
}
export interface TypedCopyControls<T> {
  /** The copy kept for the open record; it stays until it is taken or discarded. */
  readonly offered: Readonly<ShallowRef<TypedCopy<T> | null>>;
  /** Hands the copy over and forgets it. */
  take(): TypedCopy<T> | null;
  discard(): void;
}

/** @internal What the open pages keep; each entry answers whether it stored something. */
const keepers = new Set<() => boolean>();

/** Lets every open page keep its unsaved work; `false` means that nothing was kept. */
export const keepTypedCopies = (): boolean => [...keepers].map((keep) => keep()).some(Boolean);

/** Asks the open page to keep its unsaved work before the document is replaced; `keep` answers whether it did. */
export function useWorkKeeper(keep: () => boolean): void {
  keepers.add(keep);
  onScopeDispose(() => keepers.delete(keep));
}

/** @internal Names a person's copy of one record in this tab. */
const copyKey = (person: string, organizationId: string, record: string): string =>
  `ocharo.desk.typed-copy.v1:${person}:${organizationId}:${record}`;

/** Whether this tab kept unsaved work on a record for the signed-in person. */
export function hasTypedCopy(access: AccessControls, organizationId: string, record: string): boolean {
  const person = access.session.value?.user?.id;
  return !!person && sessionStorageStorageBroker.read<unknown>(copyKey(person, organizationId, record)) !== null;
}

/** Keeps a page's unsaved work in this tab, under its person and organization, and offers it only to them. */
export function useTypedCopy<T>(
  access: AccessControls,
  organizationId: string,
  { place, typed, isValue, broker = sessionStorageStorageBroker }: TypedCopyOptions<T>,
): TypedCopyControls<T> {
  const offered = shallowRef<TypedCopy<T> | null>(null);
  const storageKey = (): string | null => {
    const person = access.session.value?.user?.id;
    const record = place();
    return person && record ? copyKey(person, organizationId, record) : null;
  };
  const isCopy = (copy: unknown): copy is TypedCopy<T> =>
    isRecord(copy) && (copy.revision === null || typeof copy.revision === 'number') && isValue(copy.value);
  function read(key: string | null): void {
    const copy = key ? broker.read<unknown>(key) : null;
    offered.value = isCopy(copy) ? copy : null;
  }
  function keep(): boolean {
    const key = storageKey();
    const copy = typed();
    return key !== null && copy !== null && broker.write(key, copy);
  }
  watch(storageKey, read, { immediate: true });
  useWorkKeeper(keep);

  function discard(): void {
    const key = storageKey();
    if (key) broker.remove(key);
    offered.value = null;
  }
  return {
    offered: shallowReadonly(offered),
    take() {
      const copy = offered.value;
      discard();
      return copy;
    },
    discard,
  };
}
