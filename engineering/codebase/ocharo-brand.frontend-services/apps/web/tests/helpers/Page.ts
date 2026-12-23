import { flushPromises, type VueWrapper } from '@vue/test-utils';

/** The button with exactly this text, in the page or in a panel opened over it. */
export function findButton(label: string): HTMLButtonElement | undefined {
  return [...document.body.querySelectorAll('button')].find((button) => button.textContent?.trim() === label);
}

/** Presses the button with exactly this text and waits for what it starts. */
export async function press(label: string): Promise<void> {
  const button = findButton(label);
  if (!button) throw new Error(`No button “${label}”.`);
  button.click();
  await flushPromises();
}

/** The input a field's label names. */
export function fieldInput(wrapper: VueWrapper, label: string) {
  const owner = wrapper.findAll('label').find((candidate) => candidate.text() === label);
  if (!owner) throw new Error(`No field “${label}”.`);
  return wrapper.get<HTMLInputElement>(`[id="${owner.attributes('for')}"]`);
}

/** What every text field on the page holds. */
export function typedValues(): string[] {
  return [...document.body.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')].map(
    (field) => field.value,
  );
}
