import type { CatalogueSettings } from './CatalogueModels';
import { MergeExtensions } from './MergeExtensions';

/** @internal The settings the form edits, in the order it shows them. */
const Fields = ['brandName', 'priceNote', 'sizePreset', 'contactLines', 'garmentTypes', 'currency'] as const;

/** One setting two versions disagree on. */
export interface SettingsDifference {
  readonly key: (typeof Fields)[number];
  readonly mine: string;
  readonly theirs: string;
}

/** @internal A setting as comparable text; an empty price note and no price note are the same. */
function text(settings: CatalogueSettings, field: (typeof Fields)[number]): string {
  if (field === 'garmentTypes')
    return settings.garmentTypes.map((type) => `${type.key}: ${type.uz} / ${type.ru} / ${type.en}`).join('; ');
  const value = settings[field];
  return Array.isArray(value) ? value.join(', ') : (value ?? '');
}

/** Extends `CatalogueSettings` for a form that outlives a change made elsewhere. */
export const SettingsExtensions = {
  /** The settings two versions disagree on. */
  differences(left: CatalogueSettings, right: CatalogueSettings): SettingsDifference[] {
    return Fields.map((key) => ({ key, mine: text(left, key), theirs: text(right, key) })).filter(
      (difference) => difference.mine !== difference.theirs,
    );
  },

  /** Applies the settings changed since `base` to the stored ones. */
  merge(base: CatalogueSettings, mine: CatalogueSettings, theirs: CatalogueSettings): CatalogueSettings {
    const merged = MergeExtensions.copy(theirs);
    const edited = new Set(SettingsExtensions.differences(base, mine).map((difference) => difference.key));
    return Object.assign(merged, Object.fromEntries([...edited].map((key) => [key, MergeExtensions.copy(mine[key])])));
  },
} as const;
