import { flushPromises } from '@vue/test-utils';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { feedbackBus, resolveConfirmation } from '../src/application/common/UseFeedback';
import type { DesignDocument } from '../src/domain/design/EditorModels';
import {
  api,
  catalogueDocument,
  openDesigner,
  rotate,
  rotation,
  serveCatalogue,
  type DesignerHost,
} from './helpers/DesignerHost';
import { productFixture, sourceFixture } from './NativeDesignFixture';

vi.mock('../src/integration/design/DesignApi', async (original) => {
  const actual = await original<typeof import('../src/integration/design/DesignApi')>();
  return { ...actual, designApi: Object.fromEntries(Object.keys(actual.designApi).map((key) => [key, vi.fn()])) };
});

let host: DesignerHost;
let clock = Date.UTC(2026, 11, 1);
const messages: string[] = [];
let unsubscribe = () => {};

async function open(document: DesignDocument = catalogueDocument(['Cover', 'Looks'])) {
  serveCatalogue(document);
  host = await openDesigner();
  return host.editor;
}
beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  feedbackBus.reset();
  messages.length = 0;
  unsubscribe = feedbackBus.subscribe((notice) => {
    if (notice.tone === 'danger') messages.push(String(notice.description));
  });
  // Every test starts long after the last one, so a repeated notice is never held back as a duplicate.
  clock += 60_000;
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
});
afterEach(() => {
  resolveConfirmation(false);
  unsubscribe();
  host.wrapper.unmount();
});

describe('undo steps', () => {
  it('merges a slider drag into one step, back to the start value (CF-06)', async () => {
    const editor = await open();
    for (let degrees = 1; degrees <= 60; degrees++) {
      clock += 16;
      rotate(editor, degrees, 'mark-1:rotation');
    }
    expect(rotation(editor)).toBe(60);
    expect(editor.undo()).toBe(true);
    expect(rotation(editor)).toBe(0);
    expect(editor.canUndo.value).toBe(false);
    expect(editor.redo()).toBe(true);
    expect(rotation(editor)).toBe(60);
  });

  it('keeps another field, and the same field after a pause, as steps of their own (CF-06)', async () => {
    const editor = await open();
    rotate(editor, 10, 'mark-1:rotation');
    editor.change((next) => (next.pages[0]!.elements[0]!.opacity = 0.5), { coalesceKey: 'mark-1:opacity' });
    clock += 5_000;
    rotate(editor, 20, 'mark-1:rotation');
    editor.undo();
    expect([rotation(editor), editor.snapshot.value!.pages[0]!.elements[0]!.opacity]).toEqual([10, 0.5]);
    editor.undo();
    expect(editor.snapshot.value!.pages[0]!.elements[0]!.opacity).toBeUndefined();
    editor.undo();
    expect(rotation(editor)).toBe(0);
  });

  it('keeps the last fifty steps (CF-06)', async () => {
    const editor = await open();
    for (let degrees = 1; degrees <= 60; degrees++) rotate(editor, degrees);
    let steps = 0;
    while (editor.undo()) steps++;
    expect(steps).toBe(50);
    expect(rotation(editor)).toBe(10);
  });

  it('brings back the title and the pages a restored revision replaced (CF-07)', async () => {
    const editor = await open();
    const old = catalogueDocument(['Old cover'], 1);
    api.revision.mockResolvedValue(ResultExtensions.ok({ ...old, title: 'Last season' }));
    const restored = editor.restore(1);
    resolveConfirmation(true);
    await restored;
    expect([editor.title.value, editor.snapshot.value!.pages.length]).toEqual(['Last season', 1]);
    editor.undo();
    expect([editor.title.value, editor.snapshot.value!.pages.length]).toEqual(['Woven days', 2]);
    expect(editor.dirty.value).toBe(false);
  });

  it('undoes a typed title as one step (CF-07)', async () => {
    const editor = await open();
    for (const title of ['N', 'Ne', 'New']) editor.setTitle(title);
    expect(editor.title.value).toBe('New');
    editor.undo();
    expect(editor.title.value).toBe('Woven days');
    expect(editor.canUndo.value).toBe(false);
  });

  it('records nothing and keeps redo when an action changes nothing (CF-20)', async () => {
    const editor = await open();
    rotate(editor, 30);
    editor.undo();
    expect(editor.canRedo.value).toBe(true);
    const moveFirstPageUp = editor.change(() => {});
    expect([moveFirstPageUp, editor.replace(structuredClone(editor.snapshot.value!))]).toEqual([false, false]);
    expect([editor.canUndo.value, editor.canRedo.value, editor.dirty.value]).toEqual([false, true, false]);
  });
});

