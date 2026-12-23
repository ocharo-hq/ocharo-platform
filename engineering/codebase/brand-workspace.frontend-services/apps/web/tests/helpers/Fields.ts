import { nextTick } from 'vue';
import { flushPromises, type DOMWrapper, type VueWrapper } from '@vue/test-utils';

/** Finds the text control a visible label names, whether the label wraps it or points at it. */
export function fieldControl(
  wrapper: VueWrapper | DOMWrapper<Element>,
  label: string,
): DOMWrapper<HTMLInputElement | HTMLTextAreaElement> {
  const found = wrapper.findAll('label').find((item) => item.text().startsWith(label));
  if (!found) throw new Error(`Missing field: ${label}`);
  const id = found.attributes('for');
  const control = id
    ? wrapper.findAll('input, textarea').find((item) => item.element.id === id)
    : found.find('input, textarea');
  if (!control?.exists()) throw new Error(`Label without a control: ${label}`);
  return control as DOMWrapper<HTMLInputElement | HTMLTextAreaElement>;
}

/** Types over a labelled text control and stays in it: a browser tells an `input`, and a `change` only later. */
export async function typeInto(wrapper: VueWrapper | DOMWrapper<Element>, label: string, text: string): Promise<void> {
  const { element } = fieldControl(wrapper, label);
  element.focus();
  element.value = text;
  element.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
}

/** The value a labelled text control shows. */
export const fieldValue = (wrapper: VueWrapper | DOMWrapper<Element>, label: string): string =>
  fieldControl(wrapper, label).element.value;

const isText = (target: EventTarget | null): target is HTMLInputElement | HTMLTextAreaElement =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
/** Has a field tell a `change` once it is left with other words, as a browser does and jsdom does not. */
export function tellChangesOnLeaving(): () => void {
  const told = new WeakMap<EventTarget, string>();
  const entered = ({ target }: Event) => void (isText(target) && told.set(target, target.value));
  const left = ({ target }: Event) => {
    if (!isText(target) || told.get(target) === target.value) return;
    told.set(target, target.value);
    target.dispatchEvent(new Event('change', { bubbles: true }));
  };
  document.addEventListener('focus', entered, true);
  document.addEventListener('blur', left, true);
  return () => {
    document.removeEventListener('focus', entered, true);
    document.removeEventListener('blur', left, true);
  };
}

/** What presses: a finger acts once it is lifted, a mouse and a pen at once. */
export type Pointer = 'mouse' | 'pen' | 'touch';
/** A pointer event, which jsdom lacks: the mouse event it extends, and what its pointer adds. */
export const pointerEvent = (type: string, pointerType: Pointer): Event =>
  Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true }), { pointerType, pointerId: 1 });
/** Presses an element in a browser's order: the pointer, then the focus, then the click a button gets when it is on. */
export async function pressWith(pointer: Pointer, target: Element): Promise<void> {
  const tell = async (type: string) => {
    const goesOn = target.dispatchEvent(pointerEvent(type, pointer));
    await flushPromises();
    return goesOn;
  };
  const movesFocus = await tell('pointerdown');
  if (pointer === 'touch') await tell('pointerup');
  // A button that is off leaves the focus where it is.
  if (movesFocus && !target.closest('button:disabled')) {
    const next = target.closest<HTMLElement>('button, input, textarea, [tabindex]');
    if (next) next.focus();
    else (document.activeElement as HTMLElement | null)?.blur();
    await flushPromises();
  }
  if (pointer !== 'touch') await tell('pointerup');
  target.closest<HTMLElement>('button, a, label')?.click();
  await flushPromises();
}
