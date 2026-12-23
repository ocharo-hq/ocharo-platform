import { afterEach, describe, expect, it, vi } from 'vitest';

import { initialCommerce } from '@/domain/common/models/Commerce';
import { createCommerceApi } from '@/integration/common/CommerceApi';
import { createWorkspaceApi } from '@/integration/common/WorkspaceApi';
import { createSourcingApi } from '@/integration/sourcing/SourcingApi';

const MebibyteBytes = 1024 * 1024;
const signal = () => new AbortController().signal;
const photo = (size: number) => {
  const file = new File(['x'], 'photo.jpg', { type: 'image/jpeg' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Runs one request and returns the time limit it asked for. */
async function limitOf(request: () => Promise<unknown>): Promise<number | undefined> {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(Response.json({ data: [] }))),
  );
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  await request();
  return timeout.mock.calls.at(-1)?.[0];
}

describe('one time limit policy', () => {
  const commerce = () => createCommerceApi(() => 'token');

  it('limits a commerce read and a commerce save to 30 seconds', async () => {
    expect(await limitOf(() => commerce().get('org', 'brand', signal()))).toBe(30_000);
    expect(await limitOf(() => commerce().save('org', 'brand', 1, initialCommerce('Ocharo', 'ocharo'), signal()))).toBe(
      30_000,
    );
  });

  it('gives a catalogue edition time for all its files at 256 kbit/s', async () => {
    const body = new FormData();
    body.append('metadata', '{}');
    body.append('pdf', new Blob([new Uint8Array(2 * MebibyteBytes)]), 'pdf');
    body.append('page-1.png', new Blob([new Uint8Array(MebibyteBytes)]), 'page-1.png');
    const limit = await limitOf(() => commerce().uploadEdition('org', 'brand', body, signal()));
    expect(limit).toBeGreaterThanOrEqual(30_000 + 96_000);
    expect(limit).toBeLessThan(30_000 + 98_000);
  });

  it('gives a Media upload its bytes at 256 kbit/s, and Sourcing three times that, as three share the uplink', async () => {
    const file = photo(5 * MebibyteBytes);
    const media = await limitOf(() => createWorkspaceApi(() => '').uploadMedia('org', file, 'original', signal()));
    const sourcing = await limitOf(() =>
      createSourcingApi(() => '').uploadMedia(
        'org',
        file,
        { supplierId: null, capture: 'original', caption: '' },
        signal(),
      ),
    );
    expect(media).toBe(30_000 + 160_000);
    expect(sourcing).toBe(30_000 + 3 * 160_000);
  });
});
