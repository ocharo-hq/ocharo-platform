import { describe, expect, it } from 'vitest';

import { card, choose, control, input, mountTrends, pageText, press, settle, shownCards } from './helpers/TrendsApp';
import { serveTrends, video } from './helpers/TrendsServer';

const thirty = () => Array.from({ length: 30 }, (_, index) => video(index + 1));

describe('Review pages', () => {
  it('show 24 videos and then the rest', async () => {
    serveTrends({ videos: thirty() });
    await mountTrends('/review');
    expect(shownCards()).toHaveLength(24);
    expect(pageText()).toContain('30 videos');

    await press('Next page');

    expect(shownCards()).toEqual(['v25', 'v26', 'v27', 'v28', 'v29', 'v30']);
  });

  it('start over when a filter changes', async () => {
    serveTrends({ videos: thirty() });
    await mountTrends('/review');
    await press('Next page');

    await input(/Search videos/).setValue('Video');
    await settle();

    expect(shownCards()[0]).toBe('v1');
  });

  it('step back when the last page empties', async () => {
    serveTrends({ videos: thirty().slice(0, 25) });
    await mountTrends('/review');
    await choose(control('Status'), 'Unreviewed');
    await press('Next page');
    await card('v25').choose('Useful');

    await card('v25').submit();

    expect(shownCards()).toHaveLength(24);
    expect(document.querySelector('[aria-label="Review pages"]')).toBeNull();
  });

  it('draw no pager for one page', async () => {
    serveTrends();
    await mountTrends('/review');

    expect(document.querySelector('[aria-label="Review pages"]')).toBeNull();
    expect(pageText()).toContain('3 videos');
  });

  it('say when the filters match nothing', async () => {
    serveTrends();
    await mountTrends('/review');

    await input(/Search videos/).setValue('nothing like it');
    await settle();

    expect(pageText()).toContain('No videos match those filters.');
  });
});
