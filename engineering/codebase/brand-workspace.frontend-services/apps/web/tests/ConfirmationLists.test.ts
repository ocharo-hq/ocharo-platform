import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';

import {
  requestConfirmation,
  requestDecision,
  resolveConfirmation,
  type ConfirmationAnswer,
} from '@/application/common/hooks/UseFeedback';
import FeedbackHost from '@/presentation/common/FeedbackHost.vue';

let host: VueWrapper;
afterEach(() => {
  resolveConfirmation(false);
  host.unmount();
});
const dialog = () => document.querySelector('[role=alertdialog]')!;
const buttons = () => [...dialog().querySelectorAll('button')].map((item) => item.textContent!.trim());
async function ask(question: () => Promise<ConfirmationAnswer>): Promise<Promise<ConfirmationAnswer>[]> {
  host = mount(FeedbackHost, { attachTo: document.body });
  const answer = question();
  await flushPromises();
  // Wrapped, so the open question is not awaited here.
  return [answer];
}

describe('a question with lists', () => {
  it('shows the first entries of a long list and counts the rest', async () => {
    const items = Array.from({ length: 12 }, (_, index) => `product 'coat-${index + 1}'`);
    await ask(() => requestConfirmation('Publish anyway?', { lists: [{ label: 'Leaves the site: 12', items }] }));
    const shown = [...dialog().querySelectorAll('li')].map((item) => item.textContent);
    expect(shown).toEqual(items.slice(0, 6));
    expect(dialog().textContent).toContain('Leaves the site: 12');
    expect(dialog().textContent).toContain('and 6 more');
    expect(buttons()).toEqual(['Cancel', 'Continue']);
  });

  it('answers with the way the operator took', async () => {
    const [answer] = await ask(() =>
      requestDecision('Approve them?', { confirmLabel: 'Approve', alternativeLabel: 'Publish without them' }),
    );
    expect(buttons()).toEqual(['Cancel', 'Publish without them', 'Approve']);
    [...dialog().querySelectorAll('button')]
      .find((item) => item.textContent!.trim() === 'Publish without them')!
      .click();
    expect(await answer).toBe('alternative');
  });
});