describe('edits the design model refuses (CF-05)', () => {
  it('leaves the draft as it was and says which value is wrong', async () => {
    const editor = await open();
    const before = editor.snapshot.value;
    expect(editor.change((next) => (next.pages[0]!.elements[0]!.width = Number('')))).toBe(false);
    expect(editor.snapshot.value).toBe(before);
    expect(editor.canUndo.value).toBe(false);
    expect(messages).toEqual(['Element “Mark” on page 1: the width is out of range.']);
    clock += 60_000;
    expect(editor.change((next) => (next.pages[1]!.title = ''))).toBe(false);
    expect(messages[1]).toMatch(/^Page 2 needs a title/);
  });

  it('never edits the previous content in place (CO-05)', async () => {
    const editor = await open();
    const before = editor.snapshot.value!;
    rotate(editor, 45);
    expect(before.pages[0]!.elements[0]!.rotation).toBe(0);
    expect(editor.snapshot.value).not.toBe(before);
  });
});

describe('saving', () => {
  it('ignores edits, replacements, undo and redo while a save runs (CF-18)', async () => {
    const editor = await open();
    rotate(editor, 10);
    rotate(editor, 20);
    editor.undo();
    let finish!: () => void;
    const save = api.save.getMockImplementation()!;
    api.save.mockImplementation(async (...sent) => {
      await new Promise<void>((resolve) => (finish = resolve));
      return save(...sent);
    });
    const saving = editor.save();
    const next = structuredClone(editor.snapshot.value!);
    next.pages.pop();
    expect(editor.busy.value).toBe(true);
    expect([rotate(editor, 90), editor.replace(next), editor.setTitle('Late'), editor.undo(), editor.redo()]).toEqual(
      Array.from({ length: 5 }, () => false),
    );
    finish();
    await saving;
    expect([rotation(editor), editor.snapshot.value!.pages.length, editor.title.value]).toEqual([10, 2, 'Woven days']);
    expect(editor.redo()).toBe(true);
    expect(rotation(editor)).toBe(20);
  });

  it('keeps the undo steps, so a mistake seen after saving can be undone (CF-19)', async () => {
    const editor = await open();
    rotate(editor, 15);
    await editor.save();
    expect([editor.dirty.value, editor.document.value!.revision]).toEqual([false, 3]);
    editor.undo();
    expect([rotation(editor), editor.dirty.value]).toEqual([0, true]);
    await editor.save();
    expect(api.save.mock.calls[1]![3]).toBe(3);
    expect(api.save.mock.calls[1]![2].pages[0]!.elements[0]!.rotation).toBe(0);
  });

  it('adds no undo step for the product fields and title spaces a save brings up to date (CF-19)', async () => {
    const document = catalogueDocument();
    document.snapshot.pages[0]!.elements.push({
      id: 'name-1',
      type: 'text',
      label: 'Name',
      text: 'Old name',
      binding: { kind: 'product', field: 'name', productId: productFixture().document.id },
      x: 10,
      y: 80,
      width: 80,
      height: 10,
    });
    const editor = await open(document);
    editor.setTitle('Woven nights ');
    await editor.save();
    const name = () => editor.snapshot.value!.pages[0]!.elements[1]!.text;
    expect([editor.title.value, name(), editor.dirty.value]).toEqual(['Woven nights', 'Waistcoat', false]);
    editor.undo();
    expect([editor.title.value, editor.canUndo.value]).toEqual(['Woven days', false]);
    editor.redo();
    expect([editor.title.value, name(), editor.dirty.value]).toEqual(['Woven nights', 'Waistcoat', false]);
  });

  it('takes the server’s content and drops the undo steps when it answers something else (CF-19)', async () => {
    const editor = await open();
    rotate(editor, 15);
    api.get.mockResolvedValue(ResultExtensions.ok({ ...catalogueDocument(['Theirs'], 4), title: 'Theirs' }));
    await editor.save();
    expect([editor.title.value, editor.document.value!.revision]).toEqual(['Theirs', 4]);
    expect([editor.dirty.value, editor.canUndo.value]).toEqual([false, false]);
  });

  it('counts a write the server acknowledged as saved although reading it back fails', async () => {
    const editor = await open();
    rotate(editor, 15);
    api.get.mockResolvedValue(ResultExtensions.fail(ApiFailureFactory.create('transport')));
    await editor.save();
    expect([editor.dirty.value, editor.document.value!.revision, rotation(editor)]).toEqual([false, 3, 15]);
    expect(messages).toHaveLength(1);
  });
});

