import { describe, expect, it } from 'vitest';

import { GuideExtensions } from '../src/domain/trends/extensions/GuideExtensions';
import { guide } from './helpers/TrendsServer';

const link = (url: string, startSeconds?: number | null) =>
  GuideExtensions.exampleLink({ title: 'Example', url, startSeconds });

describe('exampleLink', () => {
  it.each([
    ['https://www.youtube.com/watch?v=abcdefghijk', 'https://www.youtube.com/watch?v=abcdefghijk&t=65s'],
    ['https://youtu.be/abcdefghijk', 'https://youtu.be/abcdefghijk?t=65s'],
    ['https://www.youtube.com/shorts/abcdefghijk', 'https://www.youtube.com/watch?v=abcdefghijk&t=65s'],
    ['https://www.instagram.com/reel/abc/', 'https://www.instagram.com/reel/abc/'],
  ])('starts %s at its moment', (url, expected) => {
    expect(link(url, 65)).toBe(expected);
  });

  it('keeps a link without a start time as published', () => {
    expect(link('https://www.youtube.com/shorts/abcdefghijk')).toBe('https://www.youtube.com/shorts/abcdefghijk');
    expect(link('https://youtu.be/abcdefghijk', null)).toBe('https://youtu.be/abcdefghijk');
  });

  it('starts at zero when the example says so', () => {
    expect(link('https://youtu.be/abcdefghijk', 0)).toBe('https://youtu.be/abcdefghijk?t=0s');
  });
});

describe('Guide labels and search', () => {
  it('formats seconds as minutes and seconds', () => {
    expect([0, 65, 600.9].map((seconds) => GuideExtensions.timeLabel(seconds))).toEqual(['0:00', '1:05', '10:00']);
  });

  it('matches the title or the summary within the chosen kind', () => {
    const guides = [guide('spin'), guide('match-cut', { kind: 'transition', summary: 'A SPIN between shots.' })];
    const found = (query: string, kind: 'trend' | 'transition' | '') =>
      GuideExtensions.filter(guides, query, kind).map(({ slug }) => slug);

    expect(found(' spin ', '')).toEqual(['spin', 'match-cut']);
    expect(found('spin', 'transition')).toEqual(['match-cut']);
    expect(found('absent', '')).toEqual([]);
  });
});
