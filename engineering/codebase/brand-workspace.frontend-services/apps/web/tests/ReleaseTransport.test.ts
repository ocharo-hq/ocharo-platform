import { afterEach, describe, expect, it, vi } from 'vitest';

import { createCommerceApi } from '@/integration/common/CommerceApi';

import { savedDraft } from './helpers/Commerce';

const signal = () => new AbortController().signal;
const listed = { id: 'release-1', revision: 1, isLive: true };
const release = { ...listed, snapshot: savedDraft().snapshot };
/** Answers every request with `body`, and gives what was sent. */
function answering(body: unknown, status = 200, headers: Record<string, string> = {}) {
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() =>
    Promise.resolve(Response.json(body, { status, headers })),
  );
  vi.stubGlobal('fetch', fetch);
  return {
    url: () => fetch.mock.calls[0]![0],
    method: () => fetch.mock.calls[0]![1].method,
    sent: () => JSON.parse(String(fetch.mock.calls[0]![1].body)) as unknown,
  };
}
afterEach(() => vi.unstubAllGlobals());

describe('the release requests', () => {
  it('send what the caller chose: the revision, the note, the editions to approve and the removals', async () => {
    const api = createCommerceApi(() => 'token');
    const input = { expectedRevision: 3, note: 'Note', editionIds: ['summer', 'winter'], allowRemovals: false };
    let request = answering({ data: release });
    expect((await api.publish('org', 'brand', input, signal())).ok).toBe(true);
    expect(request.url()).toBe('/api/organizations/org/brands/brand/commerce/releases');
    expect(request.sent()).toEqual(input);

    request = answering({ data: release });
    await api.publishEdition('org', 'brand', 'edition', { ...input, allowRemovals: true }, signal());
    expect(request.url()).toBe('/api/organizations/org/brands/brand/commerce/catalogue-editions/edition/publish');
    expect(request.sent()).toEqual({ ...input, allowRemovals: true });
  });

  it('make an earlier release live', async () => {
    const request = answering({ data: { ...listed, activatedBy: 'Second owner' } });
    const result = await createCommerceApi(() => 'token').activate('org', 'brand', 'release-1', signal());
    expect(request.method()).toBe('POST');
    expect(request.url()).toBe('/api/organizations/org/brands/brand/commerce/releases/release-1/activate');
    expect(result.ok && result.value).toMatchObject({ id: 'release-1', activatedBy: 'Second owner' });
  });

  it('read which release is live from the list, and refuse a list that does not say', async () => {
    const api = createCommerceApi(() => 'token');
    const request = answering({ data: [{ ...listed, isLive: false }, listed] }, 200, { 'X-Total-Count': '42' });
    const page = await api.releases('org', 'brand', { limit: 20, offset: 40 }, signal());
    expect(request.url()).toBe('/api/organizations/org/brands/brand/commerce/releases?limit=20&offset=40');
    expect(page.ok && page.value.items.map((item) => item.isLive)).toEqual([false, true]);
    expect(page.ok && page.value.total).toBe(42);

    answering({ data: [{ ...listed, isLive: undefined }] });
    const refused = await api.releases('org', 'brand', { limit: 20, offset: 0 }, signal());
    expect(!refused.ok && refused.failure.code).toBe('protocol');
  });

  it('read one release with what it published', async () => {
    const api = createCommerceApi(() => 'token');
    const request = answering({ data: release });
    const read = await api.release('org', 'brand', 'release-1', signal());
    expect(request.url()).toBe('/api/organizations/org/brands/brand/commerce/releases/release-1');
    expect(read.ok && read.value.snapshot.slug).toBe('ocharo');

    answering({ data: listed });
    const refused = await api.release('org', 'brand', 'release-1', signal());
    expect(!refused.ok && refused.failure.code).toBe('protocol');
  });
});
