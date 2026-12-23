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

/** The value a labelled text control shows. */
export const fieldValue = (wrapper: VueWrapper | DOMWrapper<Element>, label: string): string =>
  fieldControl(wrapper, label).element.value;
