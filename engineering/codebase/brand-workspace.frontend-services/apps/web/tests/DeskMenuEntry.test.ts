import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadOcharoApps } from '@/application/common/hooks/UseOcharoApps';
import { ocharoApps } from '@/domain/common/models/OcharoApps';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Resolves the menu a production build shows at `origin` for the settings the API serves. */
async function menuAt(origin: string, settings: Record<string, string>) {
  vi.stubEnv('DEV', false);
  vi.stubGlobal('location', new URL('/organizations/org/products?tab=1#images', origin));
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(Response.json(settings))),
  );
  return ocharoApps((await loadOcharoApps()).addresses).map((app) => [app.key, app.url]);
}

describe('Desk in its own app menu', () => {
  it('stays there when no address is set for it, at the address it runs on', async () => {
    expect(
      await menuAt('https://desk.example.test', { OCHARO_STUDIO_URL: 'https://studio.example.test/studio' }),
    ).toEqual([
      ['desk', 'https://desk.example.test/'],
      ['studio', 'https://studio.example.test/studio'],
    ]);
  });

  it('keeps the configured address over its own', async () => {
    expect(await menuAt('https://preview.example.test', { OCHARO_DESK_URL: 'https://desk.example.test/' })).toEqual([
      ['desk', 'https://desk.example.test/'],
    ]);
  });
});
