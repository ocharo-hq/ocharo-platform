import { computed, onScopeDispose, reactive, readonly, ref, watch } from 'vue';

import type { SaveOutcome, SourcingControls } from './UseSourcing';

/** Defines one Sourcing form: its starting values, its rules and its write. */
export interface SourcingFormOptions<TDraft extends object, TInput> {
  sourcing: SourcingControls;
  dirtyKey: string;
  baseline: () => TDraft;
  /** The record's revision at mount; the draft stays on it until a reload remounts the form. */
  revision: number | undefined;
  disabled: () => boolean;
  problems: (draft: TDraft) => string[];
  input: (draft: TDraft) => TInput;
  save: (input: TInput, expectedRevision?: number) => Promise<SaveOutcome>;
}

/** Manages a form's draft, unsaved mark, validation and revision conflict. */
export function useSourcingForm<TDraft extends object, TInput>(options: SourcingFormOptions<TDraft, TInput>) {
  const draft = reactive(options.baseline()) as TDraft;
  const original = JSON.stringify(options.baseline());
  const errors = ref<string[]>([]);
  const saving = ref(false);
  const conflict = ref(false);
  watch(
    computed(() => JSON.stringify(draft) !== original),
    (value) => options.sourcing.setFormDirty(options.dirtyKey, value),
    { immediate: true },
  );
  onScopeDispose(() => options.sourcing.setFormDirty(options.dirtyKey, false));

  async function submit(): Promise<void> {
    errors.value = options.problems(draft);
    if (errors.value.length || saving.value || options.disabled()) return;
    saving.value = true;
    try {
      const outcome = await options.save(options.input(draft), options.revision);
      conflict.value = outcome === 'conflict';
      if (outcome === 'saved') options.sourcing.setFormDirty(options.dirtyKey, false);
    } finally {
      saving.value = false;
    }
  }
  return { draft, errors: readonly(errors), saving: readonly(saving), conflict: readonly(conflict), submit };
}
