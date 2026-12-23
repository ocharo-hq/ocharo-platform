import { flushPromises } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmation, feedbackBus, resolveConfirmation } from '../src/application/common/UseFeedback';
import { RecoveryWriteDelayMs } from '../src/application/design/UseDraftRecovery';
import type { DesignSnapshot } from '../src/domain/design/EditorModels';
import {
  api,
  catalogueDocument,
  openDesigner,
  refused,
  RecoveryKey,
  rotate,
  rotation,
  serveCatalogue,
  type DesignerHost,
} from './helpers/DesignerHost';
import { OtherUser, OwnerUser, personalKey, publishSession } from './helpers/IdentitySessions';

vi.mock('../src/integration/design/DesignApi', async (original) => {
  const actual = await original<typeof import('../src/integration/design/DesignApi')>();
  return { ...actual, designApi: Object.fromEntries(Object.keys(actual.designApi).map((key) => [key, vi.fn()])) };
});

let host: DesignerHost;

async function open(revision = 2) {
  serveCatalogue(catalogueDocument(['Cover'], revision));
  host = await openDesigner();
  return host.editor;
}
/** A copy an earlier visit left, with the first mark turned to 33 degrees unless `edit` changes more. */
function leaveCopy(edit: (snapshot: DesignSnapshot) => void = () => {}, baseRevision = 2, title = 'Left behind') {
  const { snapshot } = catalogueDocument();
  snapshot.pages[0]!.elements[0]!.rotation = 33;
  edit(snapshot);
  const copy = { title, snapshot, baseRevision, savedAtUtc: '2026-12-01T09:00:00Z' };
  sessionStorage.setItem(RecoveryKey, JSON.stringify([copy]));
  return copy;
}
const stored = () => JSON.parse(sessionStorage.getItem(RecoveryKey) ?? 'null') as { [key: string]: unknown }[] | null;
/** Lets the pending write of a recovery copy run. */
const settle = () => vi.advanceTimersByTimeAsync(RecoveryWriteDelayMs);

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  feedbackBus.reset();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  resolveConfirmation(false);
  host.wrapper.unmount();
  vi.useRealTimers();
});

describe('the draft’s own copy', () => {
  it('is written once per pause rather than per edit, with the revision it started from (CF-08, CO-05)', async () => {
    const editor = await open();
    const write = vi.spyOn(Storage.prototype, 'setItem');
    for (let degrees = 1; degrees <= 20; degrees++) {
      rotate(editor, degrees);
      await flushPromises();
    }
    expect(write).not.toHaveBeenCalled();
    await settle();
    expect(write).toHaveBeenCalledOnce();
    expect(stored()).toMatchObject([{ title: 'Woven days', baseRevision: 2 }]);
    expect((stored()![0]!.snapshot as DesignSnapshot).pages[0]!.elements[0]!.rotation).toBe(20);
  });

  it('is written at once when the page closes or the designer goes away', async () => {
    const editor = await open();
    rotate(editor, 5);
    await flushPromises();
    window.dispatchEvent(new Event('pagehide'));
    expect(stored()).toHaveLength(1);
    rotate(editor, 6);
    await flushPromises();
    host.wrapper.unmount();
    expect((stored()![0]!.snapshot as DesignSnapshot).pages[0]!.elements[0]!.rotation).toBe(6);
  });

  it('is removed once Undo returns to the saved content (CF-21)', async () => {
    const editor = await open();
    rotate(editor, 5);
    await flushPromises();
    await settle();
    expect(stored()).toHaveLength(1);
    editor.undo();
    await flushPromises();
    expect(stored()).toBeNull();
  });

  it('is removed by a save, and by a confirmed discard but not by a failed one (CF-21)', async () => {
    const editor = await open();
    rotate(editor, 5);
    await flushPromises();
    await settle();
    await editor.save();
    expect(stored()).toBeNull();

    rotate(editor, 6);
    await flushPromises();
    await settle();
    const read = api.get.getMockImplementation()!;
    api.get.mockRejectedValueOnce(new Error('offline'));
    for (const expected of [1, 0]) {
      const reloading = editor.reload();
      resolveConfirmation(true);
      await reloading;
      await flushPromises();
      expect(stored() ?? []).toHaveLength(expected);
      api.get.mockImplementation(read);
    }
    expect(editor.recovery.value).toBeNull();
    expect(editor.dirty.value).toBe(false);
  });
});

