import { computed, readonly, ref, type Ref } from 'vue';
import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import type { Result } from '@wod-sdk-beta/fe/foundation/results';
import { MergeExtensions } from '../../domain/catalogue/MergeExtensions';
import { describeFailure, describeRefusal, ProblemReasonExtensions } from '../../integration/catalogue';
import { usePageOwner } from '../common/UseIdentitySession';
import { useChangesRefresh } from '../releases/UseReleaseChanges';
import { useUiLocale } from '../shared/UseUiLocale';
import { useCatalogueStore } from './CatalogueStore';

/** A row of a sheet, saved on its own against its revision. */
export interface RevisionedRow {
  readonly id: string;
  revision: number;
}

/** One field two versions of a row disagree on. */
export interface RowDifference {
  readonly key: string;
}

/** How a sheet reads, saves and compares its rows. */
export interface RevisionedRowsSource<TRow extends RevisionedRow, TDifference extends RowDifference> {
  readAll(): Promise<Result<TRow[], ApiFailure>>;
  /** Reads the one row as it is stored now; `row` supplies what that read does not carry. */
  readOne(row: TRow): Promise<Result<TRow, ApiFailure>>;
  /** Saves a row against its revision and answers it as stored. */
  write(row: TRow): Promise<Result<TRow, ApiFailure>>;
  /** Serializes what the sheet edits. */
  snapshot(row: TRow): string;
  /** Applies the edits made since `base` to the stored row. */
  merge(base: TRow, mine: TRow, theirs: TRow): TRow;
  differences(left: TRow, right: TRow): TDifference[];
  /** Tells why a row cannot be saved as it stands, in interface copy; null when it can. */
  problem?(row: TRow): string | null;
}

/** A row's unsaved edits with the row they started from, and the choice they still wait for. */
export interface RowEdits<TRow, TDifference = unknown> {
  readonly base: TRow;
  readonly row: TRow;
  readonly conflict?: RowConflict<TRow, TDifference> | null;
}

/** The choice a refused save leaves to the operator. */
export interface RowConflict<TRow, TDifference> {
  readonly theirs: TRow;
  /** The edits the stored row left no place for. */
  readonly lost: TDifference[];
}

/** A row on the sheet with its edits and the state of its save. */
export interface RevisionedItem<TRow, TDifference> {
  row: TRow;
  /** The row as last read or saved. */
  base: TRow;
  saving: boolean;
  error: string | null;
  conflict: RowConflict<TRow, TDifference> | null;
}

/** @internal What a row says while the choice between two versions waits. */
const ConflictMessage = 'This row changed elsewhere. Keep your values or take theirs.';

