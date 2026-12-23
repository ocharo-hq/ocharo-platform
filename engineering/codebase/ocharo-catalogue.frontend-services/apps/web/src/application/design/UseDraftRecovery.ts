import { computed, onMounted, onScopeDispose, shallowRef, watch } from 'vue';
import { downloadJson } from '@wod-sdk-beta/fe/foundation/files';
import { sessionStorageStorageBroker, type StorageBroker } from '@wod-sdk-beta/fe/foundation/storage';

import {
  isSameContent,
  repairSnapshot,
  validateSnapshot,
  type DesignDocument,
  type DesignSnapshot,
} from '../../domain/design/EditorModels';
import { usePersonalStorage } from '../common/UsePersonalStorage';
import { draftOf, type CatalogueDraftControls } from './UseCatalogueDraft';

/** Defines what a recovery copy can still be used for. */
export const RecoveryCondition = {
  /** Refers to a copy that opens as it was left. */
  Intact: 'intact',
  /** Refers to a copy that opens once values out of range are corrected. */
  Repairable: 'repairable',
  /** Refers to a copy that can only be downloaded. */
  Unreadable: 'unreadable',
} as const;

export type RecoveryCondition = (typeof RecoveryCondition)[keyof typeof RecoveryCondition];

/** Represents unsaved edits this browser tab kept from an earlier visit. */
export interface RecoveryOffer {
  readonly title: string;
  readonly condition: RecoveryCondition;
  /** The content to restore, corrected when it had to be; absent from an unreadable copy. */
  readonly snapshot?: DesignSnapshot;
  /** The revision the edits started from; absent from a copy an older app version stored. */
  readonly baseRevision?: number;
  /** The copy exactly as stored. */
  readonly stored: unknown;
}

/** Defines the revisions a draft's copy is measured by; both are absent while no catalogue is open. */
export interface DraftRevisions {
  /** The revision the catalogue is saved at. */
  readonly saved: () => number | undefined;
  /** The revision the draft's edits began from. */
  readonly base: () => number | undefined;
}

/** How long edits gather before the copy is written again (ms). */
export const RecoveryWriteDelayMs = 400;

const RecoveryKeyPrefix = 'design:';
/** @internal Where an earlier app version kept copies in this tab, without saying whose they were. */
const UnownedKeyPrefix = 'ocharo-catalogue-design:';

/** Takes over a copy an earlier app version left in this tab; it belongs to whoever opens the catalogue first. */
function takeUnowned(id: string): unknown {
  const stored = sessionStorageStorageBroker.read<unknown>(`${UnownedKeyPrefix}${id}`);
  sessionStorageStorageBroker.remove(`${UnownedKeyPrefix}${id}`);
  return stored;
}

function readOffer(stored: unknown): RecoveryOffer {
  const copy = (typeof stored === 'object' && stored !== null ? stored : {}) as Record<string, unknown>;
  const offer = {
    title: typeof copy.title === 'string' ? copy.title : '',
    baseRevision: typeof copy.baseRevision === 'number' ? copy.baseRevision : undefined,
    stored,
  };
  try {
    return { ...offer, condition: RecoveryCondition.Intact, snapshot: validateSnapshot(copy.snapshot) };
  } catch {
    const snapshot = repairSnapshot(copy.snapshot);
    return snapshot
      ? { ...offer, condition: RecoveryCondition.Repairable, snapshot }
      : { ...offer, condition: RecoveryCondition.Unreadable };
  }
}

/** Manages a person's recovery copies in this tab: the draft's own, and earlier ones they still decide on. */
export function useDraftRecovery(
  draft: CatalogueDraftControls,
  revisions: DraftRevisions,
  broker: StorageBroker = usePersonalStorage(),
) {
  const offers = shallowRef<ReadonlyArray<RecoveryOffer>>([]);
  let key = '';
  let timer: ReturnType<typeof setTimeout> | undefined;

  /** The newest copy still waiting for a decision. */
  const offer = computed<RecoveryOffer | null>(() => offers.value[0] ?? null);
  /** Whether the catalogue was saved after the offered edits began. */
  const outdated = computed(() => (offer.value?.baseRevision ?? Number.POSITIVE_INFINITY) < (revisions.saved() ?? 0));

  /** Writes the copies now; a clean draft keeps none of its own. */
  function store(): void {
    clearTimeout(timer);
    timer = undefined;
    if (!key) return;
    const own =
      draft.dirty.value && draft.current.value
        ? [{ ...draft.current.value, baseRevision: revisions.base(), savedAtUtc: new Date().toISOString() }]
        : [];
    const copies = [...own, ...offers.value.map((item) => item.stored)];
    // A full store never blocks editing: the broker reports the write as failed and the edit goes on.
    if (copies.length) broker.write(key, copies);
    else broker.remove(key);
  }

  function flush(): void {
    if (timer) store();
  }

  /** Reads the copies of an opened document; reopening the same one drops the draft's own copy with the draft. */
  function open(document: DesignDocument): void {
    const next = `${RecoveryKeyPrefix}${document.id}`;
    if (key !== next) {
      key = next;
      const stored = broker.read<unknown>(key) ?? takeUnowned(document.id);
      offers.value = (Array.isArray(stored) ? stored : stored === null ? [] : [stored])
        .map(readOffer)
        .filter(({ title, snapshot }) => !isSameContent({ title, snapshot }, draftOf(document)));
    }
    store();
  }

  /** Keeps what is stored and lets go of the document. */
  function close(): void {
    flush();
    key = '';
    offers.value = [];
  }

  /** Forgets the offered copy. */
  function dismiss(): void {
    offers.value = offers.value.slice(1);
    store();
  }

  /** Downloads the offered copy as it was stored. */
  function download(): void {
    if (offer.value) downloadJson(offer.value.stored, `${offer.value.title || 'catalogue'}-recovery.json`);
  }

  watch([draft.current, draft.dirty], () => {
    if (draft.dirty.value) timer ??= setTimeout(store, RecoveryWriteDelayMs);
    else store();
  });
  onMounted(() => window.addEventListener('pagehide', flush));
  onScopeDispose(() => {
    window.removeEventListener('pagehide', flush);
    flush();
  });

  return { offer, outdated, open, close, store, dismiss, download };
}

export type DraftRecoveryControls = ReturnType<typeof useDraftRecovery>;
