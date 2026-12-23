import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SavedFiltersWorld } from './helpers/SavedFiltersWorld';

let world: SavedFiltersWorld;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  window.history.replaceState(null, '', '/');
  world = new SavedFiltersWorld();
  await world.start();
  await world.chooseAndSave('fair');
});
afterEach(async () => {
  world.stop();
  await flushPromises();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Leaves the next save stored and unanswered until the page cuts it off. */
function hangNextSave(): void {
  const serve = globalThis.fetch;
  let isHung = false;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await serve(input, init);
    if (init?.method !== 'PUT' || isHung) return response;
    isHung = true;
    return new Promise<Response>((_, reject) =>
      init.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))),
    );
  });
}

describe('two saves that were never answered', () => {
  it('keep the newest choice when the older of them had landed', async () => {
    world.loses = true;
    await world.chooseAndSave('fair', 'market');
    world.refuses = 'saves';
    await world.chooseAndSave('fair', 'market', 'runway');
    world.refuses = 'nothing';

    await world.changePage();

    expect(world.stored).toBe('fair,market,runway');
    expect(world.told).toEqual([]);
  });

  it('keep it when the older was cut off as the tab was left', async () => {
    hangNextSave();
    await world.chooseAndSave('fair', 'market');
    await world.choose('fair', 'market', 'runway');
    world.refuses = 'saves';
    await world.leaveTab();
    world.refuses = 'nothing';

    await world.changePage();

    expect(world.stored).toBe('fair,market,runway');
    expect(world.told).toEqual([]);
  });
});

describe('a choice made while an older kept one is read about, and that read fails', () => {
  /** A choice is kept; a new page reads about it, another is made meanwhile and the read fails. */
  async function pickDuringFailedRead(savesFail: boolean): Promise<void> {
    world.refuses = 'saves';
    await world.chooseAndSave('fair', 'market');
    world.holdReads();
    await world.closePage();
    await world.openPage();
    await world.chooseAndSave('fair', 'market', 'runway');
    if (!savesFail) world.refuses = 'nothing';
    await world.answerReads(true);
  }

  it('goes out all the same', async () => {
    await pickDuringFailedRead(false);

    expect(world.stored).toBe('fair,market,runway');
  });

  it('never replaces a newer set as the tab closes, when its own save failed too', async () => {
    await pickDuringFailedRead(true);
    world.refuses = 'nothing';
    await world.saveElsewhere('phone');

    await world.leaveTab();

    expect(world.stored).toBe('phone');
    expect(world.saves.at(-1)).toEqual({ cities: 'fair,market,runway', expectedRevision: 1, status: 409 });
  });
});