describe('a copy from an earlier visit', () => {
  it('opens as one undo step holding its title and pages (CF-07)', async () => {
    leaveCopy();
    const editor = await open();
    expect(editor.recovery.value).toMatchObject({ title: 'Left behind', condition: 'intact', baseRevision: 2 });
    expect(editor.recoveryOutdated.value).toBe(false);
    await editor.restoreRecovery();
    expect([editor.title.value, rotation(editor), editor.recovery.value]).toEqual(['Left behind', 33, null]);
    expect(stored()).toMatchObject([{ title: 'Left behind' }]);
    editor.undo();
    expect([editor.title.value, rotation(editor), editor.dirty.value]).toEqual(['Woven days', 0, false]);
  });

  it('is not offered when it holds what the server holds', async () => {
    leaveCopy((snapshot) => (snapshot.pages[0]!.elements[0]!.rotation = 0), 2, 'Woven days');
    const editor = await open();
    expect(editor.recovery.value).toBeNull();
    expect(stored()).toBeNull();
  });

  it('older than the saved catalogue opens with the choice between the two, also after another end (CF-08)', async () => {
    leaveCopy(undefined, 5);
    for (const visit of ['first', 'second']) {
      const editor = await open(7);
      expect([visit, editor.recoveryOutdated.value]).toEqual([visit, true]);
      editor.restoreRecovery();
      expect(confirmation.value).toBeNull();
      expect([editor.title.value, editor.conflict.value]).toEqual(['Left behind', { revision: 5 }]);
      host.wrapper.unmount();
      expect(stored()).toMatchObject([{ title: 'Left behind', baseRevision: 5 }]);
    }
    const editor = await open(7);
    editor.restoreRecovery();
    await editor.keepMine();
    expect(api.save).toHaveBeenCalledExactlyOnceWith(catalogueDocument().id, 'Left behind', expect.anything(), 7);
    expect(editor.conflict.value).toBeNull();
  });

  it('is never sent over the newer revision before the choice, and Undo takes the choice away', async () => {
    leaveCopy(undefined, 5);
    const editor = await open(7);
    editor.restoreRecovery();
    api.save.mockResolvedValue(refused(409, 'The design changed.', 'stale_revision'));
    await editor.save();
    expect(api.save).toHaveBeenCalledExactlyOnceWith(catalogueDocument().id, 'Left behind', expect.anything(), 5);
    expect(editor.conflict.value).toEqual({ revision: 5 });
    editor.undo();
    expect([editor.title.value, editor.conflict.value]).toEqual(['Woven days', null]);
    editor.redo();
    expect(editor.conflict.value).toEqual({ revision: 5 });
    await editor.reloadTheirs();
    expect([editor.title.value, editor.conflict.value, editor.dirty.value]).toEqual(['Woven days', null, false]);
  });

  it('that the model refuses is kept, and opens once its values are corrected (CF-05)', async () => {
    const copy = leaveCopy((snapshot) => {
      snapshot.pages[0]!.title = '';
      snapshot.pages[0]!.elements[0]!.width = 0;
    });
    const editor = await open();
    expect(editor.recovery.value?.condition).toBe('repairable');
    expect(stored()).toEqual([copy]);
    await editor.restoreRecovery();
    expect(rotation(editor)).toBe(33);
    expect(editor.snapshot.value!.pages[0]).toMatchObject({ title: 'Page 1' });
    expect(editor.notice.value).toMatch(/were corrected/);
    await editor.save();
    expect(api.save).toHaveBeenCalledOnce();
  });

  it('that cannot be opened is downloaded as stored, and outlives later edits and a save (CF-05)', async () => {
    const copy = leaveCopy((snapshot) => (snapshot.locale = 'xx' as never));
    const editor = await open();
    expect(editor.recovery.value?.condition).toBe('unreadable');
    await editor.restoreRecovery();
    expect(editor.dirty.value).toBe(false);

    let file: Blob | undefined;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      file = blob as Blob;
      return 'blob:copy';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    editor.downloadRecovery();
    expect(JSON.parse(await file!.text())).toEqual(copy);

    rotate(editor, 12);
    await flushPromises();
    await settle();
    expect(stored()).toMatchObject([{ title: 'Woven days' }, copy]);
    await editor.save();
    expect(stored()).toEqual([copy]);
    editor.dismissRecovery();
    expect(editor.recovery.value).toBeNull();
    expect(stored()).toBeNull();
  });

  it('left by the previous app version, a single copy with neither revision nor owner, is offered to one person', async () => {
    const { title, snapshot } = leaveCopy();
    sessionStorage.clear();
    sessionStorage.setItem(`ocharo-catalogue-design:${catalogueDocument().id}`, JSON.stringify({ title, snapshot }));
    const editor = await open();
    expect(editor.recovery.value).toMatchObject({ title: 'Left behind', condition: 'intact' });
    expect(editor.recoveryOutdated.value).toBe(false);
    host.wrapper.unmount();
    publishSession(OtherUser);
    expect((await open()).recovery.value).toBeNull();
  });

  it('belongs to the person who made it, in their organization', async () => {
    const editor = await open();
    rotate(editor, 7);
    await flushPromises();
    host.wrapper.unmount();
    for (const user of [
      OtherUser,
      { ...OwnerUser, organization: { ...OwnerUser.organization!, id: 'another-organization' } },
    ]) {
      publishSession(user);
      expect((await open()).recovery.value).toBeNull();
      host.wrapper.unmount();
    }
    publishSession(OwnerUser);
    expect((await open()).recovery.value).toMatchObject({ title: 'Woven days', condition: 'intact' });
  });

  it('stays with its own catalogue when the route opens another one', async () => {
    const editor = await open();
    rotate(editor, 7);
    await flushPromises();
    const other = '22222222-2222-2222-2222-222222222222';
    api.get.mockImplementation(async () => ResultExtensions.ok({ ...catalogueDocument(['Other']), id: other }));
    const leaving = host.router.push(`/catalogues/${other}/pdf`);
    await flushPromises();
    resolveConfirmation(true);
    await leaving;
    await flushPromises();
    await flushPromises();
    expect(editor.document.value!.id).toBe(other);
    expect(stored()).toMatchObject([{ title: 'Woven days', baseRevision: 2 }]);
    expect(sessionStorage.getItem(personalKey(`design:${other}`))).toBeNull();
  });
});
