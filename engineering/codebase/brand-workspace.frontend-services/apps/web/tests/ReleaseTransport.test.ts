import { afterEach, describe, expect, it, vi } from 'vitest';

import { createCommerceApi } from '@/integration/common/CommerceApi';

import { savedDraft } from './helpers/Commerce';

const signal = () => new AbortController().signal;
const release = { id: 'release-1', revision: 1, isLive: true, snapshot: savedDraft().snapshot };
/** Answers every request with `body`, and gives what was sent. */
function answering(body: unknown, status = 200) {
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() =>
    Promise.resolve(Response.json(body, { status })),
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
    const request = answering({ data: release });
    const result = await createCommerceApi(() => 'token').activate('org', 'brand', 'release-1', signal());
    expect(request.method()).toBe('POST');
    expect(request.url()).toBe('/api/organizations/org/brands/brand/commerce/releases/release-1/activate');
    expect(result.ok && result.value.id).toBe('release-1');
  });

  it('read which release is live from the list, and refuse a list that does not say', async () => {
    const api = createCommerceApi(() => 'token');
    answering({ data: [{ ...release, isLive: false }, release] });
    const listed = await api.releases('org', 'brand', signal());
    expect(listed.ok && listed.value.map((item) => item.isLive)).toEqual([false, true]);

    answering({ data: [{ ...release, isLive: undefined }] });
    const refused = await api.releases('org', 'brand', signal());
    expect(!refused.ok && refused.failure.code).toBe('protocol');
  });
});
