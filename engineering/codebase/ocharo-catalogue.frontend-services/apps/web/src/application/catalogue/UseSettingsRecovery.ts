import { watch } from 'vue';

import type { CatalogueSettings } from '../../domain/catalogue/CatalogueModels';
import { useRecoveryCopy, type RecoveryCopyControls } from '../common/UseRecoveryCopy';
import type { SettingsEdits, SettingsFormControls } from './UseSettingsForm';

/** A stored value as kept edits, or null when it is not their shape. */
function readEdits(stored: unknown): SettingsEdits | null {
  const copy = stored as Partial<SettingsEdits> | null;
  const isSettings = (value: CatalogueSettings | undefined) =>
    typeof value?.brandName === 'string' &&
    [value.sizePreset, value.contactLines, value.garmentTypes].every((list) => Array.isArray(list));
  return copy && typeof copy.revision === 'number' && isSettings(copy.base) && isSettings(copy.form)
    ? (copy as SettingsEdits)
    : null;
}

/** Manages this tab's copy of the settings form's unsaved edits, which opens with the first settings shown. */
export function useSettingsRecovery(settings: SettingsFormControls): Omit<RecoveryCopyControls<SettingsEdits>, 'open'> {
  const { offered, open, restore, discard } = useRecoveryCopy<SettingsEdits>({
    edits: settings.edits,
    read(stored) {
      const kept = readEdits(stored);
      return kept && settings.changes(kept) ? kept : null;
    },
    restore: settings.restoreEdits,
  });
  watch(
    () => settings.form.value !== null,
    (shown) => {
      if (shown) open('settings');
    },
    { immediate: true },
  );
  return { offered, restore, discard };
}
