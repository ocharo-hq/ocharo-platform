import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmation, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import type { DesignSnapshot } from '@/domain/common/models/EditorModels';
import { createCardTemplate } from '@/domain/design/Templates';

import { productNamed, savedDraft } from './helpers/Commerce';
import { designId, editorAddress, openDesignDesk, savedDesign, type DesignDeskControls } from './helpers/DesignDesk';
import { openDesk, Operator, Org } from './helpers/DeskShell';
import { fieldControl, fieldValue, typeInto } from './helpers/Fields';
import { draftSurface, SavedRecords } from './helpers/KeptWork';

const DraftId = draftSurface.record;
const Brand = { id: 'brand', organizationId: Org, name: 'Ocharo', timeZone: 'UTC' };
let desk: Pick<Awaited<ReturnType<typeof openDesk>>, 'wrapper' | 'access' | 'close'> | undefined;

beforeAll(async () => {
  await import('@/presentation/content/pages/DraftEditorPage.vue');
  await import('@/presentation/commerce/pages/CommercePage.vue');
  await import('@/presentation/design/pages/DesignEditorPage.vue');
}, 60_000);
beforeEach(() => sessionStorage.clear());
afterEach(() => {
  resolveConfirmation(false);
  desk?.close();
  desk = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

/** One read that waits: `next` holds the answer it is given, and `arrive` lets it through. */
function slowRead() {
  let release: (() => void) | undefined;
  let isDue = false;
  return {
    next: () => void (isDue = true),
    hold(answer: () => Response): Response | Promise<Response> {
      if (!isDue) return answer();
      isDue = false;
      return new Promise((resolve) => (release = () => resolve(answer())));
    },
    async arrive(): Promise<void> {
      expect(release).toBeDefined();
      release!();
      await flushPromises();
    },
  };
}
const button = (label: string) => desk!.wrapper.findAll('button').find((item) => item.text() === label)!;
async function press(label: string): Promise<void> {
  await button(label).trigger('click');
  await flushPromises();
}
/** Types as a person can: only into a field that is open. */
async function typeOpen(label: string, text: string): Promise<void> {
  expect(fieldControl(desk!.wrapper, label).element.matches(':disabled')).toBe(false);
  await typeInto(desk!.wrapper, label, text);
}
const submit = async () => {
  await desk!.wrapper.get('form').trigger('submit');
  await flushPromises();
};
async function answer(isYes: boolean): Promise<void> {
  resolveConfirmation(isYes);
  await flushPromises();
}

const draftOf = (revision: number, caption: string) => ({
  ...{ id: DraftId, brandId: 'brand', title: 'Autumn', revision, status: 'draft' },
  ...{ updatedAtUtc: '2026-12-01T00:00:00Z', caption, language: 'en', media: [], destination: 'Telegram' },
  ...{ sourceNotes: '', requestedReviewRevision: null, approval: null },
});

describe('words typed into a content draft while a revision is read', () => {
  const read = slowRead();
  let server: SavedRecords;
  beforeEach(async () => {
    server = new SavedRecords();
    server.records.set(DraftId, ['First']);
    desk = await draftSurface.open(
      ({ method, path }) =>
        method === 'GET' && path.endsWith(`/drafts/${DraftId}`)
          ? read.hold(() => Response.json({ data: draftOf(server.revisionOf(DraftId), server.textOf(DraftId)) }))
          : undefined,
      server,
      Operator,
    );
  });

  it('are part of the text a newer revision is asked about, and saved after a yes', async () => {
    await typeOpen('Caption', 'Mine');
    server.saveElsewhere(DraftId, 'theirs');
    read.next();
    await submit();
    await typeOpen('Caption', 'Mine and more');
    await read.arrive();
    expect(confirmation.value!.message).toContain('Save your text over revision 2?');
    await answer(true);

    expect(server.textOf(DraftId)).toBe('Mine and more');
    expect(fieldValue(desk!.wrapper, 'Caption')).toBe('Mine and more');
    expect(desk!.access.dirty.value).toBe(false);
  });

  it('make a draft that was not changed before the press a text of yours', async () => {
    server.saveElsewhere(DraftId, 'theirs');
    read.next();
    await submit();
    await typeOpen('Caption', 'Typed meanwhile');
    await read.arrive();

    expect(confirmation.value!.message).toContain('Save your text over revision 2?');
    await answer(false);
    expect(fieldValue(desk!.wrapper, 'Caption')).toBe('Typed meanwhile');
    expect(desk!.access.dirty.value).toBe(true);
  });

  it('stay over the saved revision, unsaved, when typed while it is read back', async () => {
    await typeOpen('Caption', 'Mine');
    read.next();
    await submit();
    await typeOpen('Caption', 'Mine and more');
    await read.arrive();

    expect(fieldValue(desk!.wrapper, 'Caption')).toBe('Mine and more');
    expect(desk!.wrapper.text()).toContain('Saved revision 2');
    expect(desk!.access.dirty.value).toBe(true);
    await submit();
    expect(confirmation.value).toBeNull();
    expect(server.records.get(DraftId)).toEqual(['First', 'Mine', 'Mine and more']);
  });
});

describe('words typed into a new draft while it is read back', () => {
  it('keep the page open until they are saved too', async () => {
    const read = slowRead();
    let created = draftOf(1, '');
    const page = await openDesk(`/organizations/${Org}/drafts/new`, ({ method, path, body }) => {
      if (path.endsWith('/brands')) return Response.json({ data: [Brand] });
      if (method === 'GET' && path.endsWith('/drafts')) return read.hold(() => Response.json({ data: [] }));
      if (!path.includes('/drafts')) return undefined;
      const { caption } = (body ?? {}) as { caption?: string };
      if (method !== 'GET') created = draftOf(method === 'POST' ? 1 : 2, caption!);
      return Response.json({ data: created });
    });
    desk = page;
    await flushPromises();
    await typeOpen('Working title', 'Autumn');
    await typeOpen('Intended destination', 'Telegram');
    await typeOpen('Caption', 'Mine');
    read.next();
    await submit();
    await typeOpen('Caption', 'Mine and more');
    await read.arrive();

    expect(page.router.currentRoute.value.path).toBe(`/organizations/${Org}/drafts/new`);
    expect(fieldValue(page.wrapper, 'Caption')).toBe('Mine and more');
    expect(page.access.dirty.value).toBe(true);
    await submit();
    expect(page.requests.filter(({ method }) => method === 'PUT').map(({ body }) => body)).toEqual([
      expect.objectContaining({ caption: 'Mine and more', expectedRevision: 1 }),
    ]);
    expect(page.router.currentRoute.value.path).toBe(`/organizations/${Org}/drafts/${DraftId}`);
  });
});

describe('words a field of Products still holds when the newest revision arrives', () => {
  it('are asked about, though the revision holds everything else that was sent', async () => {
    const read = slowRead();
    let draft = savedDraft(1, (snapshot) => void snapshot.products.push(productNamed('vest', 'Vest')));
    let isLost = true;
    desk = await openDesk(`/organizations/${Org}/products`, ({ method, path, body }) => {
      if (path.endsWith('/brands')) return Response.json({ data: [Brand] });
      if (!path.endsWith('/commerce')) return undefined;
      if (method !== 'PUT') return read.hold(() => Response.json({ data: draft }));
      const { expectedRevision, snapshot } = body as { expectedRevision: number; snapshot: typeof draft.snapshot };
      if (expectedRevision !== draft.revision) {
        const problem = { status: 409, code: 'Conflict', reason: 'revision_stale', currentRevision: draft.revision };
        return Response.json({ ...problem, savedSince: [] }, { status: 409 });
      }
      draft = { ...draft, revision: draft.revision + 1, snapshot };
      if (!isLost) return Response.json({ data: draft });
      isLost = false;
      return Response.json({ status: 503 }, { status: 503 });
    });
    await flushPromises();
    await press('Brand identity');
    await typeOpen('Brand name', 'Mine');
    await press('Save draft');
    read.next();
    await press('Save draft');
    await press('Products');
    await desk.wrapper
      .findAll('button')
      .find((item) => item.text().startsWith('Vest'))!
      .trigger('click');
    await typeOpen('Sizes, separated by commas', 'M, L');
    await read.arrive();

    expect(confirmation.value).not.toBeNull();
    expect(fieldValue(desk.wrapper, 'Sizes, separated by commas')).toBe('M, L');
    await answer(true);
    expect(draft.snapshot.products[0]!.document.sizes).toEqual(['M', 'L']);
  });
});

/** @internal What the card's save sent. */
interface Written {
  readonly title: string;
  readonly snapshot: DesignSnapshot;
}

/** A card whose save is read back slowly, after somebody else saved revision 3 with its own page name. */
async function openOvertaken() {
  const read = slowRead();
  const design = savedDesign(1, createCardTemplate('labelled', 'en'), 'Card');
  let written: Written | undefined;
  const desk = await openDesignDesk(editorAddress('business-cards', `design=${designId(1)}`), {
    designs: [design],
    answer: ({ method, path, body }) => {
      if (!path.endsWith(design.id)) return undefined;
      if (method === 'PUT') {
        if (written) return Response.json({ title: 'Conflict' }, { status: 409 });
        written = body as Written;
        return Response.json({ data: { ...design, ...written, revision: 2 } });
      }
      if (!written) return undefined;
      const theirs = structuredClone(written);
      theirs.snapshot.pages[0]!.title = 'Theirs';
      return read.hold(() => Response.json({ data: { ...design, ...theirs, revision: 3 } }));
    },
  });
  return { desk, read };
}

describe('a design read back after somebody else saved it again', () => {
  const saveRenamed = async (card: DesignDeskControls, read: ReturnType<typeof slowRead>) => {
    await card.wrapper.get('input[aria-label="Design name"]').setValue('Renamed');
    read.next();
    await card.press('Save design');
  };

  it('keeps the words a field still holds, and refuses the next save', async () => {
    const { desk: card, read } = await openOvertaken();
    desk = card;
    await saveRenamed(card, read);
    await typeOpen('Page name', 'Mine');
    await read.arrive();
    expect(fieldValue(card.wrapper, 'Page name')).toBe('Mine');
    expect(card.access.dirty.value).toBe(true);

    await card.press('Save design');
    expect(card.saves()[1]!.body).toMatchObject({ expectedRevision: 2 });
    expect(card.wrapper.text()).toContain('Save design');
    expect(fieldValue(card.wrapper, 'Page name')).toBe('Mine');
  });

  it('shows their version when nothing was typed since', async () => {
    const { desk: card, read } = await openOvertaken();
    desk = card;
    await saveRenamed(card, read);
    await read.arrive();
    expect(fieldValue(card.wrapper, 'Page name')).toBe('Theirs');
    expect(card.access.dirty.value).toBe(false);
  });
});
