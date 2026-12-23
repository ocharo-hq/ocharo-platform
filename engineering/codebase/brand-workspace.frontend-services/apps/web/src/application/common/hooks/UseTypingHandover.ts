import { onScopeDispose } from 'vue';

/** @internal The field typed in since it last told a `change`: a field tells one only once it is left. */
let typing: HTMLInputElement | HTMLTextAreaElement | null = null;

const isField = (target: EventTarget | null): target is HTMLInputElement | HTMLTextAreaElement =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
function onInput({ target }: Event): void {
  if (isField(target)) typing = target;
}
function onChange({ target }: Event): void {
  if (target === typing) typing = null;
}

/** Follows the field being typed in while the caller lives. */
export function useTypingHandover(): void {
  document.addEventListener('input', onInput, true);
  document.addEventListener('change', onChange, true);
  onScopeDispose(() => {
    document.removeEventListener('input', onInput, true);
    document.removeEventListener('change', onChange, true);
    typing = null;
  });
}

/** Has the field that still has the focus hand its text over, as leaving it would. */
export function handOverTyping(): void {
  const field = typing;
  typing = null;
  if (field?.isConnected) field.dispatchEvent(new Event('change', { bubbles: true }));
}
