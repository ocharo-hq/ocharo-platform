import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SavedFiltersWorld } from './helpers/SavedFiltersWorld';

let world: SavedFiltersWorld;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  window.history.replaceState(null, '', '/');
});
afterEach(() => vi.useRealTimers());

const actions: Record<string, () => Promise<unknown> | void> = {
  choose: () => world.choose(),
  'choose, save': () => world.chooseAndSave(),
  'clear all': () => world.clear(),
  'change page': () => world.changePage(),
  'tab left': () => world.leaveTab(),
  'session ends': () => world.endSession(),
  'session ends unseen': () => world.endSessionUnseen(),
  'session renewed unseen': () => world.renewSessionUnseen(),
  'same person signs in': () => world.signIn(world.atTab),
  'another person signs in': () => world.signIn(world.atTab === 'anna' ? 'boris' : 'anna'),
  'saves refused': () => void (world.refuses = 'saves'),
  'everything refused': () => void (world.refuses = 'everything'),
  'outage over': () => {
    world.refuses = 'nothing';
    world.losesAll = false;
  },
  'answer lost': () => void (world.loses = true),
  'answers lost': () => void (world.losesAll = true),
  'saved elsewhere': () => world.saveElsewhere(),
  'link page': () => world.openLink(),
  'save the link': () => world.saveLink(),
  'new tab': () => world.openNewTab(),
  'reads slow': () => world.holdReads(),
  'new tab, slow read': () => {
    world.holdReads();
    return world.openNewTab();
  },
  'reads answer': () => world.answerReads(),
  'reads fail': () => world.answerReads(true),
};

/** Walks the steps in order over a new tab; the rules are checked after each, and again once all is well. */
async function walk(steps: readonly string[]): Promise<void> {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  world = new SavedFiltersWorld();
  await world.start();
  const taken: string[] = [];
  const check = () => expect(world.broken, taken.join(' > ')).toEqual([]);
  try {
    for (const step of steps) {
      taken.push(step);
      await world.take(async () => void (await actions[step]!()));
      check();
    }
    taken.push('end');
    await world.end();
    check();
  } finally {
    world.stop();
    await flushPromises();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
}

describe('a person’s choices step by step: none lost silently, none over a newer one, none with another person', () => {
  it.each([
    [['choose, save', 'session ends', 'change page', 'choose, save', 'same person signs in']],
    [['choose, save', 'session ends', 'choose, save', 'saved elsewhere', 'same person signs in']],
    [['choose, save', 'session ends', 'choose, save', 'change page', 'choose', 'same person signs in']],
    [['choose, save', 'saves refused', 'choose, save', 'change page', 'outage over', 'change page']],
    [['choose, save', 'saves refused', 'choose, save', 'saved elsewhere', 'outage over', 'change page']],
    [['choose, save', 'answer lost', 'choose, save', 'session ends', 'choose', 'same person signs in']],
    [['choose, save', 'session ends unseen', 'choose, save', 'change page', 'same person signs in', 'choose, save']],
    [['choose, save', 'session renewed unseen', 'choose, save', 'saved elsewhere', 'choose, save']],
    [['choose', 'another person signs in', 'choose, save', 'another person signs in', 'choose, save']],
    [['session ends', 'choose, save', 'another person signs in', 'session ends', 'another person signs in']],
    [['choose, save', 'session ends', 'clear all', 'change page', 'saved elsewhere', 'same person signs in']],
    [['saves refused', 'choose, save', 'saved elsewhere', 'outage over', 'tab left', 'change page']],
    [['answer lost', 'choose, save', 'saves refused', 'choose, save', 'outage over', 'change page']],
    [['saves refused', 'choose, save', 'reads slow', 'change page', 'choose, save', 'reads fail', 'saved elsewhere']],
    [['choose, save', 'reads slow', 'change page', 'choose, save', 'reads answer']],
    [['choose, save', 'reads slow', 'new tab', 'reads fail', 'choose, save', 'change page']],
    [['choose, save', 'link page', 'choose, save', 'link page', 'save the link', 'link page', 'clear all']],
    [['answers lost', 'choose, save', 'clear all', 'change page', 'saved elsewhere', 'outage over', 'change page']],
    [['saved elsewhere', 'new tab, slow read', 'choose, save', 'reads answer', 'change page']],
    [['new tab, slow read', 'choose, save', 'choose, save', 'saved elsewhere', 'reads answer', 'change page']],
    [['saved elsewhere', 'new tab, slow read', 'choose, save', 'clear all', 'saved elsewhere', 'reads answer']],
    [['saved elsewhere', 'new tab, slow read', 'choose', 'change page', 'choose, save', 'tab left', 'reads answer']],
    [['saved elsewhere', 'new tab, slow read', 'choose, save', 'session ends', 'reads answer', 'same person signs in']],
  ])('%s', (steps) => walk(steps));

  it('hold on each of 300 random walks', async () => {
    let state = 20261223;
    /** A repeatable random number below `limit`. */
    const below = (limit: number) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return Math.floor((state / 2 ** 32) * limit);
    };
    const names = Object.keys(actions);
    for (let index = 0; index < 300; index += 1)
      await walk(Array.from({ length: 4 + below(8) }, () => names[below(names.length)]!));
  });
});
