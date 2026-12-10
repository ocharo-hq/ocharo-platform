import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, type VueWrapper } from '@vue/test-utils';

import { useUiLocale } from '../src/application/shared/UseUiLocale';
import { AdminSession, OrganizationId, mountEvents } from './helpers/EventsApp';

let wrapper: VueWrapper | undefined;
const placePath = (place: string) => `/organizations/${OrganizationId}/${place}`;
/** The filter keys both pages share, as one address writes them (the keys' order, a list as a repeated key). */
const shared =
  'q=silk+road&stages=shortlisted&kinds=runway&kinds=market&cities=tashkent&sources=afisha&regions=national&sort=added';
/** An address holding the shared keys and others the links must leave behind: the feed's own `when`, and a stray `tab`. */
const held = `${shared}&when=past&tab=x`;

async function renderAt(path: string, width = 1440) {
  const mounted = await mountEvents(path, { width, identitySession: AdminSession });
  wrapper = mounted.wrapper;
  await flushPromises();
  return mounted;
}
/** The sidebar's links by their text, with the address each points at. */
const sidebarLinks = () =>
  Object.fromEntries(
    wrapper!
      .get('aside')
      .get('[aria-label="Events sections"]')
      .findAll('a')
      .map((link) => [link.text(), link.attributes('href')]),
  );
/** The phone bar's links by their text. */
const phoneLinks = () =>
  Object.fromEntries(
    wrapper!
      .get('[aria-label="Events sections"]')
      .findAll('a')
      .map((link) => [link.text(), link.attributes('href')]),
  );

beforeEach(() => {
  useUiLocale().setUiLocale('en');
});
afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('the links between the Feed and the Calendar', () => {
  it('renders the same filter strip in the same order on both pages', async () => {
    // A desktop viewport: the served desktop class keeps the one-row strip with its inline filter popover.
    const { router } = await renderAt(placePath('calendar'), 1440);
    const controls = [
      'event-filter-search',
      'event-kind-select',
      'event-region-pills',
      'event-filter-dates',
      // The SDK summary, then its filters button inside it; the count and Clear follow in the summary's own order.
      'event-filter-summary',
      'event-filters-button',
      'share-event-filters',
      'download-calendar',
    ];
    const selectors = controls.map((name) => `[data-test="${name}"]`).join(', ');
    const stripOrder = () =>
      wrapper!
        .get('[data-test="event-filter-row"]')
        .findAll(selectors)
        .map((control) => control.attributes('data-test'));

    expect(stripOrder()).toEqual(controls);
    await router.push(placePath('events'));
    await flushPromises();
    expect(stripOrder()).toEqual(controls);
  });

  it('carry the shared filter keys of the open address in the sidebar, and no other key', async () => {
    await renderAt(`${placePath('calendar')}?${held}`);

    expect(sidebarLinks()).toEqual({
      Feed: `${placePath('events')}?${shared}`,
      Calendar: `${placePath('calendar')}?${shared}`,
      Reminders: placePath('reminders'),
      'Telegram delivery': placePath('telegram-delivery'),
    });
  });

  it('carry them on the phone bar too', async () => {
    await renderAt(`${placePath('events')}?${held}`, 390);

    expect(phoneLinks()).toEqual({
      Feed: `${placePath('events')}?${shared}`,
      Calendar: `${placePath('calendar')}?${shared}`,
      Reminders: placePath('reminders'),
      Telegram: placePath('telegram-delivery'),
    });
  });

  it('are clean while the address holds no filter, and leave Settings clean when it does', async () => {
    await renderAt(`${placePath('calendar')}?when=past&tab=x`);

    expect(sidebarLinks()).toEqual({
      Feed: placePath('events'),
      Calendar: placePath('calendar'),
      Reminders: placePath('reminders'),
      'Telegram delivery': placePath('telegram-delivery'),
    });
  });

  it('bring a filter set on the Calendar to the Feed and back, the feed’s own keys left behind', async () => {
    const { router } = await renderAt(`${placePath('calendar')}?${held}`);

    await wrapper!
      .get('aside')
      .get(`a[href="${placePath('events')}?${shared}"]`)
      .trigger('click');
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe(placePath('events')));
    await flushPromises();
    const { query } = router.currentRoute.value;
    expect(Object.keys(query).sort()).toEqual(['cities', 'kinds', 'q', 'regions', 'sort', 'sources', 'stages']);
    expect(query.kinds).toEqual(['runway', 'market']);
    expect(query.q).toBe('silk road');
    // The feed shows the choice it carried: the region pill is pressed and the kind dropdown holds both kinds.
    expect(
      wrapper!.get('[data-test="event-region-pills"] button[aria-pressed="true"]').attributes('aria-label'),
    ).toContain('National');
    const kinds = wrapper!
      .get('[data-test="event-kind-select"]')
      .findAll('[data-chip-select-chips] > [data-chip-select-chip]')
      .map((chip) => chip.attributes('aria-label'));
    expect(kinds).toEqual(['Runway show', 'Market']);

    await wrapper!
      .get('aside')
      .get(`a[href="${placePath('calendar')}?${shared}"]`)
      .trigger('click');
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe(placePath('calendar')));
    await flushPromises();
    expect(router.currentRoute.value.query.kinds).toEqual(['runway', 'market']);
    expect(router.currentRoute.value.query.regions).toBe('national');
  });
});
