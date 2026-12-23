import { computed, onScopeDispose, readonly, ref, shallowRef } from 'vue';
import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import type { Result } from '@wod-sdk-beta/fe/foundation/results';

import type { CatalogueLanguage } from '../../domain/catalogue/CatalogueLanguages';
import { createCatalogue, emptyMetadata } from '../../domain/design/CatalogueDesign';
import type {
  CatalogueMetadata,
  DesignDocument,
  DesignSnapshot,
  DesignSummary,
} from '../../domain/design/EditorModels';
import { ProblemReason, ProblemReasonExtensions } from '../../integration/common/ProblemReasons';
import { designApi } from '../../integration/design/DesignApi';
import { notifyCatalogueSaved, notifyError } from '../common/UseFeedback';
import { useUiLocale } from '../shared/UseUiLocale';
import { describeDesignFailure } from './UseCatalogueDocument';

/** Defines the gallery's writes, each shown as pending on its own control. */
export const GalleryAction = {
  /** Refers to saving a catalogue's settings. */
  Save: 'save',
  /** Refers to copying a catalogue. */
  Duplicate: 'duplicate',
  /** Refers to switching a catalogue on or off. */
  Activate: 'activate',
  /** Refers to taking a catalogue out of the gallery. */
  Remove: 'remove',
  /** Refers to bringing an archived catalogue back. */
  Restore: 'restore',
} as const;

export type GalleryAction = (typeof GalleryAction)[keyof typeof GalleryAction];

/** Represents a catalogue's settings as its form holds them. */
export interface CatalogueSettingsDraft {
  /** The saved catalogue the settings belong to, or `null` for a new one. */
  readonly design: DesignDocument | null;
  readonly name: string;
  readonly locale: CatalogueLanguage;
  readonly metadata: CatalogueMetadata;
}

/** The refusals that say the list shows a catalogue as it no longer is. @internal */
const OutdatedReasons: ReadonlyArray<ProblemReason> = [
  ProblemReason.StaleRevision,
  ProblemReason.Archived,
  ProblemReason.NotArchived,
];

/** Copies plain design data, reactive or not. @internal */
function copyOf<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Copies a design's catalogue metadata; one saved without any reads as the gallery shows it: active, PDF only. */
export function catalogueMetadata(design: Pick<DesignDocument, 'title' | 'snapshot'>): CatalogueMetadata {
  if (design.snapshot.catalogue) return copyOf(design.snapshot.catalogue);
  return { ...emptyMetadata(design.title), isActive: true, outputs: { web: false, pdf: true } };
}

/** Builds the snapshot `draft` saves; a catalogue that gains PDF output starts with a cover page. @internal */
function toSnapshot({ design, name, locale, metadata }: CatalogueSettingsDraft): DesignSnapshot {
  if (!design) return createCatalogue(name, locale, metadata);
  const snapshot = { ...copyOf(design.snapshot), catalogue: copyOf(metadata) };
  if (metadata.outputs.pdf && !snapshot.pages.length)
    snapshot.pages = createCatalogue(name, snapshot.locale, metadata).pages;
  return snapshot;
}

