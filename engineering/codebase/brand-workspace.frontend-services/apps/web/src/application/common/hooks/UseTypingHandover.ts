import { computed, onScopeDispose, shallowRef } from 'vue';

/** @internal The field typed in since it last told a `change`: a field tells one only once it is left. */
const typing = shallowRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
/** @internal A field whose words were taken while it kept the focus; it tells the same ones again once it is left. */
let taken: EventTarget | null = null;

/** Whether a field holds typed words it has not handed over; a search box holds none to save. */
export const hasTypedWords = computed(() => typing.value !== null && typing.value.type !== 'search');

const isField = (target: EventTarget | null): target is HTMLInputElement | HTMLTextAreaElement =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
function onInput({ target }: Event): void {
  if (!isField(target)) return;
  typing.value = target;
  taken = null;
}
function onChange(event: Event): void {
  const { target } = event;
  if (target === typing.value) typing.value = null;
  else if (target === taken) {
    // What the field edits may be another thing by now, and these words are where they belong.
    taken = null;
    event.stopImmediatePropagation();
  }
}
/** Takes the words before a press elsewhere acts; a finger may only be scrolling, so it counts once it is lifted. */
function onPress({ type, pointerType, target }: PointerEvent): void {
  if ((type === 'pointerup') === (pointerType === 'touch') && target !== typing.value) handOverTyping();
}

/** Follows the field being typed in while the caller lives, and takes its words at every press elsewhere. */
export function useTypingHandover(): void {
  const listeners = { input: onInput, change: onChange, pointerdown: onPress, pointerup: onPress } as const;
  for (const [type, listener] of Object.entries(listeners))
    document.addEventListener(type, listener as EventListener, true);
  onScopeDispose(() => {
    for (const [type, listener] of Object.entries(listeners))
      document.removeEventListener(type, listener as EventListener, true);
    typing.value = null;
    taken = null;
  });
}

/** Has the field that still has the focus hand its text over, as leaving it would; the focus stays in it. */
export function handOverTyping(): void {
  const field = typing.value;
  typing.value = null;
  if (!field?.isConnected) return;
  field.dispatchEvent(new Event('change', { bubbles: true }));
  taken = field;
}
