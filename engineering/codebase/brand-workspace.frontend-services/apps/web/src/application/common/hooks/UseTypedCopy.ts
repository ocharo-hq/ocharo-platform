import { onScopeDispose, shallowReadonly, shallowRef, watch, type ShallowRef } from 'vue';

import { isRecord } from '@/domain/common/WireGuards';
import { createKeptVersions, type KeptVersion } from '@/integration/common/KeptVersions';

import type { AccessControls } from './UseAccess';
import { notifyError } from './UseFeedback';
import { handOverTyping } from './UseTypingHandover';
import { useUiLocale } from './UseUiLocale';

/** One version of what someone typed over a record and had not saved, as this tab keeps it for them. */
export interface TypedCopy<T> extends KeptVersion {
  readonly value: T;
  /** The saved revision it was typed over; `null` for a record that was not saved yet. */
  readonly revision: number | null;
  readonly keptAt: string;
}
/** What the tab holds of unsaved work: all of it, only what it held before the last edits, or nothing. */
export type KeptOutcome = 'kept' | 'partly' | 'lost';

/** What a page keeps, and under which record. */
export interface TypedCopyOptions<T> {
  /** Names the record inside the organization; `null` while none is open. */
  readonly place: () => string | null;
  /** The unsaved work of this moment; `null` when everything is saved. */
  readonly typed: () => Pick<TypedCopy<T>, 'value' | 'revision'> | null;
  /** Puts a kept version on screen, unsaved, over the revision it names. */
  readonly show: (copy: TypedCopy<T>) => void;
  readonly isValue: (value: unknown) => value is T;
}
export interface TypedCopyControls<T> {
  /** The versions waiting for an answer, the last kept first; what is on screen is not among them. */
  readonly offered: Readonly<ShallowRef<readonly TypedCopy<T>[]>>;
  /** Brings a version back on screen; unsaved work that is there waits in its place. */
  restore(token: string): void;
  discard(token: string): void;
  /** Forgets the version on screen: it was saved, or the person agreed to lose it. */
  settle(): void;
}

/** How a page keeps its unsaved work before the document is replaced. */
export interface WorkKeeper {
  /** Keeps it now; `null` when nothing is unsaved. */
  readonly keep: () => KeptOutcome | null;
  /** Forgets what was kept of it, once the person agreed to lose it. */
  readonly settle?: () => void;
}
/** @internal The keepers of the open pages. */
const keepers = new Set<WorkKeeper>();

/** Lets every open page keep its unsaved work, and says what the tab holds of it; work without a keeper is lost. */
export function keepTypedCopies(): KeptOutcome {
  const outcomes = [...keepers].map(({ keep }) => keep()).filter((outcome) => outcome !== null);
  if (!outcomes.length) return 'lost';
  return outcomes.every((outcome) => outcome === outcomes[0]) ? outcomes[0]! : 'partly';
}

/** Forgets what was kept of the work on screen, once the person agreed to lose it. */
export function settleTypedCopies(): void {
  for (const { settle } of keepers) settle?.();
}

/** Has the open page keep its unsaved work before the document is replaced. */
export function useWorkKeeper(keeper: WorkKeeper): void {
  keepers.add(keeper);
  onScopeDispose(() => keepers.delete(keeper));
}

/** @internal Names a person's versions of one record in this tab. */
const copyKey = (person: string, organizationId: string, record: string): string =>
  `ocharo.desk.typed-copy.v2:${person}:${organizationId}:${record}`;

/** Whether this tab kept unsaved work on a record for the signed-in person. */
export function hasTypedCopy(access: AccessControls, organizationId: string, record: string): boolean {
  const person = access.session.value?.user?.id;
  return !!person && createKeptVersions(copyKey(person, organizationId, record)).read().length > 0;
}

/** Keeps every version of a page's unsaved work in this tab, and offers them to the person who typed them. */
export function useTypedCopy<T>(
  access: AccessControls,
  organizationId: string,
  { place, typed, show, isValue }: TypedCopyOptions<T>,
): TypedCopyControls<T> {
  const { t } = useUiLocale();
  const offered = shallowRef<readonly TypedCopy<T>[]>([]);
  /** The kept version whose text is on screen; the next edits are written in its place. */
  let shown: string | null = null;
  const storageKey = (): string | null => {
    const person = access.session.value?.user?.id;
    const record = place();
    return person && record ? copyKey(person, organizationId, record) : null;
  };
  const versions = () => createKeptVersions(storageKey() ?? '');
  const isCopy = (copy: unknown): copy is TypedCopy<T> =>
    isRecord(copy) &&
    typeof copy.token === 'string' &&
    typeof copy.keptAt === 'string' &&
    (copy.revision === null || typeof copy.revision === 'number') &&
    isValue(copy.value);
  const read = () => (storageKey() ? versions().read().filter(isCopy) : []);
  function refresh(): void {
    offered.value = read().filter(({ token }) => token !== shown);
  }
  function keep(): KeptOutcome | null {
    const work = typed();
    if (!work) return null;
    if (!storageKey()) return 'lost';
    const copy: TypedCopy<T> = { ...work, token: shown ?? crypto.randomUUID(), keptAt: new Date().toISOString() };
    if (versions().put(copy)) {
      shown = copy.token;
      return 'kept';
    }
    const earlier = read().find(({ token }) => token === shown);
    if (!earlier) return 'lost';
    return JSON.stringify(earlier.value) === JSON.stringify(work.value) ? 'kept' : 'partly';
  }
  function settle(): void {
    if (shown === null) return;
    versions().remove(shown);
    shown = null;
    refresh();
  }
  watch(
    storageKey,
    () => {
      shown = null;
      refresh();
    },
    { immediate: true },
  );
  useWorkKeeper({ keep, settle });

  return {
    offered: shallowReadonly(offered),
    restore(token) {
      const copy = offered.value.find((version) => version.token === token);
      if (!copy) return;
      handOverTyping();
      const outcome = keep();
      if (outcome !== null && outcome !== 'kept') {
        notifyError(t('This tab cannot keep the text that is on screen. Save it first, then restore the other one.'));
        return;
      }
      shown = token;
      show(copy);
      // What is saved already waits for nothing.
      if (typed()) refresh();
      else settle();
    },
    discard(token) {
      versions().remove(token);
      refresh();
    },
    settle,
  };
}
