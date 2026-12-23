import { describe, expect, it } from 'vitest';

import { card, choose, control, input, mountTrends, press, settle, shownCards } from './helpers/TrendsApp';
import { serveTrends, video } from './helpers/TrendsServer';

describe('Unsaved notes', () => {
  it('survive a search that hides the card', async () => {
    serveTrends();
    await mountTrends('/review');
    await card('v1').type('Half written');

    await input(/Search videos/).setValue('Video 2');
    await settle();
    expect(shownCards()).toEqual(['v2']);
    await input(/Search videos/).setValue('');
    await settle();

    expect(card('v1').note().value).toBe('Half written');
    expect(card('v1').text()).toContain('Unsaved');
    expect(card('v2').text()).not.toContain('Unsaved');
  });

  it('survive a status filter', async () => {
    serveTrends({ videos: [video(1), video(2, { status: 'useful' })] });
    await mountTrends('/review');
    await card('v1').type('Filtered');

    await choose(control('Status'), 'Useful');
    expect(shownCards()).toEqual(['v2']);
    await choose(control('Status'), 'All statuses');

    expect(card('v1').note().value).toBe('Filtered');
  });

  it('survive another page of cards', async () => {
    serveTrends({ videos: Array.from({ length: 30 }, (_, index) => video(index + 1)) });
    await mountTrends('/review');
    await card('v1').type('Page one');

    await press('Next page');
    await press('Previous page');

    expect(card('v1').note().value).toBe('Page one');
  });

  it('survive a visit to the guides', async () => {
    serveTrends();
    const { router } = await mountTrends('/review');
    await card('v1').type('Came back');

    await router.push('/');
    await settle();
    await router.push('/review');
    await settle();

    expect(card('v1').note().value).toBe('Came back');
  });

  it('are not kept once the text matches the saved review again', async () => {
    serveTrends({ videos: [video(1, { note: 'Saved' })] });
    await mountTrends('/review');
    await card('v1').type('Saved and more');
    expect(card('v1').save().disabled).toBe(false);

    await card('v1').type('Saved');

    expect(card('v1').text()).not.toContain('Unsaved');
    expect(card('v1').save().disabled).toBe(true);
  });
});
