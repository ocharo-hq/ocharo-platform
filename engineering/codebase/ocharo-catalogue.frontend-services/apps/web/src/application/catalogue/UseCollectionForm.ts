import { computed, readonly, ref, shallowRef } from 'vue';
import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import type { CollectionDetail } from '../../domain/catalogue/CatalogueModels';
import { CollectionExtensions, type CollectionDraft } from '../../domain/catalogue/CollectionExtensions';
import { MergeExtensions } from '../../domain/catalogue/MergeExtensions';
import { catalogueApi, describeRefusal, ProblemReasonExtensions } from '../../integration/catalogue';
import { useChangesRefresh } from '../releases/UseReleaseChanges';
import { useUiLocale } from '../shared/UseUiLocale';
import { useCatalogueStore } from './CatalogueStore';
import type { CollectionsControls } from './UseCollections';

/** Defines the write a newer revision refused. */
export const CollectionWrite = {
  /** Refers to saving the edited collection. */
  Save: 'save',
  /** Refers to deleting the collection. */
  Delete: 'delete',
} as const;

export type CollectionWrite = (typeof CollectionWrite)[keyof typeof CollectionWrite];

/** Represents the choice a refused write leaves to the operator. */
export interface CollectionConflict {
  readonly write: CollectionWrite;
  /** The collection as it was opened. */
  readonly opened: CollectionDraft;
  readonly theirs: CollectionDetail;
}

/** Represents the open form's unsaved edits with the collection they started from. */
export interface CollectionEdits {
  readonly base: CollectionDraft;
  readonly draft: CollectionDraft;
  /** The choice the edits still wait for. */
  readonly conflict?: CollectionConflict | null;
}