describe('a save refused because someone saved first (CF-09)', () => {
  const conflict = () =>
    ResultExtensions.fail(ApiFailureFactory.create('http', new Response(null, { status: 409 }), {}));
  async function refused() {
    const editor = await open();
    editor.setTitle('Mine');
    rotate(editor, 15);
    const theirs = { ...catalogueDocument(['Cover', 'Looks', 'Added'], 6), title: 'Theirs' };
    api.save.mockResolvedValueOnce(conflict());
    api.get.mockResolvedValueOnce(ResultExtensions.ok(theirs));
    await editor.save();
    expect(editor.conflict.value).toEqual({ revision: 2 });
    expect([editor.title.value, rotation(editor), editor.dirty.value]).toEqual(['Mine', 15, true]);
    serveCatalogue(theirs);
    return editor;
  }

  it('keeps mine: saves the edits over the latest revision', async () => {
    const editor = await refused();
    await editor.keepMine();
    const [, title, snapshot, revision] = api.save.mock.calls.at(-1)!;
    expect([title, snapshot.pages[0]!.elements[0]!.rotation, revision]).toEqual(['Mine', 15, 6]);
    expect([editor.document.value!.revision, editor.dirty.value, editor.conflict.value]).toEqual([7, false, null]);
  });

  it('keeps mine without another revision when the server already holds the same edits', async () => {
    const editor = await refused();
    api.save.mockClear();
    api.get.mockResolvedValue(
      ResultExtensions.ok({
        ...catalogueDocument([], 3),
        title: 'Mine',
        snapshot: structuredClone(editor.snapshot.value!),
      }),
    );
    await editor.keepMine();
    expect(api.save).not.toHaveBeenCalled();
    expect([editor.document.value!.revision, editor.dirty.value, editor.conflict.value]).toEqual([3, false, null]);
  });

  it('reloads theirs, one Undo away from mine', async () => {
    const editor = await refused();
    await editor.reloadTheirs();
    expect([editor.title.value, editor.snapshot.value!.pages.length, editor.dirty.value]).toEqual(['Theirs', 3, false]);
    expect(editor.conflict.value).toBeNull();
    editor.undo();
    expect([editor.title.value, rotation(editor), editor.dirty.value]).toEqual(['Mine', 15, true]);
    await editor.save();
    expect(api.save.mock.calls.at(-1)![3]).toBe(6);
  });

  it('keeps offering both ways when the latest revision cannot be read', async () => {
    const editor = await refused();
    api.get.mockResolvedValue(ResultExtensions.fail(ApiFailureFactory.create('transport')));
    await editor.keepMine();
    await flushPromises();
    expect(editor.conflict.value).toEqual({ revision: 2 });
    expect(editor.title.value).toBe('Mine');
  });
});

describe('product fields', () => {
  it('brings refreshed products in as one undo step', async () => {
    const document = catalogueDocument();
    document.snapshot.pages[0]!.productIds = [productFixture().document.id];
    const editor = await open(document);
    const source = sourceFixture();
    source.products[0]!.revision = 9;
    api.source.mockResolvedValue(ResultExtensions.ok(source));
    await editor.refresh();
    expect(editor.snapshot.value!.productRevisions).toEqual({ 'nimcha-v01': 9 });
    expect(editor.notice.value).toBe('Product fields refreshed. Save to keep this version.');
    editor.undo();
    expect(editor.dirty.value).toBe(false);
  });
});
