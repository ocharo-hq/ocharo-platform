import { flushPromises } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createSourcingApi } from '@/integration/sourcing/SourcingApi';

import { FakeRequest } from './helpers/FakeRequest';

const organizationId = '22222222-2222-4222-8222-222222222222';
const options = { supplierId: null, capture: 'original' as const, caption: '' };
const MebibyteBytes = 1024 * 1024;
const stored = {
  data: {
    media: {
      id: 'media-1',
      sha256: 'a'.repeat(64),
      contentType: 'image/jpeg',
      byteSize: 1,
      hasThumbnail: true,
      capture: 'original',
      originalName: 'rack.jpg',
      caption: '',
      hasLocation: false,
      revision: 1,
      createdAt: '2026-10-08T00:00:00Z',
      updatedAt: '2026-10-08T00:00:00Z',
    },
    duplicate: false,
    nearDuplicateIds: [],
  },
};

const photo = (size = 1) => {
  const file = new File(['x'], 'rack.jpg', { type: 'image/jpeg' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};
const signal = () => new AbortController().signal;

afterEach(() => {
  FakeRequest.sent = [];
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('sourcing upload transport', () => {
  async function upload(onProgress = vi.fn(), session: Parameters<typeof createSourcingApi>[1] = {}) {
    vi.stubGlobal('XMLHttpRequest', FakeRequest);
    const pending = createSourcingApi(() => 'token', session).uploadMedia(
      organizationId,
      photo(),
      options,
      signal(),
      onProgress,
    );
    await flushPromises();
    return { pending, request: FakeRequest.sent[0]! };
  }

  it('sends the file with the CSRF token, reports the bytes sent and reads the answer', async () => {
    const onProgress = vi.fn();
    const { pending, request } = await upload(onProgress);
    expect(request.method).toBe('POST');
    expect(request.url).toBe(`/api/organizations/${organizationId}/sourcing/media`);
    expect(request.headers['x-csrf-token']).toBe('token');
    expect(request.headers['content-type']).toBeUndefined();
    expect((request.body as FormData).get('capture')).toBe('original');
    request.upload.dispatchEvent(new ProgressEvent('progress', { lengthComputable: true, loaded: 5, total: 10 }));
    expect(onProgress).toHaveBeenCalledWith(5, 10);
    request.answer(200, stored);
    const result = await pending;
    expect(result.ok && result.value.media.id).toBe('media-1');
  });

  it('keeps the server reason of a refusal and reports an expired session', async () => {
    const refused = await upload();
    refused.request.answer(413, { status: 413, detail: 'The file is too large.' });
    const result = await refused.pending;
    expect(!result.ok && [result.failure.status, result.failure.problem?.detail]).toEqual([
      413,
      'The file is too large.',
    ]);

    FakeRequest.sent = [];
    const onUnauthorized = vi.fn();
    const expired = await upload(vi.fn(), { onUnauthorized });
    expired.request.answer(401, { status: 401 });
    await expired.pending;
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });
});

describe('sourcing request limits', () => {
  /** Puts the request limit on faked timers, so no test waits on the clock. */
  function fakeLimits(): void {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException('Too slow.', 'TimeoutError')), ms);
      return controller.signal;
    });
  }
  async function expectLimit(
    request: () => Promise<{ ok: boolean; failure?: { code: string } }>,
    ms: number,
  ): Promise<void> {
    fakeLimits();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );
    vi.stubGlobal('XMLHttpRequest', FakeRequest);
    let settled: { ok: boolean; failure?: { code: string } } | undefined;
    void request().then((result) => {
      settled = result;
    });
    await vi.advanceTimersByTimeAsync(ms - 1);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toMatchObject({ ok: false, failure: { code: 'timeout' } });
  }
  const api = () => createSourcingApi(() => '');

  it('ends a read after 30 seconds', () => expectLimit(() => api().mediaSummary(organizationId, signal()), 30_000));
  it('ends a JSON write after 30 seconds', () =>
    expectLimit(() => api().assignMedia(organizationId, ['media-1'], null, signal()), 30_000));
  // 30 s plus 5 MiB, or 64 MiB, at a third of 32 KiB/s: three uploads share the slowest uplink.
  it.each([
    [5 * MebibyteBytes, 510_000],
    [64 * MebibyteBytes, 6_174_000],
  ])('gives an upload of %i bytes %i ms when its progress is unknown', (size, ms) =>
    expectLimit(() => api().uploadMedia(organizationId, photo(size), options, signal()), ms),
  );
});
