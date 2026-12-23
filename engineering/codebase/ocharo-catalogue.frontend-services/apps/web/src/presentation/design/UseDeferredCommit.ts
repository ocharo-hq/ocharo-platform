import { readonly, shallowRef } from 'vue';

/** Marks a control whose typed value reaches the draft on its change event, not on every key. */
export const DeferredCommitAttributes = { 'data-commit': 'change' } as const;

/** @internal The controls a person types text into, where Undo belongs to the text. */
const TextEntrySelector = [
  'textarea',
  '[contenteditable="true"]',
  'input:not([type="range"]):not([type="checkbox"]):not([type="radio"]):not([type="button"])',
].join(',');

/** Whether an element takes typed text. */
export function isTextEntry(element: Element | null): boolean {
  return element?.matches(TextEntrySelector) ?? false;
}

/** Manages the typed value a focused field still holds back from the draft. */
export function useDeferredCommit() {
  const isPending = shallowRef(false);
  /** The field typed into since a value was last handed over. */
  let typed: HTMLElement | null = null;

  function track({ target }: Event): void {
    typed = target instanceof HTMLElement && isTextEntry(target) ? target : null;
    isPending.value = typed?.dataset.commit !== undefined;
  }

  function settle(): void {
    typed = null;
    isPending.value = false;
  }

  /** Hands over what the focused field holds, as leaving it would, and keeps the focus and the caret there. */
  function commit(): void {
    const field = document.activeElement;
    // The two events a browser sends on leaving a field; a colour's text field listens to the second one.
    if (field && field === typed) field.dispatchEvent(new Event('change', { bubbles: true }));
    if (field && isTextEntry(field)) field.dispatchEvent(new FocusEvent('blur'));
    settle();
  }

  return { isPending: readonly(isPending), track, settle, commit };
}
