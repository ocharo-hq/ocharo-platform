import { nextTick } from 'vue';
import type { DOMWrapper, VueWrapper } from '@vue/test-utils';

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
