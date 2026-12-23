import { describe, expect, it } from 'vitest';

import { choose, control, input, mountTrends, pageText, press, settle } from './helpers/TrendsApp';
import { serveTrends } from './helpers/TrendsServer';

describe('Guide search', () => {
  it('lives in the address and is still there after a guide', async () => {
    serveTrends();
    const { router } = await mountTrends('/');

    await input(/Search guides/).setValue('match');
    await choose(control('Type'), 'Transitions');

    expect(router.currentRoute.value.query).toEqual({ q: 'match', type: 'transition' });
    expect(pageText()).not.toContain('Guide spin');

    await press('Guide match-cut');
    expect(router.currentRoute.value.path).toBe('/guides/match-cut');
    await press('All guides');

    expect(router.currentRoute.value.fullPath).toBe('/?q=match&type=transition');
    expect(input(/Search guides/).element.value).toBe('match');
    expect(control('Type').textContent).toContain('Transitions');
  });

  it('opens from a shared address and leaves it clean once cleared', async () => {
    serveTrends();
    const { router } = await mountTrends('/?q=spin&type=nonsense');
    expect(input(/Search guides/).element.value).toBe('spin');
    expect(control('Type').textContent).toContain('All guides');

    await input(/Search guides/).setValue('');
    await settle();

    expect(router.currentRoute.value.query).toEqual({ type: 'nonsense' });
  });
});

describe('Guides read', () => {
  it('is shared by the list and each guide', async () => {
    const server = serveTrends();
    const { router } = await mountTrends('/');

    await press('Guide spin');
    expect(pageText()).toContain('How it moves');
    expect(document.querySelector('a[href="https://youtu.be/abcdefghijk?t=65s"]')?.textContent).toContain('at 1:05');
    await router.push('/guides/match-cut');
    await settle();
    await press('All guides');

    expect(server.sent('guides')).toHaveLength(1);
  });

  it('reads again on Refresh and keeps the guides when that fails', async () => {
    const server = serveTrends();
    const { toasts } = await mountTrends('/');
    server.failures.set('guides', 500);

    await press('Refresh');

    expect(server.sent('guides')).toHaveLength(2);
    expect(pageText()).toContain('Guide spin');
    expect(toasts).toEqual(['Could not load the guides.']);
  });

  it('reports a failed first read as a toast over neutral copy', async () => {
    const server = serveTrends();
    server.failures.set('guides', 500);

    const { toasts } = await mountTrends('/');

    expect(pageText()).toContain('The guides are not available.');
    expect(toasts).toEqual(['Could not load the guides.']);
  });

  it('says when nothing is published and when a guide is unknown', async () => {
    serveTrends({ guides: [] });
    const { router } = await mountTrends('/');
    expect(pageText()).toContain('No published guides yet');

    await router.push('/guides/absent');
    await settle();

    expect(pageText()).toContain('Guide unavailable');
  });
});