/** Manages a sheet of rows edited in place and saved one by one, with the choice a save refused as stale leaves. */
export function useRevisionedRows<TRow extends RevisionedRow, TDifference extends RowDifference>(
  source: RevisionedRowsSource<TRow, TDifference>,
) {
  type Item = RevisionedItem<TRow, TDifference>;
  const store = useCatalogueStore();
  const { t } = useUiLocale();
  const isOwner = usePageOwner();
  const refreshChanges = useChangesRefresh();
  const rows = ref([]) as Ref<Item[]>;
  const loading = ref(false);
  const loaded = ref(false);
  const loadFailed = ref(false);
  const busy = ref(false);

  const isDirty = (item: Item) => source.snapshot(item.row) !== source.snapshot(item.base);

  /** Shows a stored row, dropping the edits and whatever was said about them. */
  function adopt(item: Item, stored: TRow) {
    item.row = MergeExtensions.copy(stored);
    item.base = MergeExtensions.copy(stored);
    item.error = null;
    item.conflict = null;
  }

  /** Keeps the reason on its row; a run over every row gives one notice at its end instead of one per row. */
  function refuse(item: Item, message: string) {
    item.error = message;
    if (!busy.value) store.fail(message);
    return false;
  }

  /** Puts edits on top of a stored row; false when that row already holds every one of them. */
  function rebase(item: Item, { base, row }: Pick<Item, 'base' | 'row'>, stored: TRow): boolean {
    const mine = MergeExtensions.copy(row);
    const merged = source.merge(base, mine, stored);
    const edited = new Set(source.differences(base, mine).map((difference) => difference.key));
    const lost = source.differences(mine, merged).filter((difference) => edited.has(difference.key));
    item.row = merged;
    item.base = MergeExtensions.copy(stored);
    if (!isDirty(item) && !lost.length) return false;
    item.conflict = { theirs: MergeExtensions.copy(stored), lost };
    return true;
  }

  /** Reads the row a save was refused for and keeps the edits on top of it until the operator chooses. */
  async function compare(item: Item) {
    const current = await source.readOne(item.row);
    if (!current.ok) return refuse(item, t('This row changed elsewhere and could not be read. Save again to compare.'));
    return !rebase(item, item, current.value) || refuse(item, t(ConflictMessage));
  }

  /** Saves one row; false when it was not saved, the row then keeps its edits. */
  async function save(item: Item): Promise<boolean> {
    if (item.saving || item.conflict) return false;
    const problem = source.problem?.(item.row);
    if (problem) return refuse(item, problem);
    item.saving = true;
    item.error = null;
    try {
      const result = await source.write(item.row);
      if (result.ok) {
        adopt(item, result.value);
        // A run over every row reads what is not public yet once, at its end.
        if (!busy.value) void refreshChanges();
        return true;
      }
      if (ProblemReasonExtensions.isStale(result.failure)) return await compare(item);
      return refuse(item, describeRefusal(result.failure, t));
    } finally {
      item.saving = false;
    }
  }

  return {
    rows,
    loading: readonly(loading),
    loaded: readonly(loaded),
    loadFailed: readonly(loadFailed),
    busy: readonly(busy),
    dirtyCount: computed(() => rows.value.filter(isDirty).length),
    isDirty,
    save,
    /** The unsaved edits of every row, as plain data of their own. */
    edits: (): RowEdits<TRow, TDifference>[] =>
      rows.value.filter(isDirty).map(({ base, row, conflict }) => MergeExtensions.copy({ base, row, conflict })),
    /** Whether edits kept from an earlier visit still change their row as it is stored now. */
    changes({ base, row }: RowEdits<TRow, TDifference>): boolean {
      const stored = rows.value.find((item) => item.base.id === base.id)?.base;
      return !!stored && source.snapshot(source.merge(base, row, stored)) !== source.snapshot(stored);
    },
    /** Puts back edits kept from an earlier visit; a row saved since then leaves the choice between both. */
    restore(kept: RowEdits<TRow, TDifference>) {
      const item = rows.value.find((candidate) => candidate.base.id === kept.base.id);
      if (!item) return;
      const isSame = item.base.revision === kept.base.revision;
      rebase(item, kept, item.base);
      if (isSame) item.conflict = kept.conflict ?? null;
      item.error = item.conflict && t(ConflictMessage);
    },
    async load() {
      loading.value = true;
      loadFailed.value = false;
      const result = await source.readAll();
      loading.value = false;
      if (!result.ok) {
        loadFailed.value = true;
        store.fail(describeFailure(result.failure, t));
        return;
      }
      loaded.value = true;
      rows.value = result.value.map((row) => ({
        row: MergeExtensions.copy(row),
        base: MergeExtensions.copy(row),
        saving: false,
        error: null,
        conflict: null,
      }));
    },
    /** Saves the operator's values over the revision they were compared with. */
    async keepMine(item: Item) {
      item.conflict = null;
      item.error = null;
      return isDirty(item) ? save(item) : true;
    },
    takeTheirs(item: Item) {
      if (item.conflict) adopt(item, item.conflict.theirs);
    },
    /** Saves every changed row in turn and names the unsaved ones; null while a run is on, or once its person left. */
    async saveAll(): Promise<{ saved: number; failed: string[] } | null> {
      if (busy.value) return null;
      busy.value = true;
      try {
        let saved = 0;
        const failed: string[] = [];
        for (const item of rows.value.filter((candidate) => isDirty(candidate) && !candidate.saving)) {
          if (!isOwner()) return null;
          if (await save(item)) saved++;
          else failed.push(item.row.id);
        }
        if (saved) void refreshChanges();
        return isOwner() ? { saved, failed } : null;
      } finally {
        busy.value = false;
      }
    },
  };
}

/** Defines the sheet its page and its companions work with. */
export type RevisionedRowsControls<TRow extends RevisionedRow, TDifference extends RowDifference> = ReturnType<
  typeof useRevisionedRows<TRow, TDifference>
>;
