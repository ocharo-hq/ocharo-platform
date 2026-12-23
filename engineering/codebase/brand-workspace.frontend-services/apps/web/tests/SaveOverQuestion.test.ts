import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmation, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import type { CommerceDraft, CommerceImage, CommerceSnapshot } from '@/domain/common/models/Commerce';
import type { DraftInput } from '@/domain/common/models/Workspace';
import { commerceDifferences, draftDifferences } from '@/domain/common/TextDifferences';
import FeedbackHost from '@/presentation/common/FeedbackHost.vue';

import { productNamed, savedDraft } from './helpers/Commerce';
import { openDesk, Operator, Org, type DeskAnswer } from './helpers/DeskShell';
import { fieldValue, typeInto } from './helpers/Fields';
import { draftSurface, productSurface, SavedRecords } from './helpers/KeptWork';

const DraftId = draftSurface.record;
const Brand = { id: 'brand', organizationId: Org, name: 'Ocharo', timeZone: 'UTC' };
let desk: Pick<Awaited<ReturnType<typeof openDesk>>, 'wrapper' | 'access' | 'close'> | undefined;
let host: VueWrapper | undefined;

beforeAll(async () => {
  await import('@/presentation/content/pages/DraftEditorPage.vue');
  await import('@/presentation/commerce/pages/CommercePage.vue');
}, 60_000);
beforeEach(() => sessionStorage.clear());
afterEach(() => {
  resolveConfirmation(false);
  host?.unmount();
  host = undefined;
  desk?.close();
  desk = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

const button = (label: string) => desk!.wrapper.findAll('button').find((item) => item.text() === label)!;
async function press(label: string): Promise<void> {
  await button(label).trigger('click');
  await flushPromises();
}
/** Shows the open question as the app does. */
async function showQuestion(): Promise<void> {
  host = mount(FeedbackHost, { attachTo: document.body });
  await flushPromises();
}
const dialog = () => document.querySelector('[role=alertdialog]')!;
const answerButton = (label: string) =>
  [...dialog().querySelectorAll('button')].find((item) => item.textContent!.trim() === label)!;
/** Each list of the question on screen: its label, the entries it shows and what it only counts. */
const shownLists = () =>
  [...dialog().querySelectorAll('[data-question-list]')].map((list) => ({
    label: list.querySelector('h3')!.textContent!.trim(),
    items: [...list.querySelectorAll('li')].map((item) => item.textContent!.trim()),
    rest: list.querySelector('p')?.textContent?.trim() ?? '',
  }));
const questionText = () => {
  const { title, message, confirmLabel, cancelLabel, lists } = confirmation.value!;
  return [title, message, confirmLabel, cancelLabel, ...lists.flatMap(({ label, items }) => [label, ...items])];
};
const submitDraft = async () => {
  await desk!.wrapper.get('form').trigger('submit');
  await flushPromises();
};

const photo = (sha256: string): CommerceImage => ({
  ...{ id: sha256, role: 'model', fileName: `${sha256}.png`, contentType: 'image/png', byteLength: 1, sha256 },
  ...{ width: null, height: null, hasPreview: false, alt: null, sourcePath: null },
});
const collectionNamed = (id: string, name: string) => ({
  ...{ id, names: { uz: null, ru: null, en: name }, description: null },
  ...{ productIds: [], isPublished: false, sortOrder: 0 },
});

describe('what saving over a revision removes', () => {
  const record = (change: (snapshot: CommerceSnapshot) => void) => savedDraft(1, change).snapshot;

  it('counts a product, a collection and a photo that only the revision has', () => {
    const coat = () => productNamed('coat', 'Coat');
    const text = record((snapshot) => void snapshot.products.push(coat()));
    const revision = record((snapshot) => {
      const product = coat();
      product.document.media = [photo('a'), photo('b')];
      snapshot.products.push(product, productNamed('vest', 'Vest'));
      snapshot.collections.push(collectionNamed('autumn', 'Autumn'));
    });
    expect(commerceDifferences(text, revision).filter(({ onlyIn }) => onlyIn === 'revision')).toEqual([
      { name: 'Vest', isProduct: true, onlyIn: 'revision' },
      { name: 'Autumn', isCollection: true, onlyIn: 'revision' },
      { name: 'Coat', isProduct: true, images: 2, onlyIn: 'revision' },
    ]);
    // A photo the text adds, or keeps in another order, is not one the save removes.
    expect(commerceDifferences(revision, text).filter(({ onlyIn }) => onlyIn === 'revision')).toEqual([]);
  });

  it('counts the images of a draft that only the revision has', () => {
    const text: DraftInput = {
      ...{ brandId: 'brand', title: 'Autumn', caption: 'Mine', language: 'en' },
      ...{ destination: 'Telegram', sourceNotes: '', mediaIds: ['one'] },
    };
    expect(draftDifferences(text, { ...text, mediaIds: ['one', 'two'] })).toEqual([
      { name: 'Images', images: 1, onlyIn: 'revision' },
    ]);
    expect(draftDifferences({ ...text, mediaIds: ['one', 'two'] }, text)).toEqual([{ name: 'Images' }]);
  });

  it('is listed first and whole, and only what else differs is counted', async () => {
    const mine = savedDraft(1, (snapshot) => {
      for (let index = 1; index <= 7; index += 1)
        snapshot.products.push(productNamed(`kept-${index}`, `Kept ${index}`));
    });
    let newest: CommerceDraft = mine;
    desk = await openDesk(`/organizations/${Org}/products`, ({ path, method }) => {
      if (path.endsWith('/brands')) return Response.json({ data: [Brand] });
      if (!path.endsWith('/commerce')) return undefined;
      if (method !== 'PUT') return Response.json({ data: newest });
      const author = { personId: 'bek', person: 'Bek', revisions: 1, lastRevision: 2, lastSavedAtUtc: '2026-12-23' };
      const problem = { status: 409, code: 'Conflict', reason: 'revision_stale', currentRevision: 2 };
      return Response.json({ ...problem, savedSince: [author] }, { status: 409 });
    });
    await flushPromises();
    await press('Brand identity');
    await typeInto(desk.wrapper, 'Brand name', 'Mine');
    newest = savedDraft(2, (snapshot) => {
      for (let index = 1; index <= 7; index += 1)
        snapshot.products.push(productNamed(`kept-${index}`, `Renamed ${index}`));
      for (let index = 1; index <= 8; index += 1)
        snapshot.products.push(productNamed(`new-${index}`, `Added ${index}`));
    });
    await press('Save draft');
    await showQuestion();

    const [removed, , differs] = shownLists();
    expect(removed).toEqual({
      label: 'Removed by saving over revision 2',
      items: Array.from({ length: 8 }, (_, index) => `Added ${index + 1}`),
      rest: '',
    });
    expect(differs!.items).toHaveLength(6);
    expect(differs!.rest).toBe('and 2 more');
    expect(differs!.items.join()).not.toContain('Added');
    // The lists scroll on their own, so the answers stay in view.
    const body = dialog().querySelector('[data-question-body]')!;
    expect(body.querySelectorAll('[data-question-list]')).toHaveLength(3);
    expect(body.classList.contains('overflow-y-auto')).toBe(true);
    expect(body.querySelector('button')).toBeNull();
  });
});

/** Opens the draft, whose newest revision past the first is in `status`. */
async function openDraft(server: SavedRecords, status: () => string = () => 'draft') {
  server.records.set(DraftId, ['First']);
  desk = await draftSurface.open(
    ({ path, method }) => {
      if (method !== 'GET' || !path.endsWith(`/drafts/${DraftId}`) || server.revisionOf(DraftId) === 1)
        return undefined;
      return Response.json({
        data: {
          ...{ id: DraftId, brandId: 'brand', title: 'Autumn', revision: server.revisionOf(DraftId) },
          ...{ status: status(), updatedAtUtc: '2026-12-01T00:00:00Z', caption: server.textOf(DraftId) },
          ...{ language: 'en', media: [], destination: 'Telegram', sourceNotes: '' },
          ...{ requestedReviewRevision: null, approval: null },
        },
      });
    },
    server,
    Operator,
  );
}

describe('the question about a newer revision', () => {
  it.each([
    ['approved', 'Its approval'],
    ['in-review', 'Its review request'],
  ])('names what a revision that is %s loses', async (status, lost) => {
    const server = new SavedRecords();
    await openDraft(server, () => status);
    await draftSurface.type(desk!, 'Mine');
    server.saveElsewhere(DraftId, 'theirs');
    await submitDraft();

    expect(confirmation.value!.lists[0]).toMatchObject({ label: 'Removed by saving over revision 2', items: [lost] });
  });

  it('asks nothing when an approved revision holds the text already', () => {
    const text: DraftInput = {
      ...{ brandId: 'brand', title: 'Autumn', caption: 'Mine', language: 'en' },
      ...{ destination: 'Telegram', sourceNotes: '', mediaIds: [] },
    };
    expect(draftDifferences(text, { ...text }, 'approved')).toEqual([]);
  });

  it('says that the draft was not changed instead of speaking of your text', async () => {
    const server = new SavedRecords();
    await openDraft(server);
    server.saveElsewhere(DraftId, 'theirs');
    await submitDraft();

    expect(confirmation.value).toMatchObject({
      title: 'Revision 2 is newer than the draft on screen',
      message:
        'You have not changed this draft. Save the older text on screen over revision 2? It replaces what was saved since.',
      confirmLabel: 'Save over revision 2',
      cancelLabel: 'Keep revision 2',
    });
    expect(questionText().join(' ')).not.toMatch(/your text|my text/i);
    expect(confirmation.value!.lists.map(({ label }) => label)).toEqual([
      'Saved since the text on screen',
      'Where revision 2 differs from the text on screen',
    ]);
  });

  it('speaks of your text once the draft was typed in', async () => {
    const server = new SavedRecords();
    await openDraft(server);
    await draftSurface.type(desk!, 'Mine');
    server.saveElsewhere(DraftId, 'theirs');
    await submitDraft();
    expect(confirmation.value!.message).toContain('Save your text over revision 2?');
  });

  it('is not answered by the second press of a double press once it is asked again', async () => {
    const server = new SavedRecords();
    await openDraft(server);
    await draftSurface.type(desk!, 'Mine');
    server.saveElsewhere(DraftId, 'theirs');
    await submitDraft();
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
    await showQuestion();
    server.saveElsewhere(DraftId, 'again');

    answerButton('Save over revision 2').click();
    await flushPromises();
    expect(confirmation.value!.confirmLabel).toBe('Save over revision 3');
    clock.mockReturnValue(1400);
    // The panel slides in, so the no passes under the same finger: neither answer is taken yet.
    for (const label of ['Save over revision 3', 'Keep my text unsaved']) {
      answerButton(label).click();
      await flushPromises();
    }
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await flushPromises();
    expect(confirmation.value!.confirmLabel).toBe('Save over revision 3');
    expect(dialog()).not.toBeNull();
    expect(server.records.get(DraftId)).toHaveLength(3);

    clock.mockReturnValue(1600);
    answerButton('Save over revision 3').click();
    await flushPromises();
    expect(confirmation.value).toBeNull();
    expect(server.textOf(DraftId)).toBe('Mine');
  });

  it('is not asked about products discarded while the newest revision was being read', async () => {
    const server = new SavedRecords();
    server.records.set('brand', ['First']);
    let release: (() => void) | undefined;
    let isRefused = false;
    const held: DeskAnswer = ({ method, path }) => {
      if (method === 'PUT') isRefused = true;
      if (method !== 'GET' || !path.endsWith('/commerce') || !isRefused || release) return undefined;
      const newest = savedDraft(server.revisionOf('brand'), (snapshot) => {
        snapshot.identity.name = server.textOf('brand');
      });
      return new Promise<Response>((answer) => (release = () => answer(Response.json({ data: newest }))));
    };
    desk = await productSurface.open(held, server, Operator);
    await productSurface.type(desk, 'Mine');
    server.saveElsewhere('brand', 'theirs');
    await press('Save draft');
    expect(release).toBeDefined();

    await press('Discard changes');
    resolveConfirmation(true);
    await flushPromises();
    release!();
    await flushPromises();

    expect(confirmation.value).toBeNull();
    expect(server.records.get('brand')).toEqual(['First', 'First theirs']);
    expect(fieldValue(desk.wrapper, 'Brand name')).toBe('First theirs');
    expect(desk.access.dirty.value).toBe(false);
  });
});
