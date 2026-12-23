import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmation, feedbackBus, resolveConfirmation } from '@/application/common/hooks/UseFeedback';

import { Operator, type DeskAnswer } from './helpers/DeskShell';
import { draftSurface, productSurface, SavedRecords, storedVersions, type KeptSurface } from './helpers/KeptWork';
import { openReloadedPage } from './helpers/ReloadedPage';

const signedIn = {
  isAuthenticated: true,
  person: { sub: Operator, name: 'Operator', email: 'operator@example.test' },
  permissions: ['desk:edit', 'desk:approve'],
  csrfToken: 'token',
  expiresAt: '2027-11-07T00:00:00Z',
};
let session: object;
let server: SavedRecords;
let surface: KeptSurface;
let desk: Awaited<ReturnType<KeptSurface['open']>> | undefined;
/** What the API answers before the records do. */
let first: DeskAnswer;

const answer: DeskAnswer = (request) =>
  request.path === '/api/identity/session' ? Response.json({ data: session }) : first(request);
const open = async () => void (desk = await surface.open(answer, server, Operator));
const screen = () => surface.read(desk!);
const saved = () => server.records.get(surface.record)!;
const button = (label: string) => desk!.wrapper.findAll('button').find((item) => item.text() === label);
const kept = () => storedVersions([Operator]).map(({ text }) => text);
/** The lines of the question that is open. */
const asked = () => confirmation.value?.lists.map(({ items }) => items);
async function decide(isYes: boolean): Promise<void> {
  resolveConfirmation(isYes);
  await flushPromises();
}
/** Ends the session over the typed text, and signs the same person in again. */
async function endAndReturn(): Promise<void> {
  session = { isAuthenticated: false };
  window.dispatchEvent(new Event('focus'));
  await flushPromises();
  desk!.close();
  (await openReloadedPage(session)).close();
  session = signedIn;
  await open();
}
/** Leaves these texts behind, each typed over the first revision by a session that ended. */
async function keepTexts(...texts: string[]): Promise<void> {
  await open();
  for (const text of texts) {
    await surface.type(desk!, text);
    await endAndReturn();
  }
}
/** Restores the version kept first. */
async function restore(): Promise<void> {
  await desk!.wrapper
    .findAll('button')
    .filter((item) => item.text() === surface.restoreLabel)
    .at(-1)!
    .trigger('click');
  await flushPromises();
}

