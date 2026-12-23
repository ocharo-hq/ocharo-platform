import { flushPromises } from '@vue/test-utils';
import { vi } from 'vitest';

import { confirmation, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import { createCardTemplate } from '@/domain/design/Templates';

import { savedDraft } from './Commerce';
import { designId, editorAddress, openDesignDesk, savedDesign } from './DesignDesk';
import { openDesk, Org, type DeskAnswer, type DeskRequest } from './DeskShell';
import { fieldControl, fieldValue, typeInto } from './Fields';

type Desk = Pick<Awaited<ReturnType<typeof openDesk>>, 'wrapper' | 'access' | 'close'>;

/** The numbered word a walk types; no id, class or generated name reads like one. */
export const wordNumber = (number: number): string => `word-no-${number}.`;
/** The words of a text, each once. */
export const wordsOf = (text: string): string[] => [...new Set(text.match(/word-no-\d+\./g) ?? [])];

/** The person who saves beside whoever drives the page. */
export const Colleague = '66666666-6666-4666-8666-666666666666';

/** The API's side of the records a walk edits: every revision stays, and a save names the one it was typed over. */
export class SavedRecords {
  /** The texts of each record, a revision each. */
  readonly records = new Map<string, string[]>();
  /** Who saved each revision; the first ones were there before. */
  private readonly authors = new Map<string, string[]>();
  /** Accepted saves that wrote over a revision whose words they do not hold. */
  readonly reverted: string[] = [];
  readonly all = () => [...this.records.values()].flat();
  revisionOf = (id: string) => this.records.get(id)!.length;
  textOf = (id: string) => this.records.get(id)!.at(-1)!;
  /** Saves over the expected revision, or refuses; `false` is the API's 409. */
  save(id: string, expected: number, text: string, person = Colleague): boolean {
    const texts = this.records.get(id) ?? [];
    if (texts.length !== expected) return false;
    this.authors.set(id, [...(this.authors.get(id) ?? texts.map(() => Colleague)), person]);
    const missing = wordsOf(texts.at(-1) ?? '').filter((word) => !wordsOf(text).includes(word));
    if (missing.length) this.reverted.push(`${id} ${expected}: ${missing.join()}`);
    this.records.set(id, [...texts, text]);
    return true;
  }
  /** Somebody else reads the record as it is now and saves a word more. */
  saveElsewhere(id: string, word: string): void {
    this.save(id, this.revisionOf(id), `${this.textOf(id)} ${word}`);
  }
  /** The API's refusal of a save over an older revision: the newest one, and who saved since. */
  refusal(id: string, expected: number): Response {
    const authors = this.authors.get(id) ?? [];
    const savedSince = [...new Set(authors.slice(expected).reverse())].map((personId) => ({
      personId,
      person: personId === Colleague ? 'Bek' : 'Operator',
      revisions: authors.slice(expected).filter((author) => author === personId).length,
      lastRevision: authors.lastIndexOf(personId) + 1,
      lastSavedAtUtc: '2026-12-23T09:05:00Z',
    }));
    const problem = { status: 409, code: 'Conflict', detail: 'The draft changed.', reason: 'revision_stale' };
    return Response.json({ ...problem, currentRevision: this.revisionOf(id), savedSince }, { status: 409 });
  }
}

/** One page that keeps unsaved work, driven as its person drives it. */
export interface KeptSurface {
  /** The record its text belongs to. */
  readonly record: string;
  readonly restoreLabel: string;
  readonly discardLabel: string;
  open(answer: DeskAnswer, server: SavedRecords, person: string): Promise<Desk>;
  /** The text on screen, or nothing while the record cannot be edited. */
  read(desk: Desk): string;
  /** Replaces the text; the field keeps the focus, so no field is left. */
  type(desk: Desk, text: string): Promise<void>;
  /** Saves the text; a question about a newer revision is left open. */
  save(desk: Desk): Promise<void>;
  /** Drops what is on screen, or puts it elsewhere, once a save of it was refused. */
  giveUp(desk: Desk): Promise<void>;
}

const button = (desk: Desk, label: string) => desk.wrapper.findAll('button').find((item) => item.text() === label);
async function click(desk: Desk, label: string): Promise<void> {
  await button(desk, label)?.trigger('click');
  await flushPromises();
}
/** Presses a button and agrees to what it asks. */
async function press(desk: Desk, label: string): Promise<void> {
  await click(desk, label);
  if (confirmation.value) resolveConfirmation(true);
  await flushPromises();
}
const conflict = () => Response.json({ title: 'Conflict' }, { status: 409 });
const DraftId = '33333333-3333-4333-8333-333333333333';
const Brand = { id: 'brand', organizationId: Org, name: 'Ocharo', timeZone: 'UTC' };
const isWrite = ({ method }: DeskRequest) => method !== 'GET';

export const draftSurface: KeptSurface = {
  record: DraftId,
  restoreLabel: 'Restore the text',
  discardLabel: 'Discard the text',
  async open(answer, server, person) {
    const draft = () => ({
      ...{ id: DraftId, brandId: 'brand', title: 'Autumn', revision: server.revisionOf(DraftId), status: 'draft' },
      ...{ updatedAtUtc: '2026-12-01T00:00:00Z', caption: server.textOf(DraftId), language: 'en', media: [] },
      ...{ destination: 'Telegram', sourceNotes: '', requestedReviewRevision: null, approval: null },
    });
    const desk = await openDesk(
      `/organizations/${Org}/drafts/${DraftId}`,
      (request) => {
        const answered = answer(request);
        if (answered) return answered;
        if (request.path.endsWith('/brands')) return Response.json({ data: [Brand] });
        if (!request.path.endsWith(`/drafts/${DraftId}`)) return undefined;
        const { expectedRevision, caption } = (request.body ?? {}) as { expectedRevision: number; caption: string };
        if (isWrite(request) && !server.save(DraftId, expectedRevision, caption, person))
          return server.refusal(DraftId, expectedRevision);
        return Response.json({ data: draft() });
      },
      person,
    );
    await flushPromises();
    return desk;
  },
  read: (desk) => fieldValue(desk.wrapper, 'Caption'),
  type: (desk, text) => typeInto(desk.wrapper, 'Caption', text),
  async save(desk) {
    if (button(desk, 'Save revision')?.attributes('disabled') === undefined)
      await desk.wrapper.get('form').trigger('submit');
    await flushPromises();
  },
  giveUp: (desk) => press(desk, 'Reload latest version'),
};

export const productSurface: KeptSurface = {
  record: 'brand',
  restoreLabel: 'Restore the text',
  discardLabel: 'Discard the text',
  async open(answer, server, person) {
    const draft = () =>
      savedDraft(server.revisionOf('brand'), (snapshot) => {
        snapshot.identity.name = server.textOf('brand');
      });
    const desk = await openDesk(
      `/organizations/${Org}/products`,
      (request) => {
        const answered = answer(request);
        if (answered) return answered;
        if (request.path.endsWith('/brands')) return Response.json({ data: [Brand] });
        if (!request.path.endsWith('/commerce')) return undefined;
        const { expectedRevision, snapshot } = (request.body ?? {}) as {
          expectedRevision: number;
          snapshot: { identity: { name: string } };
        };
        if (isWrite(request) && !server.save('brand', expectedRevision, snapshot.identity.name, person))
          return server.refusal('brand', expectedRevision);
        return Response.json({ data: draft() });
      },
      person,
    );
    await flushPromises();
    await press(desk, 'Brand identity');
    return desk;
  },
  read: (desk) => fieldValue(desk.wrapper, 'Brand name'),
  type: (desk, text) => typeInto(desk.wrapper, 'Brand name', text),
  save: (desk) => click(desk, 'Save draft'),
  giveUp: (desk) => press(desk, 'Discard changes'),
};

/** The name of a card's page: a field that hands its text over only once it is left. */
export const designSurface: KeptSurface = {
  record: designId(1),
  restoreLabel: 'Restore as new copy',
  discardLabel: 'Discard this copy',
  async open(answer, server, person) {
    const design = (id: string) => {
      const saved = savedDesign(1, createCardTemplate('labelled', 'en'), 'Card');
      saved.snapshot.pages[0]!.title = server.textOf(id);
      return { ...saved, id, revision: server.revisionOf(id) };
    };
    return openDesignDesk(editorAddress('business-cards', `design=${designId(1)}`), {
      person,
      answer: (request) => {
        const answered = answer(request);
        if (answered) return answered;
        const [, id] = /\/design-documents(?:\/([^/]+))?$/.exec(request.path) ?? [];
        if (!request.path.includes('/design-documents') || (!id && !isWrite(request))) return undefined;
        const { expectedRevision, snapshot } = (request.body ?? {}) as {
          expectedRevision?: number;
          snapshot: { pages: { title: string }[] };
        };
        const target = id ?? designId(server.records.size + 1);
        if (isWrite(request) && !server.save(target, expectedRevision ?? 0, snapshot.pages[0]!.title))
          return conflict();
        return Response.json({ data: design(target) });
      },
    });
  },
  read: (desk) => fieldValue(desk.wrapper, 'Page name'),
  type: (desk, text) => typeInto(desk.wrapper, 'Page name', text),
  async save(desk) {
    // The button takes the focus, so the field is left first.
    await fieldControl(desk.wrapper, 'Page name').trigger('change');
    await press(desk, 'Save design');
  },
  giveUp: (desk) => press(desk, 'Save copy'),
};

/** One version a person's tab holds, as the browser stores it. */
export interface StoredVersion {
  readonly person: string;
  readonly text: string;
}
/** Everything this tab keeps, whoever typed it. */
export const storedVersions = (persons: readonly string[]): StoredVersion[] =>
  Object.entries({ ...sessionStorage }).flatMap(([key, value]) => {
    const person = persons.find((id) => key.includes(id));
    if (!person || key.endsWith(':enabled')) return [];
    const kept = JSON.parse(value) as unknown;
    return (Array.isArray(kept) ? kept : [kept]).map((version) => ({ person, text: JSON.stringify(version) }));
  });

/** Makes the tab refuse to store anything, as a full one does; answers how to end that. */
export function refuseStorage(): () => void {
  const refused = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Refused', 'QuotaExceededError');
  });
  return () => refused.mockRestore();
}
