import type { ComputedRef } from 'vue';

import type { CatalogueLanguage } from '../../domain/catalogue/CatalogueLanguages';
import type { NamedMetadata } from '../../domain/design/CatalogueMetadataExtensions';
import type { DesignDocument } from '../../domain/design/EditorModels';
import { useRecoveryCopy } from '../common/UseRecoveryCopy';

/** Represents the settings dialog's unsaved edits with what they started from. */
export interface GallerySettingsEdits {
  /** The saved catalogue the settings belong to, or `null` for a new one. */
  readonly id: string | null;
  /** The revision `base` was read at; `null` for a new catalogue. */
  readonly revision: number | null;
  readonly base: NamedMetadata;
  readonly form: NamedMetadata;
  readonly locale: CatalogueLanguage;
  /** Whether the edits still wait for the choice a refused save left. */
  readonly isConflicted: boolean;
}

/** Defines the settings dialog a kept copy comes from and goes back to. */
export interface GalleryRecoverySource {
  /** The unsaved edits of this moment as plain data of their own; null when there are none. */
  readonly edits: () => GallerySettingsEdits | null;
  /** Reads a saved catalogue, or `null` when it is refused. */
  readonly read: (id: string) => Promise<DesignDocument | null>;
  /** Opens the dialog with the edits, over the catalogue as it is saved now. */
  readonly restore: (kept: GallerySettingsEdits, design: DesignDocument | null) => void;
}

/** Represents the dialog's kept copy: the offer, and the two answers to it. */
export interface GalleryRecoveryControls {
  readonly offered: ComputedRef<GallerySettingsEdits | null>;
  /** Reads the kept copy, and keeps the dialog's edits from now on. */
  open(): void;
  /** Puts the edits back; a catalogue that cannot be read now leaves the offer standing. */
  restore(): Promise<void>;
  discard(): void;
}

/** A stored value as kept edits, or null when it is not their shape. */
function readEdits(stored: unknown): GallerySettingsEdits | null {
  const copy = stored as Partial<GallerySettingsEdits> | null;
  const isNamed = (value: NamedMetadata | undefined) =>
    typeof value?.name === 'string' && typeof value.metadata?.outputs === 'object';
  return copy && typeof copy.locale === 'string' && isNamed(copy.base) && isNamed(copy.form)
    ? (copy as GallerySettingsEdits)
    : null;
}

/** Manages this tab's copy of the gallery settings dialog's unsaved edits. */
export function useGalleryRecovery(source: GalleryRecoverySource): GalleryRecoveryControls {
  let design: DesignDocument | null = null;
  const copy = useRecoveryCopy<GallerySettingsEdits>({
    edits: source.edits,
    read: readEdits,
    restore: (kept) => source.restore(kept, design),
  });
  return {
    offered: copy.offered,
    open: () => copy.open('gallery'),
    async restore() {
      const kept = copy.offered.value;
      if (!kept) return;
      design = kept.id === null ? null : await source.read(kept.id);
      if (kept.id === null || design) copy.restore();
    },
    discard: copy.discard,
  };
}
