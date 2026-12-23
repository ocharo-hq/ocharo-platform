import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSourcingApi } from '@/integration/sourcing/SourcingApi';

import { FakeRequest } from './helpers/FakeRequest';
import { storedFile } from './helpers/Sourcing';

const photo = new File(['x'], 'rack.jpg', { type: 'image/jpeg' });
Object.defineProperty(photo, 'size', { value: 3 * 1024 * 1024 });
const options = { supplierId: null, capture: 'original' as const, caption: '' };
const stored = { data: { media: storedFile(1), duplicate: false, nearDuplicateIds: [] } };

type Answer = { ok: boolean; failure?: { code: string } };
let settled: Answer | undefined;
let request: FakeRequest;
const move = (loaded: number) =>
  request.upload.dispatchEvent(new ProgressEvent('progress', { lengthComputable: true, loaded, total: photo.size }));

beforeEach(async () => {
  settled = undefined;
  FakeRequest.sent = [];
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException('Too slow.', 'TimeoutError')), ms);
    return controller.signal;
  });
  vi.stubGlobal('XMLHttpRequest', FakeRequest);
  void createSourcingApi(() => 'token')
    .uploadMedia('org', photo, options, new AbortController().signal, vi.fn())
    .then((result) => {
      settled = result;
    });
  await flushPromises();
  request = FakeRequest.sent[0]!;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('an upload whose progress is known', () => {
  it('goes on as long as bytes leave, however slowly', async () => {
    for (let sent = 1; sent <= 20; sent += 1) {
      await vi.advanceTimersByTimeAsync(50_000);
      move(sent * 1000);
    }
    expect(settled).toBeUndefined();
    request.answer(200, stored);
    await flushPromises();
    expect(settled?.ok).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ends after a minute without a byte', async () => {
    await vi.advanceTimersByTimeAsync(30_000);
    move(1000);
    await vi.advanceTimersByTimeAsync(40_000);
    move(1000);
    await vi.advanceTimersByTimeAsync(19_999);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toMatchObject({ ok: false, failure: { code: 'timeout' } });
  });
});
