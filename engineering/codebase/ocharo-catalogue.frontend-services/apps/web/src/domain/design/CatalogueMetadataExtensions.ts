import { MergeExtensions } from '../catalogue/MergeExtensions';
import type { CatalogueMetadata } from './EditorModels';

/** Represents what the catalogue settings dialog edits: the name and the metadata saved with it. */
export interface NamedMetadata {
  readonly name: string;
  readonly metadata: CatalogueMetadata;
}

/** @internal Reads each setting the dialog shows, in its order; the web pages belong to the web designer. */
const Settings = {
  name: ({ name }: NamedMetadata) => name,
  slug: ({ metadata }: NamedMetadata) => metadata.slug,
  description: ({ metadata }: NamedMetadata) => metadata.description,
  web: ({ metadata }: NamedMetadata) => metadata.outputs.web,
  pdf: ({ metadata }: NamedMetadata) => metadata.outputs.pdf,
  isActive: ({ metadata }: NamedMetadata) => metadata.isActive,
} as const;

export type MetadataSetting = keyof typeof Settings;

/** Represents one setting two versions disagree on. */
export interface MetadataDifference {
  readonly key: MetadataSetting;
  readonly mine: string | boolean;
  readonly theirs: string | boolean;
}

/** Extends `CatalogueMetadata` for a settings dialog that meets a change made elsewhere. */
export const CatalogueMetadataExtensions = {
  /** Lists the settings two versions disagree on. */
  differences(mine: NamedMetadata, theirs: NamedMetadata): MetadataDifference[] {
    return (Object.keys(Settings) as MetadataSetting[])
      .map((key) => ({ key, mine: Settings[key](mine), theirs: Settings[key](theirs) }))
      .filter((difference) => difference.mine !== difference.theirs);
  },

  /** Applies the settings changed since `base` to the stored ones; everything else stays as stored. */
  merge(base: NamedMetadata, mine: NamedMetadata, theirs: NamedMetadata): NamedMetadata {
    const pick = <T>(read: (value: NamedMetadata) => T): T =>
      MergeExtensions.pick(read(base), read(mine), read(theirs));
    return {
      name: pick(Settings.name),
      metadata: {
        ...MergeExtensions.copy(theirs.metadata),
        slug: pick(Settings.slug),
        description: pick(Settings.description),
        isActive: pick(Settings.isActive),
        outputs: { web: pick(Settings.web), pdf: pick(Settings.pdf) },
      },
    };
  },
} as const;
