import { describe, expect, it, vi } from 'vitest';
import { createSyncChannel } from '@wod-sdk-beta/fe/foundation/channels';

import { identityBridge } from '../src/integration/trends/TrendsApi';
import { card, mountTrends, pageText, press, settle, shownCards } from './helpers/TrendsApp';
import { OtherSession, EditorSession, SignedOutSession, serveTrends, video } from './helpers/TrendsServer';

/** Types a note, ends the session on the server, then presses Save. */
async function expireOnSave() {
  const server = serveTrends();
  const app = await mountTrends('/review');
  await card('v1').type('A long note');
  server.session = SignedOutSession;
  await card('v1').submit();
  return { server, ...app };
}

describe('A session that ends while a review is written', () => {
  it('keeps the cards and the note under a sign-in notice, with no error toast', async () => {
    const { server, toasts } = await expireOnSave();

    expect(shownCards()).toEqual(['v1', 'v2', 'v3']);
    expect(card('v1').note().value).toBe('A long note');
    expect(card('v1').save().disabled).toBe(true);
    expect(pageText()).toContain('Sign in again to save your review');
    expect(server.videos[0]!.note).toBe('');
    expect(toasts).toEqual([]);
    const signIn = [...document.querySelectorAll('a')].find((link) => link.textContent?.trim() === 'Sign in')!;
    expect(signIn.getAttribute('href')).toBe('/api/identity/sign-in?returnUrl=%2Freview');
    expect(signIn.getAttribute('target')).toBe('_blank');
  });

  it('saves the kept note once the same person is back', async () => {
    const { server } = await expireOnSave();
    server.session = EditorSession;

    await press('Check connection');

    expect(pageText()).not.toContain('Sign in again');
    expect(card('v1').note().value).toBe('A long note');
    await card('v1').submit();
    expect(server.sent('save').at(-1)!.body).toEqual({ status: 'unreviewed', note: 'A long note', updatedAt: null });
  });

  it('drops the note when another person signs in', async () => {
    const { server } = await expireOnSave();
    server.session = OtherSession;

    await press('Check connection');

    expect(shownCards()).toEqual(['v1', 'v2', 'v3']);
    expect(card('v1').note().value).toBe('');
    expect(card('v1').text()).not.toContain('Unsaved');
  });
});

/** Leaves the question about another reviewer's note open on the first card. */
async function openQuestion() {
  const server = serveTrends();
  const app = await mountTrends('/review');
  await card('v1').type('Typed by A');
  server.write('v1', { note: 'Private note' });
  await card('v1').submit();
  expect(pageText()).toContain('Overwrite the newer note?');
  return { server, ...app };
}

/** Nothing of the question, its note or the typed draft is left on screen, and nothing was written. */
function expectNothingPrivate(server: ReturnType<typeof serveTrends>) {
  expect(pageText()).not.toContain('Overwrite the newer note?');
  expect(pageText()).not.toContain('Private note');
  expect([...document.querySelectorAll('textarea')].map((field) => field.value)).not.toContain('Typed by A');
  expect(server.videos[0]!.note).not.toBe('Typed by A');
}

