import { computed, onScopeDispose, readonly, ref, type MaybeRefOrGetter } from 'vue';

import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import type { Result } from '@wod-sdk-beta/fe/foundation/results';

import { failureMessage, type AccessControls } from '@/application/common/hooks/UseAccess';
import { notifyError } from '@/application/common/hooks/UseFeedback';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import {
  cloneSnapshot,
  type DesignDocument,
  type DesignSnapshot,
  type DesignSummary,
} from '@/domain/common/models/EditorModels';
import { catalogueMetadata, duplicateCatalogue } from '@/domain/design/catalogue/CatalogueDocuments';

import { useDesignList } from './UseDesignList';

/**
 * Owns the commands of the catalogue gallery over its paged list; one command runs at a time, and each opening
 * reads the list again, so a card never acts on a revision an editor has replaced. `cards` holds the cards.
 */
export function useCatalogueGallery(
  access: AccessControls,
  workspace: WorkspaceControls,
  cards: MaybeRefOrGetter<HTMLElement | null>,
) {
  const { t } = useUiLocale();
  const organizationId = workspace.organization.value!.id;
  const controller = new AbortController();
  onScopeDispose(() => controller.abort());
  const list = useDesignList(access, organizationId, 'catalogue', { list: cards, layout: 'grid' });
  const busy = ref(false);
  const locked = computed(() => busy.value || access.busy.value || list.loading.value || !workspace.canEdit.value);
  /** Runs one command; its failure is said once, and `null` tells the caller it did not happen. */
  async function run<T>(command: () => Promise<Result<T, ApiFailure>>): Promise<T | null> {
    const result = await command();
    if (result.ok) return result.value;
    notifyError(failureMessage(result.failure));
    return null;
  }
  async function exclusive<T>(work: () => Promise<T>): Promise<T | null> {
    if (locked.value) return null;
    busy.value = true;
    try {
      return await work();
    } finally {
      busy.value = false;
    }
  }
  const read = (id: string) => run(() => access.api.getDesign(organizationId, id, controller.signal));
  const write = (source: Pick<DesignDocument, 'id' | 'revision'> | null, title: string, snapshot: DesignSnapshot) =>
    access.write(
      (signal) =>
        access.api.saveDesign(
          organizationId,
          source?.id ?? null,
          { kind: 'catalogue', title, snapshot, expectedRevision: source?.revision ?? null },
          signal,
        ),
      controller.signal,
    );

  /** Opens a saved catalogue for its settings; `null` when it could not be read. */
  const open = (id: string): Promise<DesignDocument | null> => exclusive(() => read(id));
  /** Saves settings over `source`, or a new catalogue; `conflict` means a newer revision exists. */
  async function save(
    source: DesignDocument | null,
    title: string,
    snapshot: DesignSnapshot,
  ): Promise<'saved' | 'conflict' | 'failed'> {
    const outcome = await exclusive(async () => {
      const result = await write(source, title, snapshot);
      if (!result.ok) {
        if (result.failure.status === 409) return 'conflict' as const;
        notifyError(failureMessage(result.failure));
        return 'failed' as const;
      }
      await list.loader.refresh();
      return 'saved' as const;
    });
    return outcome ?? 'failed';
  }
  /** Copies a catalogue as an inactive one with an address of its own. */
  const duplicate = (item: DesignSummary) =>
    exclusive(async () => {
      const source = await read(item.id);
      if (!source) return;
      const snapshot = duplicateCatalogue(source.snapshot, crypto.randomUUID().slice(0, 8));
      const title = `${source.title} · ${t('Copy')}`.slice(0, 160);
      if (await run(() => write(null, title, snapshot))) await list.loader.refresh();
    });
  /** Switches a catalogue on or off, over its latest revision. */
  const toggleActive = (item: DesignSummary) =>
    exclusive(async () => {
      const source = await read(item.id);
      if (!source) return;
      const snapshot = cloneSnapshot(source.snapshot);
      snapshot.catalogue = catalogueMetadata(snapshot);
      snapshot.catalogue.slug = source.snapshot.catalogue?.slug ?? unnamedSlug(source.id);
      snapshot.catalogue.isActive = !snapshot.catalogue.isActive;
      if (await run(() => write(source, source.title, snapshot))) await list.loader.refresh();
    });
  /** Takes a catalogue off the gallery; after a refusal the list shows what changed meanwhile. */
  const archive = (item: DesignSummary) =>
    exclusive(async () => {
      const archived = await run(() =>
        access.write(
          (signal) => access.api.archiveDesign(organizationId, item.id, item.revision, signal),
          controller.signal,
        ),
      );
      if (!archived) return list.loader.refresh();
      list.loader.remove(item.id);
      await list.loader.refreshHead();
    });

  return {
    organizationId,
    list,
    busy: readonly(busy),
    locked,
    open,
    save,
    duplicate,
    toggleActive,
    archive,
  };
}

/** The address a catalogue without one starts with. */
export const unnamedSlug = (id: string): string => `catalogue-${id.slice(0, 8)}`;
