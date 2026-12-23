import { computed, onScopeDispose, shallowRef } from 'vue';

type Field = HTMLInputElement | HTMLTextAreaElement;

/** @internal The field typed in since it last told a `change`: a field tells one only once it is left. */
let typing: Field | null = null;
/** @internal A field whose words were taken while it kept the focus; it tells the same ones again once it is left. */
let taken: EventTarget | null = null;

/** @internal `typing` for a page to draw from, told after the field's own listeners: a redraw before them undoes it. */
const told = shallowRef<Field | null>(null);
const tell = (): void => void (told.value = typing);
/** @internal Inputs that hold no typed words to save. */
const Wordless = new Set(['search', 'range', 'color', 'checkbox', 'radio', 'file']);

/** Whether a field holds typed words it has not handed over. */
export const hasTypedWords = computed(() => told.value !== null && !Wordless.has(told.value.type));

const isField = (target: EventTarget | null): target is Field =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
function onInput({ target }: Event): void {
  if (!isField(target)) return;
  typing = target;
  taken = null;
}
function onChange(event: Event): void {
  const { target } = event;
  if (target === typing) typing = null;
  else if (target === taken) {
    // What the field edits may be another thing by now, and these words are where they belong.
    taken = null;
    event.stopImmediatePropagation();
  }
}
/** Takes the words before a press elsewhere acts; a finger may only be scrolling, so it counts once it is lifted. */
function onPress({ type, pointerType, target }: PointerEvent): void {
  if ((type === 'pointerup') === (pointerType === 'touch') && target !== typing) handOverTyping();
}

/** Follows the field being typed in while the caller lives, and takes its words at every press elsewhere. */
export function useTypingHandover(): void {
  const listeners = { input: onInput, change: onChange, pointerdown: onPress, pointerup: onPress } as const;
  for (const [type, listener] of Object.entries(listeners))
    document.addEventListener(type, listener as EventListener, true);
  // The document's own turn comes after the field's.
  for (const type of ['input', 'change']) document.addEventListener(type, tell);
  onScopeDispose(() => {
    for (const [type, listener] of Object.entries(listeners))
      document.removeEventListener(type, listener as EventListener, true);
    for (const type of ['input', 'change']) document.removeEventListener(type, tell);
    typing = null;
    taken = null;
    tell();
  });
}

/** Has the field that still has the focus hand its text over, as leaving it would; the focus stays in it. */
export function handOverTyping(): void {
  const field = typing;
  typing = null;
  tell();
  if (!field?.isConnected) return;
  field.dispatchEvent(new Event('change', { bubbles: true }));
  taken = field;
}