/** Manages the open collection: its edits, its writes, and the choice one refused as stale leaves. */
export function useCollectionForm(list: Pick<CollectionsControls, 'collections' | 'adopt' | 'load'>) {
  const store = useCatalogueStore();
  const { t } = useUiLocale();
  const refreshChanges = useChangesRefresh();
  const draft = ref<CollectionDraft | null>(null);
  /** @internal The collection the edits started from. */
  const base = shallowRef<CollectionDraft | null>(null);
  const conflict = shallowRef<CollectionConflict | null>(null);
  const busy = ref(false);
  const dirty = computed(
    () => !!draft.value && !!base.value && CollectionExtensions.differences(base.value, draft.value).length > 0,
  );
  /** What the choice is about: the edits a save carries, or what a delete would take away unseen. */
  const differences = computed(() => {
    const met = conflict.value;
    if (!met || !draft.value) return [];
    const mine = met.write === CollectionWrite.Delete ? met.opened : draft.value;
    return CollectionExtensions.differences(mine, CollectionExtensions.toDraft(met.theirs));
  });

  const storedOf = ({ id }: CollectionDraft) => list.collections.value.find((item) => item.document.id === id);

  function open(collection: CollectionDraft): void {
    draft.value = MergeExtensions.copy(collection);
    base.value = MergeExtensions.copy(collection);
    conflict.value = null;
  }

  function close(): void {
    draft.value = null;
    base.value = null;
    conflict.value = null;
  }

  /** Reads the newer collection a stale write met; null for any other refusal, or when it could not be read. */
  async function readNewer(failure: ApiFailure, { id }: CollectionDraft) {
    if (!id || !ProblemReasonExtensions.isStale(failure)) return null;
    const stored = await catalogueApi.getCollection(id);
    return stored.ok ? stored.value : null;
  }

  /** Puts edits on top of a newer revision and leaves the choice; false when it already holds everything to save. */
  function rebase({ base: opened, draft: mine }: CollectionEdits, theirs: CollectionDetail, write: CollectionWrite) {
    base.value = CollectionExtensions.toDraft(theirs);
    draft.value = CollectionExtensions.merge(opened, mine, base.value);
    if (write === CollectionWrite.Save && !dirty.value) return false;
    conflict.value = { write, opened, theirs };
    return true;
  }

  /** Keeps the edits on top of a newer revision until the operator chooses; any other refusal gives its reason. */
  async function refuse(failure: ApiFailure, write: CollectionWrite): Promise<void> {
    if (!draft.value || !base.value) return;
    const theirs = await readNewer(failure, draft.value);
    if (!theirs) return store.fail(describeRefusal(failure, t));
    const hasChoice = rebase({ base: base.value, draft: draft.value }, theirs, write);
    await list.adopt(theirs);
    if (!hasChoice) return finish(theirs);
    store.fail(t('This collection changed elsewhere. Keep your values or take theirs.'));
  }

  /** Closes the form on the collection a save left stored. */
  async function finish(stored: CollectionDetail): Promise<void> {
    store.succeed(t('Collection “{name}” saved.', { name: stored.document.names.uz }));
    close();
    void refreshChanges();
    await list.adopt(stored);
  }

  async function write(send: (sent: CollectionDraft) => Promise<void>): Promise<void> {
    if (!draft.value || busy.value) return;
    busy.value = true;
    try {
      await send(draft.value);
    } finally {
      busy.value = false;
    }
  }

  /** Saves the open collection over the revision it was edited from, and closes it. */
  function save(): Promise<void> {
    return write(async ({ id, expectedRevision, names, description, productIds, isPublished, sortOrder }) => {
      const saved = await catalogueApi.saveCollection(expectedRevision === null ? null : id, {
        expectedRevision,
        id: id ?? undefined,
        names,
        description,
        productIds,
        isPublished,
        sortOrder,
      });
      return saved.ok ? finish(saved.value) : refuse(saved.failure, CollectionWrite.Save);
    });
  }

  /** Deletes the open collection at the revision it was edited from, and closes it. */
  function remove(): Promise<void> {
    return write(async ({ id, expectedRevision }) => {
      if (!id || expectedRevision === null) return;
      const removed = await catalogueApi.deleteCollection(id, expectedRevision);
      // A collection somebody else deleted first is as gone as this delete would leave it.
      if (!removed.ok && removed.failure.status !== 404) return refuse(removed.failure, CollectionWrite.Delete);
      store.succeed(t('Collection deleted. Its products remain.'));
      close();
      void refreshChanges();
      await list.load();
    });
  }

  return {
    draft,
    busy: readonly(busy),
    dirty,
    conflict: computed(() => conflict.value),
    differences,
    /** Opens a stored collection. */
    edit: (collection: CollectionDetail) => open(CollectionExtensions.toDraft(collection)),
    /** Opens a new collection, placed last. */
    create: () => open(CollectionExtensions.blank(list.collections.value.length)),
    close,
    save,
    remove,
    /** Repeats the refused write over the revision it was compared with. */
    async keepMine(): Promise<void> {
      const met = conflict.value;
      if (!met || busy.value) return;
      conflict.value = null;
      await (met.write === CollectionWrite.Delete ? remove() : save());
    },
    /** Gives up the edits, or the delete, for the stored collection. */
    takeTheirs(): void {
      if (conflict.value) open(CollectionExtensions.toDraft(conflict.value.theirs));
    },
    /** The unsaved edits as plain data of their own, or null when there are none. */
    edits: (): CollectionEdits | null =>
      dirty.value && base.value && draft.value
        ? MergeExtensions.copy({ base: base.value, draft: draft.value, conflict: conflict.value })
        : null,
    /** Whether edits kept from an earlier visit still change their collection; one deleted since then has none. */
    changes(kept: CollectionEdits): boolean {
      if (kept.base.expectedRevision === null)
        return CollectionExtensions.differences(kept.base, kept.draft).length > 0;
      const stored = storedOf(kept.base);
      if (!stored) return false;
      const theirs = CollectionExtensions.toDraft(stored);
      return (
        CollectionExtensions.differences(CollectionExtensions.merge(kept.base, kept.draft, theirs), theirs).length > 0
      );
    },
    /** Opens the form with edits kept from an earlier visit; a collection saved since then leaves the choice. */
    restoreEdits(kept: CollectionEdits): void {
      const stored = storedOf(kept.base);
      if (stored && stored.revision !== kept.base.expectedRevision) {
        rebase(kept, stored, CollectionWrite.Save);
        return;
      }
      open(kept.base);
      draft.value = kept.draft;
      conflict.value = kept.conflict ?? null;
    },
  };
}

/** Defines the form its page and its companions work with. */
export type CollectionFormControls = ReturnType<typeof useCollectionForm>;