describe('A question left open', () => {
  it('closes with the session and stays closed for an account without access', async () => {
    const { server } = await openQuestion();
    server.session = SignedOutSession;

    identityBridge.expire();
    await settle();

    expect(pageText()).not.toContain('Overwrite the newer note?');
    expect(card('v1').note().value).toBe('Typed by A');

    server.session = { ...OtherSession, permissions: [] };
    server.failures.set('videos', 403);
    await press('Check connection');

    expectNothingPrivate(server);
    expect(shownCards()).toEqual([]);
  });

  it('closes when another account takes over in another tab', async () => {
    const { server } = await openQuestion();
    server.session = OtherSession;
    server.videos = [video(1)];
    const peer = createSyncChannel('wod.auth.bff');

    peer.post({ kind: 'signed-in' });
    await vi.waitFor(() => expect(pageText()).not.toContain('Overwrite the newer note?'), { timeout: 5_000 });
    await settle();
    peer.close();

    expectNothingPrivate(server);
  });

  it('goes with the board and its drafts when access is withdrawn', async () => {
    const { server } = await openQuestion();
    server.failures.set('videos', 403);

    await press('Refresh');

    expectNothingPrivate(server);
    server.failures.clear();
    server.videos = [video(1)];
    await press('Refresh');
    expect(card('v1').note().value).toBe('');
    expect(card('v1').text()).not.toContain('Unsaved');
  });

  it('keeps a draft typed after access returned from the next account', async () => {
    const server = serveTrends();
    await mountTrends('/review');
    server.failures.set('videos', 403);
    await press('Refresh');
    server.failures.clear();
    await press('Refresh');
    await card('v1').type('Typed by A');
    server.session = SignedOutSession;
    identityBridge.expire();
    await settle();

    server.session = OtherSession;
    await press('Check connection');

    expect(card('v1').note().value).toBe('');
  });

  it('asks nothing for a refusal that arrives after the board was dropped', async () => {
    const server = serveTrends();
    await mountTrends('/review');
    await card('v1').type('Typed by A');
    server.write('v1', { note: 'Private note' });
    const release = server.hold('save');
    await card('v1').submit();
    server.failures.set('videos', 403);
    await press('Refresh');

    release();
    await settle();

    expectNothingPrivate(server);
  });

  it('drops the board when the save after a yes is refused', async () => {
    const { server } = await openQuestion();
    server.failures.set('videos', 403);
    server.failures.set('save', 403);

    await press('Overwrite');

    expectNothingPrivate(server);
    expect(shownCards()).toEqual([]);
    expect(pageText()).toContain('Your account does not have access to the review board.');
  });
});

describe('Signing out', () => {
  it('drops the board and its drafts', async () => {
    const server = serveTrends();
    const leave = vi.spyOn(window.location, 'assign').mockImplementation(() => {});
    const { wrapper, router } = await mountTrends('/review');
    await card('v1').type('Private');

    await wrapper.get('header button[aria-haspopup="menu"]').trigger('click');
    server.session = SignedOutSession;
    await settle();
    await press('Sign out');

    expect(leave).toHaveBeenCalledWith('https://identity.example.test/connect/endsession');
    expect(shownCards()).toEqual([]);
    expect(pageText()).toContain('Sign in to review videos');
    await router.push('/');
    await router.push('/review');
    await settle();
    expect(pageText()).not.toContain('Private');
  });
});

describe('Opening the review board', () => {
  it('offers sign-in without a session', async () => {
    const server = serveTrends();
    server.session = SignedOutSession;

    const { toasts } = await mountTrends('/review');

    expect(pageText()).toContain('Sign in to review videos');
    expect(toasts).toEqual([]);
  });

  it.each([
    [
      503,
      'The review board is not available.',
      'Video review is unavailable. Ocharo Identity and the review database must be connected.',
    ],
    [500, 'The review board is not available.', 'Could not load the review board.'],
    [
      403,
      'Your account does not have access to the review board.',
      'Your account does not have access to the review board.',
    ],
  ])('reports a %i as a toast over neutral copy', async (status, copy, toast) => {
    const server = serveTrends();
    server.failures.set('videos', status);

    const { toasts } = await mountTrends('/review');

    expect(pageText()).toContain(copy);
    expect(toasts).toEqual([toast]);
  });

  it('keeps the last cards when a refresh fails', async () => {
    const server = serveTrends();
    const { toasts } = await mountTrends('/review');
    server.failures.set('videos', 500);

    await press('Refresh');

    expect(shownCards()).toEqual(['v1', 'v2', 'v3']);
    expect(toasts).toEqual(['Could not load the review board.']);
  });

  it('shows the review without a form to a person who cannot edit', async () => {
    const server = serveTrends();
    server.session = { ...EditorSession, permissions: [] };

    await mountTrends('/review');

    expect(card('v1').element.querySelector('form')).toBeNull();
    expect(card('v1').text()).toContain('Unreviewed');
  });
});
