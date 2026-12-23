import { describe, expect, it, vi } from 'vitest';

import { card, choose, control, mountTrends, pageText, press, settle, shownCards } from './helpers/TrendsApp';
import { serveTrends, video } from './helpers/TrendsServer';

describe('Saving a review', () => {
  it('writes the status and the note over the version read, and confirms it', async () => {
    const server = serveTrends();
    const { toasts } = await mountTrends('/review');
    expect(card('v1').save().disabled).toBe(true);
    await card('v1').choose('Useful');
    await card('v1').type('Keep the turn');
    expect(card('v1').text()).toContain('Unsaved');

    await card('v1').submit();

    expect(server.sent('videos')).toHaveLength(1);
    expect(server.sent('save')).toHaveLength(1);
    expect(server.sent('save')[0]).toMatchObject({ method: 'PUT', path: '/api/trends/review/videos/v1' });
    expect(server.sent('save')[0]!.body).toEqual({ status: 'useful', note: 'Keep the turn', updatedAt: null });
    expect(server.sent('save')[0]!.headers.get('X-Csrf-Token')).toBe('csrf-token');
    expect(toasts).toEqual(['Review saved.']);
    expect(card('v1').text()).not.toContain('Unsaved');
    expect(card('v1').save().disabled).toBe(true);
  });

  it('saves from the note with the keyboard', async () => {
    const server = serveTrends();
    await mountTrends('/review');
    await card('v1').type('Keyboard');

    card('v1')
      .note()
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }));
    await settle();

    expect(server.sent('save').map((request) => request.body)).toEqual([
      { status: 'unreviewed', note: 'Keyboard', updatedAt: null },
    ]);
  });

  it('sends a null version on a first review, then the version that save returned', async () => {
    const server = serveTrends();
    await mountTrends('/review');
    await card('v1').type('First');
    await card('v1').submit();
    const version = server.videos[0]!.updatedAt;
    await card('v1').type('Second');

    await card('v1').submit();

    expect(version).not.toBeNull();
    expect(server.sent('save').map((request) => request.body)).toEqual([
      { status: 'unreviewed', note: 'First', updatedAt: null },
      { status: 'unreviewed', note: 'Second', updatedAt: version },
    ]);
  });

  it.each([
    [500, 'Could not save the review. Try again.'],
    [403, 'Your account does not have permission to save reviews.'],
    [404, 'This video is no longer on the review board.'],
    [409, 'Could not save the review. Try again.'],
  ])('keeps the draft when the server answers %i', async (status, message) => {
    const server = serveTrends();
    const { toasts } = await mountTrends('/review');
    server.failures.set('save', status);
    await card('v1').type('Still here');

    await card('v1').submit();

    expect(toasts).toEqual([message]);
    expect(card('v1').note().value).toBe('Still here');
    expect(card('v1').text()).toContain('Unsaved');
  });

  it('is not undone by a refresh that started before it', async () => {
    const server = serveTrends();
    await mountTrends('/review');
    await card('v1').type('Saved during a refresh');
    const release = server.holdNext('videos');
    await press('Refresh');
    await card('v1').submit();

    release();
    await settle();

    expect(card('v1').note().value).toBe('Saved during a refresh');
    expect(card('v1').save().disabled).toBe(true);
  });

  it('says so when the video left the board', async () => {
    const server = serveTrends();
    const { toasts } = await mountTrends('/review');
    await card('v1').type('Gone');
    server.videos = server.videos.slice(1);

    await card('v1').submit();

    expect(toasts).toEqual(['This video is no longer on the review board.']);
    expect(card('v1').text()).toContain('Unsaved');
  });

  it('gives up when the server refuses a version that did not move', async () => {
    const server = serveTrends();
    const { toasts } = await mountTrends('/review');
    await card('v1').choose('Useful');
    const answer = globalThis.fetch;
    let puts = 0;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method !== 'PUT') return answer(input, init);
      // Bounded, so a client that keeps resending fails the test instead of hanging it.
      const status = ++puts < 5 ? 409 : 500;
      return Response.json({ code: 'Conflict', current: server.videos[0] }, { status });
    });

    await card('v1').submit();

    expect(puts).toBe(1);
    expect(toasts).toEqual(['Could not save the review. Try again.']);
  });
});

