import { useUndoShortcuts } from '@wod-sdk-beta/fe/foundation/history';
import { useHotkeys } from '@wod-sdk-beta/fe/foundation/shortcuts';

import { confirmation } from '@/application/common/hooks/UseFeedback';

import type { DesignDocumentControls } from '../DocumentStore';

/** @internal Inputs that hold no text, so undo belongs to the design while one has focus. */
const TextlessInputs: ReadonlySet<string> = new Set(['button', 'checkbox', 'color', 'file', 'radio', 'range']);

/** @internal The text field being typed in, whose own undo comes first. */
function focusedTextField(): HTMLElement | null {
  const field = document.activeElement;
  if (field instanceof HTMLTextAreaElement) return field;
  return field instanceof HTMLInputElement && !TextlessInputs.has(field.type) ? field : null;
}

/** Binds undo, redo and save to the keyboard while a designer is open; `isLocked` holds all three. */
export function useDesignShortcuts(
  store: Pick<DesignDocumentControls, 'undo' | 'redo' | 'canUndo' | 'canRedo' | 'dirty' | 'save'>,
  isLocked: () => boolean,
): void {
  const isHeld = () => isLocked() || confirmation.value !== null;
  useUndoShortcuts(
    {
      undo: store.undo,
      redo: store.redo,
      get canUndo() {
        return store.canUndo.value;
      },
      get canRedo() {
        return store.canRedo.value;
      },
    },
    { enabled: () => !isHeld() && !focusedTextField() },
  );
  // Held or not, the chord never opens the browser's own save dialog.
  useHotkeys('mod+s', () => {
    if (isHeld()) return;
    // A field hands its text over when it loses focus, so the last words are saved too.
    const field = focusedTextField();
    field?.blur();
    field?.focus();
    if (store.dirty.value) void store.save();
  });
}
