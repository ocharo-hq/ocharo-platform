import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmation, resolveConfirmation } from '@/application/common/hooks/UseFeedback';

import { listedRelease, releaseOf } from './helpers/Commerce';
import { Operator, Org, type DeskAnswer } from './helpers/DeskShell';
import { fieldValue, typeInto } from './helpers/Fields';
import { productSurface, SavedRecords, storedVersions } from './helpers/KeptWork';
import { openReloadedPage } from './helpers/ReloadedPage';

const Note = 'Release or withdrawal note';
const signedOut = { isAuthenticated: false };
let server: SavedRecords;
let desk: Awaited<ReturnType<typeof productSurface.open>> | undefined;
let isEnded = false;

const answer: DeskAnswer = ({ path, method }) => {
  if (path === '/api/identity/session') return isEnded ? Response.json({ data: signedOut }) : undefined;
  if (path.endsWith('/withdraw')) return new Response(null, { status: 204 });
  if (!path.endsWith('/releases')) return undefined;
  return Response.json({ data: method === 'POST' ? releaseOf(2, { sourceRevision: 1 }) : [listedRelease(1)] });
};
const open = async () => void (desk = await productSurface.open(answer, server, Operator));
async function press(label: string): Promise<void> {
  await desk!.wrapper
    .findAll('button')
    .find((item) => item.text() === label)!
    .trigger('click');
  await flushPromises();
}
const kept = () => storedVersions([Operator]);
/** Ends the session, says what the sign-in page tells, and opens the page again. */
async function endAndReturn(): Promise<string> {
  isEnded = true;
  window.dispatchEvent(new Event('focus'));
  await flushPromises();
  const { state } = window.history;
  desk!.close();
  window.history.replaceState(state, '');
  const page = await openReloadedPage(signedOut);
  page.close();
  isEnded = false;
  await open();
  return page.line;
}

beforeEach(async () => {
  sessionStorage.clear();
  isEnded = false;
  server = new SavedRecords();
  server.records.set('brand', ['First']);
  await open();
});
afterEach(() => {
  resolveConfirmation(false);
  desk?.close();
  desk = undefined;
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('the note of a release', () => {
  it('alone is unsaved work: kept when the session ends, and restored where it is typed', async () => {
    await press('Publish & history');
    await typeInto(desk!.wrapper, Note, 'Autumn release');
    expect(await endAndReturn()).toContain('kept in this tab');

    await press('Restore the text');
    expect(fieldValue(desk!.wrapper, Note)).toBe('Autumn release');
    expect(desk!.wrapper.text()).not.toContain('· Unsaved changes');
    void desk!.access.navigate(`/organizations/${Org}/brands`);
    await flushPromises();
    expect(confirmation.value?.message).toContain('Discard unsaved changes');
  });

  it('is kept beside edits, and both come back', async () => {
    await productSurface.type(desk!, 'Second');
    await press('Publish & history');
    await typeInto(desk!.wrapper, Note, 'Autumn release');
    await endAndReturn();

    await press('Restore the text');
    expect(productSurface.read(desk!)).toBe('Second');
    await press('Publish & history');
    expect(fieldValue(desk!.wrapper, Note)).toBe('Autumn release');
    await press('Save draft');
    expect(server.textOf('brand')).toBe('Second');
    expect(fieldValue(desk!.wrapper, Note)).toBe('Autumn release');
    expect(desk!.access.dirty.value).toBe(true);
  });

  it.each(['Publish catalogue', 'Withdraw with note'])('is forgotten once it is used: %s', async (action) => {
    await press('Publish & history');
    await typeInto(desk!.wrapper, Note, 'Autumn release');
    await endAndReturn();
    await press('Restore the text');
    expect(kept()).toHaveLength(1);

    await press(action);
    expect(fieldValue(desk!.wrapper, Note)).toBe('');
    expect(kept()).toEqual([]);
    expect(desk!.access.dirty.value).toBe(false);
  });
});