beforeAll(async () => {
  await import('@/presentation/content/pages/DraftEditorPage.vue');
  await import('@/presentation/commerce/pages/CommercePage.vue');
}, 60_000);
beforeEach(() => {
  sessionStorage.clear();
  session = signedIn;
  first = () => undefined;
  server = new SavedRecords();
});
afterEach(() => {
  resolveConfirmation(false);
  desk?.close();
  desk = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

const surfaces = {
  'a draft': { page: draftSurface, part: 'Caption', wayOut: 'Reload latest version' },
  products: { page: productSurface, part: 'Brand identity', wayOut: 'Discard changes' },
};
describe.each(Object.entries(surfaces))(
  'a text of %s typed over an older revision',
  (_name, { page, part, wayOut }) => {
    beforeEach(() => {
      surface = page;
      server.records.set(surface.record, ['First']);
    });

    it('is saved after a yes, however many versions follow each other', async () => {
      await keepTexts('ONE', 'TWO', 'THREE');
      await restore();
      await surface.save(desk!);
      expect(confirmation.value).toBeNull();

      for (const [index, text] of ['TWO', 'THREE'].entries()) {
        const revision = index + 2;
        await restore();
        await surface.save(desk!);
        expect(confirmation.value).toMatchObject({
          title: `Revision ${revision} is newer than your text`,
          confirmLabel: `Save over revision ${revision}`,
          cancelLabel: 'Keep my text unsaved',
        });
        expect(confirmation.value!.message).toContain(`Save your text over revision ${revision}?`);
        expect(asked()).toEqual([
          [expect.stringMatching(index ? /^You · 2 revisions/ : /^You · revision 2 · /)],
          [part],
        ]);
        await decide(true);
        expect(saved().at(-1)).toBe(text);
      }
      expect(saved()).toEqual(['First', 'ONE', 'TWO', 'THREE']);
      expect(kept()).toEqual([]);
      expect(desk!.access.dirty.value).toBe(false);
    });

    it('stays after a no, through a session that ends, until the person discards it', async () => {
      const notify = vi.spyOn(feedbackBus, 'notify');
      await open();
      await surface.type(desk!, 'Mine');
      server.saveElsewhere(surface.record, 'and theirs');
      for (let turn = 0; turn < 2; turn += 1) {
        await surface.save(desk!);
        await decide(false);
        expect(screen()).toBe('Mine');
        expect(saved()).toHaveLength(2);
      }
      expect(notify).not.toHaveBeenCalled();

      await endAndReturn();
      expect(screen()).toBe('First and theirs');
      await restore();
      expect(screen()).toBe('Mine');
      await surface.save(desk!);
      await decide(false);
      await button(wayOut)!.trigger('click');
      await decide(true);
      expect(screen()).toBe('First and theirs');
      expect(kept()).toEqual([]);
      await surface.type(desk!, 'After theirs');
      await surface.save(desk!);
      expect(confirmation.value).toBeNull();
      expect(saved().at(-1)).toBe('After theirs');
    });

    it('names a colleague who saved in between, and asks again about a revision saved during the question', async () => {
      await keepTexts('ONE', 'TWO');
      await restore();
      await surface.save(desk!);
      server.saveElsewhere(surface.record, 'theirs');
      await restore();
      await surface.save(desk!);
      expect(asked()![0]).toEqual([
        expect.stringMatching(/^Bek · revision 3 · .*2026/),
        expect.stringMatching(/^You · revision 2 · /),
      ]);

      server.saveElsewhere(surface.record, 'again');
      await decide(true);
      expect(saved()).toHaveLength(4);
      expect(confirmation.value!.message).toContain('over revision 4?');
      expect(asked()![0]).toEqual([expect.stringMatching(/^Bek · revision 4 · /)]);
      await decide(true);
      expect(saved().at(-1)).toBe('TWO');
    });

    it('is not asked about when the newest revision holds it already', async () => {
      await open();
      await surface.type(desk!, 'Mine');
      let isLost = true;
      first = ({ method, body }) => {
        if (method !== 'PUT' || !isLost) return undefined;
        isLost = false;
        server.save(surface.record, 1, 'Mine', Operator);
        return body ? Response.json({ status: 503 }, { status: 503 }) : undefined;
      };
      await surface.save(desk!);
      expect(desk!.access.dirty.value).toBe(true);
      await surface.save(desk!);
      expect(confirmation.value).toBeNull();
      expect(saved()).toEqual(['First', 'Mine']);
      expect(desk!.access.dirty.value).toBe(false);
    });

    it('says why when another conflict refuses it, and asks nothing', async () => {
      const notify = vi.spyOn(feedbackBus, 'notify');
      first = ({ method }) =>
        method === 'PUT'
          ? Response.json({ status: 409, detail: 'The public slug is fixed after its first release.' }, { status: 409 })
          : undefined;
      await open();
      await surface.type(desk!, 'Mine');
      await surface.save(desk!);
      expect(confirmation.value).toBeNull();
      expect(notify).toHaveBeenCalledWith(
        expect.objectContaining({ description: expect.stringContaining('The public slug is fixed') }),
      );
      expect(screen()).toBe('Mine');
    });

    it('stays when the newest revision cannot be read', async () => {
      await open();
      await surface.type(desk!, 'Mine');
      server.saveElsewhere(surface.record, 'theirs');
      first = ({ method, path }) =>
        method === 'GET' && /commerce$|drafts\/[^/]+$/.test(path)
          ? Response.json({ status: 503 }, { status: 503 })
          : undefined;
      await surface.save(desk!);
      expect(confirmation.value).toBeNull();
      expect(screen()).toBe('Mine');
      expect(desk!.access.dirty.value).toBe(true);
    });
  },
);
