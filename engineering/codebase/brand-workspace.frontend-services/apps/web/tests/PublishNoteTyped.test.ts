import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveConfirmation } from '@/application/common/hooks/UseFeedback';

import { listedRelease, releaseOf } from './helpers/Commerce';
import { Operator, type DeskAnswer } from './helpers/DeskShell';
import { fieldValue, typeInto } from './helpers/Fields';
import { productSurface, SavedRecords } from './helpers/KeptWork';

const Note = 'Release or withdrawal note';
let desk: Awaited<ReturnType<typeof productSurface.open>> | undefined;
/** Lets the write that is on its way answer. */
let release: (() => void) | undefined;

const held = (answer: () => Response) => new Promise<Response>((resolve) => (release = () => resolve(answer())));
const answer: DeskAnswer = ({ path, method }) => {
  if (path.endsWith('/withdraw')) return held(() => new Response(null, { status: 204 }));
  if (!path.endsWith('/releases')) return undefined;
  if (method === 'POST') return held(() => Response.json({ data: releaseOf(2, { sourceRevision: 1 }) }));
  return Response.json({ data: [listedRelease(1)] });
};
async function press(label: string): Promise<void> {
  await desk!.wrapper
    .findAll('button')
    .find((item) => item.text().startsWith(label))!
    .trigger('click');
  await flushPromises();
}

beforeEach(async () => {
  sessionStorage.clear();
  release = undefined;
  const server = new SavedRecords();
  server.records.set('brand', ['First']);
  desk = await productSurface.open(answer, server, Operator);
  await press('Publish & history');
});
afterEach(() => {
  resolveConfirmation(false);
  desk?.close();
  desk = undefined;
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe.each(['Publish catalogue', 'Withdraw with note'])('the note while "%s" is on its way', (action) => {
  async function send(): Promise<void> {
    await typeInto(desk!.wrapper, Note, 'Spring drop');
    await press(action);
    expect(release).toBeDefined();
  }

  it('keeps the words typed on', async () => {
    await send();
    await typeInto(desk!.wrapper, Note, 'Spring drop and the next note');
    release!();
    await flushPromises();
    expect(fieldValue(desk!.wrapper, Note)).toBe('Spring drop and the next note');
    expect(desk!.access.dirty.value).toBe(true);
  });

  it('is cleared when it is still what was sent', async () => {
    await send();
    release!();
    await flushPromises();
    expect(fieldValue(desk!.wrapper, Note)).toBe('');
    expect(desk!.access.dirty.value).toBe(false);
  });
});
