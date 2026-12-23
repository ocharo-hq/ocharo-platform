import { flushPromises } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmation, feedbackBus, resolveConfirmation } from '../src/application/common/UseFeedback';
import {
  api,
  catalogueDocument,
  openDesigner,
  refused,
  rotate,
  serveCatalogue,
  type DesignerHost,
} from './helpers/DesignerHost';
import { openScreen, type DesignerScreen } from './helpers/DesignerScreen';
import { OtherUser, OwnerUser, publishSession } from './helpers/IdentitySessions';
import { deferred } from './helpers/SheetPages';

vi.mock('../src/integration/design/DesignApi', async (original) => {
  const actual = await original<typeof import('../src/integration/design/DesignApi')>();
  return { ...actual, designApi: Object.fromEntries(Object.keys(actual.designApi).map((key) => [key, vi.fn()])) };
});

let host: DesignerHost | undefined;
let screen: DesignerScreen | undefined;
let clock = Date.UTC(2026, 11, 5);
const errors: string[] = [];
let unsubscribe = () => {};

async function open() {
  serveCatalogue(catalogueDocument());
  host = await openDesigner();
  return host.editor;
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  feedbackBus.reset();
  errors.length = 0;
  unsubscribe = feedbackBus.subscribe((notice) => {
    if (notice.tone === 'danger') errors.push(String(notice.description));
  });
  // Every test starts long after the last one, so a repeated notice is never held back as a duplicate.
  clock += 60_000;
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
  api.releases.mockResolvedValue(ResultExtensions.ok([]));
});
afterEach(() => {
  resolveConfirmation(false);
  unsubscribe();
  host?.wrapper.unmount();
  screen?.page.unmount();
  host = screen = undefined;
});

describe('a refused designer write says why', () => {
  it('shows the API’s sentence for a save, and keeps the draft', async () => {
    const editor = await open();
    rotate(editor, 10);
    api.save.mockResolvedValueOnce(refused(400, 'Snapshot exceeds 1 MiB.'));
    await editor.save();
    expect([errors, editor.dirty.value]).toEqual([['Snapshot exceeds 1 MiB.'], true]);
  });

  it('shows the API’s sentence for a preparation', async () => {
    const editor = await open();
    api.preparation.mockResolvedValue(
      refused(409, 'PDF product information is stale. Refresh the products and save the catalogue before preparing.'),
    );
    await editor.prepare();
    expect(errors).toEqual([
      'PDF product information is stale. Refresh the products and save the catalogue before preparing.',
    ]);
  });

  it('calls a save stale only when the server holds a newer revision, and then offers the choice', async () => {
    const editor = await open();
    rotate(editor, 10);
    const taken = 'This catalogue slug is already used in this language.';
    api.save.mockResolvedValueOnce(refused(409, taken));
    await editor.save();
    expect([editor.conflict.value, errors]).toEqual([null, [taken]]);

    errors.length = 0;
    api.save.mockResolvedValueOnce(refused(409, 'The catalogue changed. Reload before saving.', 'stale_revision'));
    api.get.mockResolvedValue(ResultExtensions.ok(catalogueDocument(['Theirs'], 3)));
    await editor.save();
    expect([editor.conflict.value, errors]).toEqual([
      { revision: 2 },
      ['This catalogue was saved elsewhere. Keep your version or reload theirs.'],
    ]);
  });
});

describe('someone else signing in during an action', () => {
  it('is asked nothing and told nothing of it, and no write goes out under their name', async () => {
    const editor = await open();
    rotate(editor, 10);
    const answer = deferred<Awaited<ReturnType<typeof api.get>>>();
    api.get.mockReturnValue(answer.promise);
    const keeping = editor.keepMine();
    publishSession(OtherUser);
    answer.resolve(ResultExtensions.ok(catalogueDocument(['Theirs'], 3)));
    await keeping;
    expect(api.save).not.toHaveBeenCalled();

    const editions = deferred<Awaited<ReturnType<typeof api.releases>>>();
    api.releases.mockReturnValue(editions.promise);
    publishSession(OwnerUser);
    editor.undo();
    const withdrawing = editor.withdraw();
    publishSession(OtherUser);
    editions.resolve(refused(500, 'Down'));
    await withdrawing;
    expect([confirmation.value, errors, api.withdraw.mock.calls]).toEqual([null, [], []]);
  });
});

describe('a session that ended', () => {
  it('asks for a sign-in instead of blaming the account', async () => {
    screen = await openScreen(catalogueDocument(), 'web');
    publishSession(null);
    await flushPromises();
    expect(screen.status().replace(/\s+/g, ' ')).toBe(
      'Saved · Revision 2 · You are signed out. Sign in again to change this catalogue.',
    );
    const publication = screen.page.get('.publication').text();
    expect(publication).toContain('You are signed out. Sign in again to publish catalogues.');
    expect(screen.page.text()).not.toContain('Your account can');
  });
});
