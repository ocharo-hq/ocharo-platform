import { computed, ref, shallowRef, watch } from 'vue';
import type { CatalogueSettings } from '../../domain/catalogue/CatalogueModels';
import { MergeExtensions } from '../../domain/catalogue/MergeExtensions';
import { SettingsExtensions } from '../../domain/catalogue/SettingsExtensions';
import type { useCatalogueAdmin } from './UseCatalogueAdmin';
import { useCatalogueSettings } from './UseCatalogueSettings';

/** Represents unsaved settings with the stored ones they started from. */
export interface SettingsEdits {
  readonly base: CatalogueSettings;
  /** The stored revision `base` was read at. */
  readonly revision: number;
  readonly form: CatalogueSettings;
}

/** Manages the settings form: a newer stored revision replaces it only when that loses no edit. */
export function useSettingsForm(admin: Pick<ReturnType<typeof useCatalogueAdmin>, 'saving' | 'saveSettings'>) {
  const source = useCatalogueSettings();
  const form = ref<CatalogueSettings | null>(null);
  /** @internal The stored settings the form was taken from, and their revision. */
  const base = shallowRef<{ settings: CatalogueSettings; revision: number } | null>(null);
  const dirty = computed(
    () =>
      form.value !== null &&
      base.value !== null &&
      SettingsExtensions.differences(base.value.settings, form.value).length > 0,
  );
  /** The newer stored settings an edited form has not taken; null while the form is current or saving. */
  const newer = computed(() =>
    dirty.value && !admin.saving.value && base.value && source.settingsRevision.value > base.value.revision
      ? source.settings.value
      : null,
  );

  function rebase(settings: CatalogueSettings, revision: number) {
    form.value = MergeExtensions.copy(settings);
    base.value = { settings: MergeExtensions.copy(settings), revision };
  }

  watch(
    [() => source.settings.value, () => source.settingsRevision.value, dirty],
    ([settings, revision]) => {
      // The settings leave the cache with an ended session: the form waits, and another person gets their own page.
      if (!settings) return;
      if (
        !base.value ||
        !form.value ||
        (revision > base.value.revision &&
          (!dirty.value || !SettingsExtensions.differences(form.value, settings).length))
      )
        rebase(settings, revision);
    },
    { immediate: true },
  );

  async function submit() {
    if (!form.value || !base.value || newer.value) return;
    const saved = await admin.saveSettings(MergeExtensions.copy(form.value), base.value.revision);
    if (saved && base.value && base.value.revision < saved.revision) rebase(saved.settings, saved.revision);
  }

  return {
    form,
    dirty,
    /** Whether the stored settings changed under the operator's edits, so a choice is due. */
    isStale: computed(() => newer.value !== null),
    /** The settings you changed that the stored revision holds differently. */
    conflicts: computed(() => {
      if (!newer.value || !form.value || !base.value) return [];
      const merged = SettingsExtensions.merge(base.value.settings, form.value, newer.value);
      return SettingsExtensions.differences(merged, newer.value);
    }),
    submit,
    /** Saves the edited settings over the newer revision, taking the stored value of everything left untouched. */
    async keepMine() {
      if (!form.value || !base.value || !newer.value) return;
      const merged = SettingsExtensions.merge(base.value.settings, form.value, newer.value);
      base.value = { settings: MergeExtensions.copy(newer.value), revision: source.settingsRevision.value };
      form.value = merged;
      await submit();
    },
    takeTheirs() {
      if (newer.value) rebase(newer.value, source.settingsRevision.value);
    },
    /** The unsaved edits as plain data of their own, or null when there are none. */
    edits: (): SettingsEdits | null =>
      dirty.value && base.value && form.value
        ? MergeExtensions.copy({ base: base.value.settings, revision: base.value.revision, form: form.value })
        : null,
    /** Whether edits kept from an earlier visit still change the settings as they are stored now. */
    changes(kept: SettingsEdits): boolean {
      const stored = base.value?.settings;
      if (!stored) return false;
      return SettingsExtensions.differences(SettingsExtensions.merge(kept.base, kept.form, stored), stored).length > 0;
    },
    /** Puts back edits kept from an earlier visit; settings saved since then leave the choice between both. */
    restoreEdits(kept: SettingsEdits) {
      base.value = { settings: kept.base, revision: kept.revision };
      form.value = kept.form;
    },
  };
}

/** Defines the form its page and its companions work with. */
export type SettingsFormControls = ReturnType<typeof useSettingsForm>;
