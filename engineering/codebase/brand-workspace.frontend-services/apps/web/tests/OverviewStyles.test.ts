// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const stylesheet = readFileSync(new URL('../src/presentation/common/pages/OverviewPage.css', import.meta.url), 'utf8');

describe('Overview stylesheet', () => {
  it('takes every colour from the theme, so it follows light and dark', () => {
    expect(stylesheet.match(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(/gi) ?? []).toEqual([]);
  });

  it('switches layout by the width of its column, not of the window', () => {
    expect(stylesheet).not.toMatch(/@media[^{]*-width/);
    expect(stylesheet).toMatch(/@container overview \(/);
  });
});
