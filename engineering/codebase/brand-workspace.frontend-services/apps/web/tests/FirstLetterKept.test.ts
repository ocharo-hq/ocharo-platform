import { afterEach, describe, expect, it } from 'vitest';
import { effectScope } from 'vue';

import { hasTypedWords, useTypingHandover } from '@/application/common/hooks/UseTypingHandover';

// A browser lets the page redraw between two listeners of one keystroke, which writes the old value back over it.
describe('what a page draws from about typed words', () => {
  let scope = effectScope();
  afterEach(() => {
    scope.stop();
    document.body.innerHTML = '';
  });

  /** A field on a followed page, with what the page could draw from at each moment the field reads its value. */
  function typedInto(type: string) {
    scope = effectScope();
    scope.run(() => useTypingHandover());
    const field = Object.assign(document.createElement('input'), { type });
    const seen: boolean[] = [];
    for (const event of ['input', 'change']) field.addEventListener(event, () => seen.push(hasTypedWords.value));
    document.body.append(field);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    return { field, seen };
  }

  it('changes only once the field has read its own value', () => {
    const { field, seen } = typedInto('text');
    expect(hasTypedWords.value).toBe(true);
    field.dispatchEvent(new Event('change', { bubbles: true }));

    expect(seen).toEqual([false, true]);
    expect(hasTypedWords.value).toBe(false);
  });

  it.each(['range', 'color', 'checkbox', 'radio', 'search'])(
    'stays off for a %s field, which holds no words',
    (type) => {
      typedInto(type);
      expect(hasTypedWords.value).toBe(false);
    },
  );
});
