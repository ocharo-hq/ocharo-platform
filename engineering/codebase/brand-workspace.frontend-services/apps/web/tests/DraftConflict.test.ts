import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { confirmation, resolveConfirmation } from '@/application/common/hooks/UseFeedback';

import { Org, openDesk, type DeskAnswer } from './helpers/DeskShell';

let desk: Awaited<ReturnType<typeof openDesk>> | undefined;

// The router loads the page lazily; compiling it here keeps a busy machine out of the first test's time limit.
beforeAll(async () => {
  await import('@/presentation/content/pages/DraftEditorPage.vue');
}, 30_000);

afterEach(() => {
  resolveConfirmation(false);
  desk?.close();
  desk = undefined;
  vi.unstubAllGlobals();
});

const Draft = '10000000-0000-4000-8000-000000000002';
const drafts = `/api/organizations/${Org}/drafts`;
const brand = { id: 'brand', organizationId: Org, name: 'Ocharo', timeZone: 'UTC' };
const stored = (revision: number, caption: string) => ({
  id: Draft,
  brandId: brand.id,
  title: 'Autumn post',
  revision,
  status: 'draft',
  updatedAtUtc: '2026-12-01T00:00:00Z',
  caption,
  language: 'en',
  destination: 'Telegram',
  sourceNotes: '',
  media: [],
  requestedReviewRevision: null,
  approval: null,
});
const brands: DeskAnswer = ({ path }) =>
  path === `/api/organizations/${Org}/brands` ? Response.json({ data: [brand] }) : undefined;

const button = (label: string) => {
  const found = desk!.wrapper.findAll('button').find((candidate) => candidate.text() === label);
  if (!found) throw new Error(`Missing button ${label}`);
  return found;
};
const caption = () => desk!.wrapper.get<HTMLTextAreaElement>('main textarea').element.value;
async function type(text: string): Promise<void> {
  await desk!.wrapper.get('main textarea').setValue(text);
}
async function save(): Promise<void> {
  await desk!.wrapper.get('main form').trigger('submit');
  await flushPromises();
}

/** A saved draft another person updates while this page is open: the next save here is refused. */
async function openConflicted() {
  let current = stored(3, 'First caption');
  let refuse = true;
  desk = await openDesk(`/organizations/${Org}/drafts/${Draft}`, (request) => {
    if (request.path !== `${drafts}/${Draft}`) return brands(request);
    if (request.method === 'GET') return Response.json({ data: current });
    if (refuse) return Response.json({ title: 'Conflict' }, { status: 409 });
    current = stored(current.revision + 1, (request.body as { caption: string }).caption);
    return Response.json({ data: current });
  });
  await type('My caption');
  current = stored(4, 'Their caption');
  await save();
  refuse = false;
}

describe('a draft conflict', () => {
  it('reloads the latest revision in place, so the next save is made on it', async () => {
    await openConflicted();

    await button('Reload latest version').trigger('click');
    expect(confirmation.value).not.toBeNull();
    resolveConfirmation(true);
    await flushPromises();

    expect(caption()).toBe('Their caption');
    expect(desk!.wrapper.text()).toContain('Saved revision 4');
    expect(button('Save revision').attributes('disabled')).toBeUndefined();
    expect(desk!.access.dirty.value).toBe(false);

    await type('Merged caption');
    await save();
    const writes = desk!.requests.filter(({ method }) => method === 'PUT');
    expect(writes.at(-1)?.body).toMatchObject({ caption: 'Merged caption', expectedRevision: 4 });
    expect(desk!.wrapper.text()).toContain('Saved revision 5');
  });

  it('keeps the edits when the reload is declined', async () => {
    await openConflicted();

    await button('Reload latest version').trigger('click');
    resolveConfirmation(false);
    await flushPromises();

    expect(caption()).toBe('My caption');
    expect(desk!.access.dirty.value).toBe(true);
  });

  it('takes a newer revision from the top-bar Refresh while nothing is unsaved', async () => {
    let current = stored(3, 'First caption');
    desk = await openDesk(`/organizations/${Org}/drafts/${Draft}`, (request) =>
      request.path === `${drafts}/${Draft}` ? Response.json({ data: current }) : brands(request),
    );
    current = stored(4, 'Their caption');

    await desk.wrapper.get('header button[aria-label="Refresh"]').trigger('click');
    await flushPromises();

    expect(caption()).toBe('Their caption');
    expect(desk.wrapper.text()).toContain('Saved revision 4');
  });
});

describe('a new draft whose first navigation is held', () => {
  it('saves and reviews the draft it created, never a second one', async () => {
    let current = stored(1, 'First caption');
    let created!: () => void;
    desk = await openDesk(`/organizations/${Org}/drafts/new`, (request) => {
      if (request.path === drafts && request.method === 'POST')
        return new Promise<Response>((answer) => {
          created = () => answer(Response.json({ data: current }));
        });
      if (request.path === `${drafts}/${Draft}/request-review`)
        return Response.json({ data: { ...current, status: 'in-review', requestedReviewRevision: current.revision } });
      if (request.path === `${drafts}/${Draft}`) {
        if (request.method === 'PUT') current = stored(2, 'Second caption');
        return Response.json({ data: current });
      }
      return brands(request);
    });
    const [title, destination] = [desk.wrapper.findAll('main input')[1]!, desk.wrapper.findAll('main input')[2]!];
    await title.setValue('Autumn post');
    await destination.setValue('Telegram');
    await type('First caption');
    await save();

    let release!: () => void;
    const other = desk.access.write<void>(
      () =>
        new Promise((resolve) => {
          release = () => resolve(ResultExtensions.ok(undefined));
        }),
    );
    created();
    await flushPromises();
    release();
    await other;
    await flushPromises();
    expect(desk.router.currentRoute.value.path).toBe(`/organizations/${Org}/drafts/new`);
    expect(desk.wrapper.text()).toContain('Saved revision 1');

    await button('Request review').trigger('click');
    await flushPromises();
    await type('Second caption');
    await save();

    const writes = desk.requests
      .filter(({ method }) => method !== 'GET')
      .map(({ method, path }) => `${method} ${path}`);
    expect(writes).toEqual([`POST ${drafts}`, `POST ${drafts}/${Draft}/request-review`, `PUT ${drafts}/${Draft}`]);
  });
});
