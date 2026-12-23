import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { savedSet } from './helpers/EventsServer';
import { SavedFiltersWorld } from './helpers/SavedFiltersWorld';

const notSaved = 'Your last filter change was not saved';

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

/** Picks one more city than the page shows. */
const pickOneMore = (city: string) => world.chooseAndSave(...world.shown.split(',').filter(Boolean), city);

describe('a pick made while the page is still reading', () => {
  it('adds to the set the tab holds, which the page shows before the read answers', async () => {
    world.holdReads();
    await world.changePage();
    expect(world.shown).toBe('fair');

    await pickOneMore('market');
    await world.answerReads();

    expect(world.stored).toBe('fair,market');
    expect(world.told).toEqual([]);
  });

  it('adds to the unsaved choice the tab holds, shown while the read for it is still out', async () => {
    world.refuses = 'saves';
    await pickOneMore('market');
    world.refuses = 'nothing';
    world.holdReads();

    await world.closePage();
    await world.openPage();
    expect(world.shown).toBe('fair,market');
    await pickOneMore('runway');
    await world.answerReads();

    expect(world.stored).toBe('fair,market,runway');
    expect(world.told).toEqual([]);
  });
});

describe('a pick made before a first read whose answer is already old', () => {
  /** Answers each read with what the server held when it arrived, and only once `answer` is called. */
  function delayAnswers(): () => void {
    const serve = globalThis.fetch;
    let answer!: () => void;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await serve(input, init);
      if (init?.method !== 'PUT') await answered;
      return response;
    });
    return answer;
  }

  it('is laid over the newer set too, when its write is refused as stale', async () => {
    const answer = delayAnswers();
    await world.openNewTab();
    await pickOneMore('market');
    await world.saveElsewhere('runway');

    answer();
    await flushPromises();

    expect(world.saves.at(-1)).toMatchObject({ cities: 'market', expectedRevision: 2, status: 200 });
    expect(world.rows.get('anna')!.filters).toEqual(savedSet({ cities: ['market'], kinds: ['k-runway'] }));
    expect(world.shown).toBe('market');
  });
});

describe('a pick made after a first read that failed', () => {
  async function newTabWhoseReadFails(): Promise<void> {
    world.holdReads();
    await world.openNewTab();
    await world.answerReads(true);
  }

  it('gives way to the stored set, which the page shows, and the person is told', async () => {
    await newTabWhoseReadFails();

    await world.chooseAndSave('market');

    expect(world.stored).toBe('fair');
    expect(world.shown).toBe('fair');
    expect(world.told).toEqual([notSaved]);
  });

  it('is kept back when the read fails before it is sent', async () => {
    world.holdReads();
    await world.openNewTab();
    await world.choose('market');
    await world.answerReads(true);

    await world.pause();

    expect(world.stored).toBe('fair');
    expect(world.told).toEqual([notSaved]);
  });

  it('is saved once a later read shows that nothing is stored', async () => {
    world.rows.delete('anna');
    await newTabWhoseReadFails();

    await world.chooseAndSave('market');

    expect(world.stored).toBe('market');
    expect(world.told).toEqual([]);
  });
});
