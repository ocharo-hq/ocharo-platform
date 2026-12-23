import { computed, onScopeDispose, shallowRef, type Ref } from 'vue';

/** Defines the designer fields that keep typed text to themselves until they are left. */
export interface DeferredFields {
  /** Whether a field holds typed text the draft does not have yet. */
  readonly isPending: Readonly<Ref<boolean>>;
  /** Hands over what the focused field holds, as leaving it would; the focus stays there. */
  readonly commit: () => void;
}

/** Manages the designer's view of the fields on its screen, so typed text counts before a field is left. */
export function useDeferredFields() {
  const fields = shallowRef<DeferredFields | null>(null);

  /** Counts the text `next` holds back, until the caller's scope ends. */
  function attach(next: DeferredFields): void {
    fields.value = next;
    onScopeDispose(() => {
      if (fields.value === next) fields.value = null;
    });
  }

  return {
    attach,
    isPending: computed(() => fields.value?.isPending.value ?? false),
    commit: () => fields.value?.commit(),
  };
}
