import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SavedFiltersWorld } from './helpers/SavedFiltersWorld';

const notSaved = 'Your last filter change was not saved';

let world: SavedFiltersWorld;
/** What the rest of a test looks at: the saves sent from here on. */
let since = 0;
const saves = () => world.saves.slice(since);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  window.history.replaceState(null, '', '/');
  world = new SavedFiltersWorld();
  await world.start();
  await world.chooseAndSave('fair');
  since = world.saves.length;
});
afterEach(async () => {
  world.stop();
  await flushPromises();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('a page opened after the session ended', () => {
  beforeEach(async () => {
    await world.endSession();
    await world.closePage();
  });

  it('shows the set last answered, so a choice made on it adds to that set', async () => {
    await world.openPage();
    expect(world.shown).toBe('fair');

    await world.chooseAndSave('fair', 'market');
    await world.signIn('anna');

    expect(world.stored).toBe('fair,market');
    expect(world.told).toEqual([]);
  });

  it('shows what was saved elsewhere meanwhile once its person is back', async () => {
    await world.openPage();
    await world.saveElsewhere('runway');

    await world.signIn('anna');

    expect(world.shown).toBe('runway');
    expect(saves()).toEqual([]);
  });
});

describe('a choice kept while the session was over', () => {
  it('gives way to a set saved elsewhere since, and the person is told', async () => {
    await world.endSession();
    await world.chooseAndSave('fair', 'market');
    await world.saveElsewhere('runway');

    await world.signIn('anna');

    expect(world.stored).toBe('runway');
    expect(world.shown).toBe('runway');
    expect(world.told).toEqual([notSaved]);
  });

  it('gives way as quietly as it came when the person had taken it back', async () => {
    await world.endSession();
    await world.chooseAndSave('fair', 'market');
    await world.chooseAndSave('fair');
    await world.saveElsewhere('runway');

    await world.signIn('anna');

    expect(world.shown).toBe('runway');
    expect(world.told).toEqual([]);
    expect(saves()).toEqual([]);
  });

  it('is told about on a page without filters too', async () => {
    await world.endSession();
    await world.chooseAndSave('fair', 'market');
    await world.closePage();
    await world.saveElsewhere('runway');

    await world.signIn('anna');

    expect(world.stored).toBe('runway');
    expect(world.told).toEqual([notSaved]);
  });

  it('is not older than this tab’s own save whose answer was lost', async () => {
    world.loses = true;
    await world.chooseAndSave('fair', 'market');
    expect(world.stored).toBe('fair,market');
    await world.endSession();
    await world.chooseAndSave('fair', 'market', 'runway');

    await world.signIn('anna');

    expect(world.stored).toBe('fair,market,runway');
    expect(world.told).toEqual([]);
  });
});

describe('a choice whose save was refused', () => {
  it('stands on the next page and is saved as that one opens', async () => {
    world.refuses = 'saves';
    await world.chooseAndSave('fair', 'market');
    await world.closePage();
    await world.openPage();
    expect(world.shown).toBe('fair,market');

    world.refuses = 'nothing';
    await world.closePage();
    await world.openPage();

    expect(world.shown).toBe('fair,market');
    expect(world.stored).toBe('fair,market');
  });

  it('gives way to the stored set when that was never read, as nothing tells which is newer', async () => {
    world.refuses = 'everything';
    await world.signIn('boris');
    world.rows.set('boris', { ...world.rows.get('anna')!, step: 0 });
    await world.chooseAndSave('market');

    world.refuses = 'nothing';
    await world.closePage();
    await world.openPage();

    expect(world.shown).toBe('fair');
    expect(world.told).toEqual([notSaved]);
  });

  it('goes out as the tab is left, naming what it was made over, so it never lands on a newer set', async () => {
    world.refuses = 'saves';
    await world.chooseAndSave('fair', 'market');
    world.refuses = 'nothing';
    await world.saveElsewhere('runway');

    await world.leaveTab();

    expect(saves().at(-1)).toEqual({ cities: 'fair,market', expectedRevision: 1, status: 409 });
    expect(world.stored).toBe('runway');
  });
});

describe('a choice made just now', () => {
  it('is saved once the tab knows its person signed in again in another one', async () => {
    await world.renewSessionUnseen();

    await world.chooseAndSave('fair', 'market');

    expect(saves().map(({ expectedRevision, status }) => [expectedRevision, status])).toEqual([
      [1, 400],
      [1, 200],
    ]);
    expect(world.stored).toBe('fair,market');
  });

  it('is no longer the newest after the device slept over it', async () => {
    await world.choose('fair', 'market');
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3_600_000);
    world.rows.set('anna', { ...world.rows.get('anna')!, revision: 2, from: 'elsewhere' });

    await world.pause();

    expect(world.told).toEqual([notSaved]);
    expect(world.shown).toBe(world.stored);
  });
});
