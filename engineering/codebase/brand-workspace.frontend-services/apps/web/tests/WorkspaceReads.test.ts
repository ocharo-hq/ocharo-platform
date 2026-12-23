import { flushPromises } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { reloadOnChunkError } from '@wod-sdk-beta/fe/router';

import { confirmation } from '@/application/common/hooks/UseFeedback';
import { DeskLayoutRoute } from '@/bootstrap/router/DeskRoutes';

import { Org, openDesk, unanswered, type DeskAnswer } from './helpers/DeskShell';

vi.mock('@wod-sdk-beta/fe/router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@wod-sdk-beta/fe/router')>()),
  reloadOnChunkError: vi.fn(),
}));

let desk: Awaited<ReturnType<typeof openDesk>> | undefined;

afterEach(() => {
  desk?.close();
  desk = undefined;
  vi.unstubAllGlobals();
});

const organization = `/api/organizations/${Org}`;
const broken = () => Response.json({ title: 'Unavailable' }, { status: 500 });
/** Fails one workspace read and answers the rest. */
const failing =
  (read: 'brands' | 'media' | 'drafts'): DeskAnswer =>
  ({ path }) =>
    path === `${organization}/${read}` ? broken() : undefined;
const unavailable = () => desk!.wrapper.text().includes('Workspace unavailable');
const button = (label: string) => {
  const found = desk!.wrapper.findAll('button').find((candidate) => candidate.text() === label);
  if (!found) throw new Error(`Missing button ${label}`);
  return found;
};

describe('a failed workspace read', () => {
  it.each([
    ['brands', '/media', false],
    ['brands', '/brands', true],
    ['brands', '/content', true],
    ['brands', '', false],
    ['brands', '/sourcing', false],
    ['media', '/brands', false],
    ['media', '/content', false],
    ['media', '/media', true],
    ['media', '', false],
    ['media', '/sourcing', false],
    ['drafts', '/media', false],
    ['drafts', '/brands', false],
    ['drafts', '/content', true],
    ['drafts', '', false],
    ['drafts', '/sourcing', false],
  ] as const)('of %s blocks "%s": %s', async (read, place, blocks) => {
    desk = await openDesk(`/organizations/${Org}${place}`, failing(read));

    expect(unavailable()).toBe(blocks);
    expect(desk.wrapper.find('main h1').exists()).toBe(!blocks);
  });

  it('reads it again from Retry and opens the page', async () => {
    let down = true;
    const asset = {
      id: 'asset',
      organizationId: Org,
      fileName: 'ikat.png',
      contentType: 'image/png',
      byteLength: 7,
      sha256: 'hash',
      provenance: 'Photograph by Ocharo',
      createdAtUtc: '2026-12-01T00:00:00Z',
    };
    desk = await openDesk(`/organizations/${Org}/media`, ({ path }) =>
      path === `${organization}/media` ? (down ? broken() : Response.json({ data: [asset] })) : undefined,
    );
    expect(unavailable()).toBe(true);

    down = false;
    await button('Retry').trigger('click');
    await flushPromises();

    expect(unavailable()).toBe(false);
    expect(desk.wrapper.text()).toContain('ikat.png');
  });

  it('leaves Overview open with the total unknown, not zero', async () => {
    desk = await openDesk(`/organizations/${Org}`, failing('brands'));

    expect(desk.wrapper.text()).toContain('Some totals are unavailable');
    expect(desk.wrapper.get('.overview-map-node--brand .overview-node-metric b').text()).toBe('—');
    expect(desk.wrapper.text()).not.toContain('Give your work a brand home');
  });
});

describe('Overview reads', () => {
  it('asks for the design totals beside the workspace reads and stops them on leave', async () => {
    const pending = new Set(['brands', 'media', 'drafts', 'design-documents'].map((read) => `${organization}/${read}`));
    desk = await openDesk(`/organizations/${Org}`, ({ path, signal }) =>
      pending.has(path) ? unanswered(signal) : undefined,
    );
    const totals = desk.requests.filter(({ path }) => path === `${organization}/design-documents`);
    expect(totals.map(({ search }) => search)).toEqual([
      '?kind=catalogue&limit=1&offset=0',
      '?kind=business-card&limit=1&offset=0',
    ]);

    await desk.router.push(`/organizations/${Org}/sourcing`);
    await flushPromises();

    expect(totals.map(({ signal }) => signal?.aborted)).toEqual([true, true]);
  });
});

describe('the frame', () => {
  it('keeps the page and its edit when only the fragment changes, as the skip link does', async () => {
    desk = await openDesk(`/organizations/${Org}/brands`);
    const name = desk.wrapper.get<HTMLInputElement>('main input');
    await name.setValue('Ocharo Atelier');

    await desk.router.push(`/organizations/${Org}/brands#app-shell-main`);
    await flushPromises();

    expect(confirmation.value).toBeNull();
    expect(desk.wrapper.get<HTMLInputElement>('main input').element).toBe(name.element);
    expect(name.element.value).toBe('Ocharo Atelier');
  });

  it('loads the current build at the asked address when a page could not open and is retried', async () => {
    desk = await openDesk(`/organizations/${Org}/brands`);
    const address = `/organizations/${Org}/broken`;
    desk.router.addRoute(DeskLayoutRoute, {
      path: 'organizations/:organizationId/broken',
      component: () => Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
    });
    await desk.router.push(address).catch(() => undefined);
    await flushPromises();
    expect(window.location.pathname).toBe(`/organizations/${Org}/brands`);

    await button('Retry').trigger('click');

    expect(reloadOnChunkError).toHaveBeenCalledOnce();
    expect(window.location.pathname).toBe(address);
  });
});
