import { nextTick, watch } from 'vue';

/** Whether an element can still take the keyboard focus. */
function takesFocus(element: Element | null): element is HTMLElement {
  return element instanceof HTMLElement && element.isConnected && !element.matches(':disabled, :disabled *');
}

/** Gives the focus a form drops while it is locked back to the control that had it, else to `fallback`. */
export function useFocusReturn(isLocked: () => boolean, fallback: () => HTMLElement | null | undefined): void {
  let held: Element | null = null;
  watch(
    isLocked,
    async (locked) => {
      if (locked) {
        held = document.activeElement;
        return;
      }
      await nextTick();
      const now = document.activeElement;
      // The person may have moved on while the form was locked.
      if (now && now !== document.body && now !== held && takesFocus(now)) return;
      (takesFocus(held) && held !== document.body ? held : fallback())?.focus();
    },
    // The lock disables the focused control, so the control is read before the page is drawn with it.
    { flush: 'sync' },
  );
}
