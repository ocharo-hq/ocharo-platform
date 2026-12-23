import { afterEach, describe, expect, it, vi } from 'vitest';

import { createSourcingApi } from '@/integration/sourcing/SourcingApi';

import { storedFile, supplierRow } from './helpers/Sourcing';

const signal = () => new AbortController().signal;
const api = () => createSourcingApi(() => 'token');
const page = { limit: 1, offset: 0 };
const answer = (response: Response) => {
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() => Promise.resolve(response));
  vi.stubGlobal('fetch', fetch);
  return fetch;
};
afterEach(() => vi.unstubAllGlobals());

describe('a sourcing page', () => {
  it('carries the size of the whole list', async () => {
    answer(Response.json({ data: [supplierRow(1)] }, { headers: { 'X-Total-Count': '340' } }));
    const suppliers = await api().listSuppliers('org', { query: '', stage: '', ...page }, signal());
    expect(suppliers).toEqual({ ok: true, value: { items: [supplierRow(1)], total: 340 } });

    answer(Response.json({ data: [storedFile(1)] }, { headers: { 'X-Total-Count': '0012' } }));
    const media = await api().listMedia('org', { kind: 'all' }, page, signal());
    expect(media.ok && media.value.total).toBe(12);
  });

  it.each([undefined, '', 'many', '-1', '1.5'])('has no size when the answer names %s', async (header) => {
    answer(Response.json({ data: [] }, header === undefined ? {} : { headers: { 'X-Total-Count': header } }));
    const media = await api().listMedia('org', { kind: 'all' }, page, signal());
    expect(media).toEqual({ ok: true, value: { items: [], total: null } });
  });
});

describe('the check of one stored file', () => {
  it('asks for one byte and follows no link to WoD Files', async () => {
    const redirect = { type: 'opaqueredirect', ok: false, status: 0, headers: new Headers() } as Response;
    const fetch = answer(redirect);
    expect((await api().checkMedia('org', 'media-1', signal())).ok).toBe(true);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('/api/organizations/org/sourcing/media/media-1/content');
    expect(init.redirect).toBe('manual');
    expect(new Headers(init.headers).get('Range')).toBe('bytes=0-0');
  });

  it('gives the status of a file that cannot be read now', async () => {
    answer(Response.json({ status: 503 }, { status: 503 }));
    const result = await api().checkMedia('org', 'media-1', signal());
    expect(!result.ok && result.failure.status).toBe(503);
  });
});
