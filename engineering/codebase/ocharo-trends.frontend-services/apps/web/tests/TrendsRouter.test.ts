import { describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';

import { trendsRoutes } from '../src/bootstrap/TrendsRouter';
import { mountTrends, pageText, press, settle } from './helpers/TrendsApp';
import { serveTrends } from './helpers/TrendsServer';

describe('Trends places', () => {
  it('answer an unknown address with a not-found page and a way back', async () => {
    serveTrends();

    const { router } = await mountTrends('/nothing/here');

    expect(pageText()).toContain('Page not found.');
    expect(router.currentRoute.value.path).toBe('/nothing/here');
    expect(document.title).toBe('Page not found · Ocharo Trends');
    await press('Back to the guides');
    expect(router.currentRoute.value.path).toBe('/');
  });

  it.each([
    ['/', 'Ocharo Trends'],
    ['/guides/spin', 'Guide · Ocharo Trends'],
    ['/review', 'Review · Ocharo Trends'],
  ])('name %s', async (path, title) => {
    serveTrends();

    await mountTrends(path);

    expect(document.title).toBe(title);
  });

  it('load their pages only when opened', () => {
    const places = trendsRoutes[0]!.children!;

    expect(places.every((place) => place.lazy && !place.component)).toBe(true);
  });

  it('keep the frame when a page fails to render', async () => {
    serveTrends();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Broken = defineComponent({
      setup() {
        throw new Error('render failed');
      },
    });

    const { router } = await mountTrends('/', { GuidesPage: Broken });

    expect(pageText()).toContain('Could not open this page');
    expect(pageText()).toContain('Ocharo Trends');
    await router.push('/review');
    await settle();
    expect(pageText()).not.toContain('Could not open this page');
  });
});