describe('A note someone else saved meanwhile', () => {
  it('is kept when only the status changed here', async () => {
    const server = serveTrends();
    const { toasts } = await mountTrends('/review');
    await card('v1').choose('Skipped');
    server.write('v1', { note: 'Written by B' });

    await card('v1').submit();

    expect(server.sent('save').at(-1)!.body).toMatchObject({ status: 'skipped', note: 'Written by B' });
    expect(toasts).toEqual(['Review saved. A newer note was kept.']);
    expect(card('v1').note().value).toBe('Written by B');
  });

  it('keeps the other reviewer’s status when only the note changed here', async () => {
    const server = serveTrends();
    await mountTrends('/review');
    await card('v1').type('Mine');
    server.write('v1', { status: 'useful' });

    await card('v1').submit();

    expect(pageText()).not.toContain('Overwrite the newer note?');
    expect(server.sent('save')).toHaveLength(2);
    expect(server.videos[0]).toMatchObject({ status: 'useful', note: 'Mine' });
  });

  it('is replaced only after the person says so, on the version the refusal carried', async () => {
    const server = serveTrends();
    await mountTrends('/review');
    await card('v1').type('Written by A');
    server.write('v1', { note: 'Written by B' });
    const version = server.videos[0]!.updatedAt;

    await card('v1').submit();

    expect(pageText()).toContain('Overwrite the newer note?');
    expect(pageText()).toContain('Someone saved “Video 1” while you were editing. Their note: Written by B');

    await press('Cancel');

    expect(server.videos[0]!.note).toBe('Written by B');
    expect(card('v1').note().value).toBe('Written by A');
    expect(card('v1').text()).toContain('Saved note: Written by B');

    await card('v1').submit();

    expect(server.sent('save')).toHaveLength(1);
    await press('Overwrite');

    expect(server.sent('videos')).toHaveLength(1);
    expect(server.sent('save')).toHaveLength(2);
    expect(server.sent('save')[1]!.body).toEqual({ status: 'unreviewed', note: 'Written by A', updatedAt: version });
    expect(card('v1').text()).not.toContain('Saved note');
  });

  it('is named by who saved it, on the question and on the card', async () => {
    const server = serveTrends();
    await mountTrends('/review');
    await card('v1').type('Written by A');
    server.write('v1', { note: 'Written by Sam', reviewer: { subject: 'sam-sub', name: 'Sam' } });

    await card('v1').submit();

    expect(pageText()).toContain('Sam saved “Video 1” while you were editing.');
    await press('Cancel');
    expect(card('v1').text()).toContain('Saved note from Sam: Written by Sam');
  });

  it('stays on the card when a refresh that started before the refusal answers late', async () => {
    const server = serveTrends();
    await mountTrends('/review');
    await card('v1').type('Written by A');
    const release = server.holdNext('videos');
    await press('Refresh');
    server.write('v1', { note: 'Written by B' });
    await card('v1').submit();
    await press('Cancel');

    release();
    await settle();

    expect(card('v1').text()).toContain('Saved note: Written by B');
  });

  it('can be taken in place of the typed one', async () => {
    const server = serveTrends();
    await mountTrends('/review');
    await card('v1').type('Written by A');
    server.write('v1', { note: 'Written by B' });
    await card('v1').submit();
    await press('Cancel');

    await press('Use saved note');

    expect(card('v1').note().value).toBe('Written by B');
    expect(card('v1').text()).not.toContain('Unsaved');
  });

  it('asks again after each of two refusals in a row', async () => {
    const server = serveTrends();
    await mountTrends('/review');
    await card('v1').type('Written by A');
    server.write('v1', { note: 'First from B' });
    await card('v1').submit();
    server.write('v1', { note: 'Second from B', status: 'useful' });
    const version = server.videos[0]!.updatedAt;

    await press('Overwrite');

    expect(server.sent('save')).toHaveLength(2);
    expect(server.videos[0]!.note).toBe('Second from B');
    expect(pageText()).toContain('Their note: Second from B');

    await press('Overwrite');

    expect(server.sent('save')[2]!.body).toEqual({ status: 'useful', note: 'Written by A', updatedAt: version });
    expect(server.videos[0]!.note).toBe('Written by A');
  });

  it('asks again, and sends the status stored now, when only it changed while the question was open', async () => {
    const server = serveTrends();
    await mountTrends('/review');
    await card('v1').type('Written by A');
    server.write('v1', { note: 'From B' });
    await card('v1').submit();
    server.write('v1', { note: 'From B', status: 'useful' });

    await press('Overwrite');

    expect(pageText()).toContain('Their note: From B');
    await press('Overwrite');

    expect(server.videos[0]).toMatchObject({ status: 'useful', note: 'Written by A' });
  });

  it('asks again for each of two cards saved before either answer', async () => {
    const server = serveTrends();
    await mountTrends('/review');
    await card('v1').type('A1');
    await card('v2').type('A2');
    server.write('v1', { note: 'B1' });
    server.write('v2', { note: 'B2' });
    const release = server.hold('save');
    card('v1').save().click();
    card('v2').save().click();
    await settle();
    release();
    await settle();

    expect(pageText()).toContain('B1');
    await press('Overwrite');
    expect(pageText()).toContain('B2');
    await press('Cancel');

    expect(server.sent('save').map((request) => request.path.split('/').at(-1))).toEqual(['v1', 'v2', 'v1']);
    expect(server.videos.map((current) => current.note)).toEqual(['A1', 'B2', '']);
    expect(card('v2').save().disabled).toBe(false);
  });
});

describe('After a save', () => {
  it('moves the keyboard to the next video', async () => {
    serveTrends();
    await mountTrends('/review');
    await card('v1').type('Done');

    await card('v1').submit();

    expect(document.activeElement).toBe(card('v2').status());
  });

  it('follows the next video when the saved one leaves the filter', async () => {
    serveTrends();
    await mountTrends('/review');
    await choose(control('Status'), 'Unreviewed');
    await card('v2').choose('Useful');

    await card('v2').submit();

    expect(shownCards()).toEqual(['v1', 'v3']);
    expect(document.activeElement).toBe(card('v3').status());
  });

  it('turns the page after the last card on it', async () => {
    serveTrends({ videos: Array.from({ length: 30 }, (_, index) => video(index + 1)) });
    await mountTrends('/review');
    await card('v24').type('Last on the page');

    await card('v24').submit();

    expect(shownCards()[0]).toBe('v25');
    expect(document.activeElement).toBe(card('v25').status());
  });

  it('leaves the keyboard where the person moved it', async () => {
    const server = serveTrends();
    await mountTrends('/review');
    await card('v1').type('Slow');
    const release = server.hold('save');
    await card('v1').submit();
    card('v3').note().focus();

    release();
    await settle();

    expect(document.activeElement).toBe(card('v3').note());
  });
});