/** Manages the saved catalogues' list and its writes, one at a time; every refusal is reported as a notice. */
export function useCatalogueGallery() {
  const { t } = useUiLocale();
  const controller = new AbortController();
  const listed = shallowRef<DesignSummary[]>([]);
  const archived = ref(false);
  /** The catalogues of the shown view; the archived answer carries both kinds. */
  const documents = computed(() => listed.value.filter((item) => item.archived === archived.value));
  const loading = ref(true);
  const loaded = ref(false);
  const busy = ref(false);
  const pending = shallowRef<{ readonly action: GalleryAction; readonly id: string | null } | null>(null);
  /** The newer catalogue a refused settings save met, until the person chooses between the two. */
  const conflict = shallowRef<DesignDocument | null>(null);
  let generation = 0;
  onScopeDispose(() => controller.abort());

  function report(cause: unknown, fallback?: string): void {
    notifyError(describeDesignFailure(cause, t, fallback));
  }

  /** Reads the list; a failed read keeps the last one. */
  async function load(): Promise<void> {
    const ticket = ++generation;
    loading.value = true;
    const outcome = await designApi.list(controller.signal, archived.value);
    if (ticket !== generation || controller.signal.aborted) return;
    loading.value = false;
    if (!outcome.ok) return report(outcome.failure, 'Unable to load catalogues.');
    listed.value = outcome.value;
    loaded.value = true;
  }

  /** Shows the archived catalogues or the gallery's own, reading the chosen view afresh. */
  async function showArchived(value: boolean): Promise<void> {
    if (busy.value || archived.value === value) return;
    archived.value = value;
    loaded.value = false;
    await load();
  }

  /** Reads one catalogue with its snapshot, or `null` when it is refused or another request runs. */
  async function read(id: string): Promise<DesignDocument | null> {
    if (busy.value) return null;
    busy.value = true;
    try {
      const outcome = await designApi.get(id, controller.signal);
      if (outcome.ok) return outcome.value;
      report(outcome.failure);
      return null;
    } finally {
      busy.value = false;
    }
  }

  /** Sends one write and answers whether it was accepted; a refusal `settle` takes over is not reported. */
  async function write<T>(
    action: GalleryAction,
    id: string | null,
    send: () => Promise<Result<T, ApiFailure>>,
    settle?: (failure: ApiFailure) => Promise<boolean>,
  ): Promise<boolean> {
    if (busy.value) return false;
    busy.value = true;
    pending.value = { action, id };
    const release = () => {
      busy.value = false;
      pending.value = null;
    };
    try {
      const outcome = await send();
      if (outcome.ok) {
        // The controls stay held until the list is read again.
        void load().finally(release);
        return true;
      }
      if (!(await settle?.(outcome.failure))) report(outcome.failure);
      // The list showed a catalogue as it no longer is; read again, it answers the next try.
      if (OutdatedReasons.some((reason) => ProblemReasonExtensions.is(outcome.failure, reason))) void load();
    } catch (cause) {
      // A snapshot the editor model refuses never leaves the browser; it is reported like a refused save.
      report(cause);
    }
    release();
    return false;
  }

  /** Saves a catalogue's settings, creating the catalogue when it is new. */
  function save(draft: CatalogueSettingsDraft): Promise<boolean> {
    const { design, metadata } = draft;
    conflict.value = null;
    return write(
      GalleryAction.Save,
      design?.id ?? null,
      async () => {
        const saved = await designApi.save(design?.id ?? null, draft.name, toSnapshot(draft), design?.revision);
        if (saved.ok && !controller.signal.aborted)
          notifyCatalogueSaved(saved.value, metadata.outputs.web ? 'web' : 'pdf', !design);
        return saved;
      },
      (failure) => meetNewer(failure, design),
    );
  }

  /** Holds the newer catalogue a refused save met; answers false when the refusal is about something else. */
  async function meetNewer(failure: ApiFailure, design: DesignDocument | null): Promise<boolean> {
    if (!design || !ProblemReasonExtensions.isStale(failure)) return false;
    const latest = await designApi.get(design.id, controller.signal);
    if (!latest.ok) return false;
    conflict.value = latest.value;
    return true;
  }

  function duplicate(id: string): Promise<boolean> {
    return write(GalleryAction.Duplicate, id, () => designApi.duplicate(id));
  }

  /** Switches a catalogue on or off from its latest saved revision. */
  function toggleActive(id: string): Promise<boolean> {
    return write(GalleryAction.Activate, id, async () => {
      const detail = await designApi.get(id);
      if (!detail.ok) return detail;
      const metadata = catalogueMetadata(detail.value);
      const snapshot = { ...copyOf(detail.value.snapshot), catalogue: { ...metadata, isActive: !metadata.isActive } };
      return designApi.save(id, detail.value.title, snapshot, detail.value.revision);
    });
  }

  function remove({ id, revision }: Pick<DesignSummary, 'id' | 'revision'>): Promise<boolean> {
    return write(GalleryAction.Remove, id, () => designApi.archive(id, revision));
  }

  /** Brings an archived catalogue back. */
  function restore({ id, revision }: Pick<DesignSummary, 'id' | 'revision'>): Promise<boolean> {
    return write(GalleryAction.Restore, id, () => designApi.restore(id, revision));
  }

  return {
    documents,
    archived: readonly(archived),
    loading: readonly(loading),
    loaded: readonly(loaded),
    busy: readonly(busy),
    conflict: computed(() => conflict.value),
    /** Whether `action` runs now, on the catalogue `id` when given. */
    isPending: (action: GalleryAction, id: string | null = null) =>
      pending.value?.action === action && (id === null || pending.value.id === id),
    load,
    read,
    save,
    duplicate,
    toggleActive,
    remove,
    restore,
    showArchived,
    /** Holds the newer catalogue that edits kept from an earlier visit meet. */
    meetConflict: (latest: DesignDocument) => {
      conflict.value = latest;
    },
    /** Lets go of the newer catalogue, once the person chose or closed the settings. */
    settleConflict: () => {
      conflict.value = null;
    },
  };
}
