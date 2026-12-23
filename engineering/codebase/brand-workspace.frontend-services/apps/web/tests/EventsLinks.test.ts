import { describe, expect, it } from 'vitest';

import { eventsLink } from '@/domain/common/EventsLinks';

const Org = '11111111-1111-4111-8111-111111111111';
const at = (path: string, search = '', hash = '') => ({ path: `/organizations/${Org}/events${path}`, search, hash });

describe('an old Events link', () => {
  it.each([
    [at(''), `https://events.example.test/organizations/${Org}/events`],
    [at('/', '?country=UZ'), `https://events.example.test/organizations/${Org}/events?country=UZ`],
    [
      at('/22222222-2222-4222-8222-222222222222', '', '#notes'),
      `https://events.example.test/organizations/${Org}/events/22222222-2222-4222-8222-222222222222#notes`,
    ],
    [at('/calendar', '?year=2027'), `https://events.example.test/organizations/${Org}/calendar?year=2027`],
    [at('/reminders'), `https://events.example.test/organizations/${Org}/reminders`],
  ])('%o opens its page in the Events app', (address, target) => {
    expect(eventsLink('https://events.example.test/', address)).toBe(target);
  });

  it('stays under the path the Events app is served at, and on its host', () => {
    expect(eventsLink('https://ocharo.example.test/events-app', at('/calendar'))).toBe(
      `https://ocharo.example.test/events-app/organizations/${Org}/calendar`,
    );
    expect(new URL(eventsLink('https://events.example.test/', at('//outside.example'))).host).toBe(
      'events.example.test',
    );
  });
});
