import { flushPromises } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { listedRelease, savedDraft } from './helpers/Commerce';
import { openDesk, Org, type DeskAnswer } from './helpers/DeskShell';

let desk: Awaited<ReturnType<typeof openDesk>> | undefined;
/** Forty-five releases, the last one live. */
const history = Array.from({ length: 45 }, (_, index) => listedRelease(45 - index, { isLive: index === 0 }));
const releasesPath = `/api/organizations/${Org}/brands/brand/commerce/releases`;
const answer: DeskAnswer = ({ path, search }) => {
  if (path === `/api/organizations/${Org}/brands`)
    return Response.json({ data: [{ id: 'brand', organizationId: Org, name: 'Ocharo', timeZone: 'UTC' }] });
  if (path.endsWith('/commerce')) return Response.json({ data: savedDraft() });
  if (path !== releasesPath) return undefined;
  const query = new URLSearchParams(search);
  const from = Number(query.get('offset') ?? 0);
  return Response.json(
    { data: history.slice(from, from + Number(query.get('limit') ?? 50)) },
    { headers: { 'X-Total-Count': String(history.length) } },
  );
};
const asked = () => desk!.requests.filter(({ path }) => path === releasesPath).map(({ search }) => search);
const rows = () => desk!.wrapper.findAll('article h3').map((item) => item.text());
const button = (label: string) => desk!.wrapper.findAll('button').find((item) => item.text() === label);

afterEach(() => {
  desk?.close();
  desk = undefined;
  vi.unstubAllGlobals();
});

describe('the releases of a brand', () => {
  it('come a page at a time without what they published, the older ones on demand', async () => {
    desk = await openDesk(`/organizations/${Org}/products`, answer);
    await flushPromises();
    await button('Publish & history')!.trigger('click');
    expect(asked()).toEqual(['?limit=20&offset=0']);
    expect(rows()).toHaveLength(20);
    expect(rows()[0]).toBe('Release 45 · Live');

    await button('Show more')!.trigger('click');
    await vi.waitFor(() => expect(rows().length).toBeGreaterThan(20));
    expect(asked()[1]).toMatch(/^\?limit=\d+&offset=20$/);
    expect(new Set(rows()).size).toBe(rows().length);
  });

  it('keep the public slug fixed once there is one', async () => {
    desk = await openDesk(`/organizations/${Org}/products`, answer);
    await flushPromises();
    await button('Brand identity')!.trigger('click');
    const slug = desk.wrapper.findAll<HTMLInputElement>('input').find(({ element }) => element.value === 'ocharo');
    expect(slug!.element.disabled).toBe(true);
  });
});
