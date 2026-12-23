import { flushPromises } from '@vue/test-utils';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { watch } from 'vue';

import { feedbackBus, resolveConfirmation } from '../src/application/common/UseFeedback';
import type { DesignDocument } from '../src/domain/design/EditorModels';
import {
  createDesignApi,
  DesignRequestTimeoutMs,
  ReleaseUploadTimeoutMs,
  type PreparedRelease,
} from '../src/integration/design/DesignApi';
import {
  api,
  catalogueDocument,
  openDesigner,
  rotate,
  serveCatalogue,
  type DesignerHost,
} from './helpers/DesignerHost';
import { stubDesignCanvas } from './helpers/DesignCanvasStub';
import { httpOver } from './helpers/TestHttp';

vi.mock('../src/integration/design/DesignApi', async (original) => {
  const actual = await original<typeof import('../src/integration/design/DesignApi')>();
  return { ...actual, designApi: Object.fromEntries(Object.keys(actual.designApi).map((key) => [key, vi.fn()])) };
});
vi.mock('jspdf', () => ({
  jsPDF: class {
    setProperties() {}
    addPage() {}
    addImage() {}
    output() {
      return new Blob(['pdf'], { type: 'application/pdf' });
    }
  },
}));

let host: DesignerHost;
let clock = Date.UTC(2026, 11, 2);
let downloads: MockInstance<() => void>;
const errors: string[] = [];
let unsubscribe = () => {};

async function open(document: DesignDocument = catalogueDocument(['One', 'Two', 'Three'])) {
  serveCatalogue(document);
  host = await openDesigner();
  return host.editor;
}
/** Runs `action` as soon as the designer announces a notice that starts with `text`. */
function onNotice(text: string, action: () => void): void {
  watch(
    () => host.editor.notice.value,
    (notice) => {
      if (notice.startsWith(text)) action();
    },
    { flush: 'sync' },
  );
}
const release = (id: string): PreparedRelease => ({
  id,
  designId: catalogueDocument().id,
  designRevision: 2,
  slug: 'woven-days',
  locale: 'en',
  title: 'Woven days',
  createdAtUtc: '2026-12-01T00:00:00Z',
  pages: [],
});
const summary = (id: string, publishedAtUtc: string | null) => ({
  id,
  designRevision: 2,
  slug: 'woven-days',
  locale: 'en',
  createdAtUtc: '2026-12-01T00:00:00Z',
  publishedAtUtc,
});

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  feedbackBus.reset();
  errors.length = 0;
  unsubscribe = feedbackBus.subscribe((notice) => {
    if (notice.tone === 'danger') errors.push(String(notice.description));
  });
  clock += 60_000;
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
  stubDesignCanvas();
  downloads = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  api.preparation.mockResolvedValue(
    ResultExtensions.ok({
      designRevision: 2,
      fingerprint: 'f'.repeat(64),
      pdfPageIds: ['page-1', 'page-2', 'page-3'],
      excludedProductIds: [],
    }),
  );
  api.prepare.mockResolvedValue(ResultExtensions.ok(release('release-1')));
  api.releases.mockResolvedValue(ResultExtensions.ok([]));
  api.publish.mockResolvedValue(ResultExtensions.ok(summary('release-1', '2026-12-02T00:00:00Z')));
});
afterEach(() => {
  resolveConfirmation(false);
  unsubscribe();
  host?.wrapper.unmount();
});

describe('cancelling (CF-17)', () => {
  it('downloads every page when nobody cancels', async () => {
    const editor = await open();
    await editor.download();
    expect(downloads).toHaveBeenCalledOnce();
    expect([editor.notice.value, editor.busy.value, editor.cancellable.value]).toEqual([
      'Download ready.',
      false,
      false,
    ]);
  });

  it('stops a download at page 2: no file, not busy, no error', async () => {
    const editor = await open();
    const notices: string[] = [];
    onNotice('Rendering', () => notices.push(editor.notice.value));
    onNotice('Rendering 2 of 3', () => {
      expect([editor.busy.value, editor.cancellable.value]).toEqual([true, true]);
      editor.cancel();
    });
    await editor.download();
    expect(notices).toEqual(['Rendering 1 of 3', 'Rendering 2 of 3']);
    expect(downloads).not.toHaveBeenCalled();
    expect([editor.busy.value, editor.notice.value, errors]).toEqual([false, 'Cancelled.', []]);
  });

  it('stops a release while it uploads, leaving nothing to publish', async () => {
    const editor = await open();
    let upload: AbortSignal | undefined;
    api.prepare.mockImplementation(
      (_id, _metadata, _bundle, signal) =>
        new Promise((resolve) => {
          upload = signal;
          signal!.addEventListener('abort', () =>
            resolve(ResultExtensions.fail(ApiFailureFactory.create('cancelled'))),
          );
          queueMicrotask(editor.cancel);
        }),
    );
    await editor.prepare();
    expect(upload?.aborted).toBe(true);
    expect([editor.prepared.value, editor.busy.value, editor.notice.value, errors]).toEqual([
      null,
      false,
      'Cancelled.',
      [],
    ]);
  });

  it('never cancels a save', async () => {
    const editor = await open();
    rotate(editor, 10);
    const saving = editor.save();
    expect([editor.busy.value, editor.cancellable.value]).toEqual([true, false]);
    editor.cancel();
    await saving;
    expect([editor.dirty.value, editor.notice.value]).toEqual([false, 'Catalogue saved.']);
  });

  it('says why the person cannot leave yet, then lets them', async () => {
    const editor = await open();
    onNotice('Rendering 2 of 3', () => void host.router.push('/stock').then(() => editor.cancel()));
    await editor.download();
    expect(errors).toEqual(['An export is still running. Cancel it or wait for it to finish, then leave.']);
    expect(host.router.currentRoute.value.path).not.toBe('/stock');
    await host.router.push('/stock');
    expect(host.router.currentRoute.value.path).toBe('/stock');
  });

  it('stops the export when the designer goes away', async () => {
    const editor = await open();
    onNotice('Rendering 2 of 3', () => host.wrapper.unmount());
    await editor.download();
    expect(downloads).not.toHaveBeenCalled();
  });
});

describe('releases', () => {
  it('clears the published release and lists it (CF-22)', async () => {
    const editor = await open();
    await editor.prepare();
    expect(editor.prepared.value?.id).toBe('release-1');
    expect(api.prepare.mock.calls[0]![2]!.pages.map((page) => page.id)).toEqual(['page-1', 'page-2', 'page-3']);
    api.releases.mockResolvedValue(ResultExtensions.ok([summary('release-1', '2026-12-02T00:00:00Z')]));
    const publishing = editor.publish();
    await flushPromises();
    resolveConfirmation(true);
    await publishing;
    expect(editor.prepared.value).toBeNull();
    expect(editor.releases.value.map((item) => item.id)).toEqual(['release-1']);
    expect(editor.notice.value).toBe('Catalogue published.');
    await editor.publish();
    expect(api.publish).toHaveBeenCalledOnce();
  });

  it('offers a prepared release only while the saved catalogue is the one it was prepared from', async () => {
    const editor = await open();
    await editor.prepare();
    rotate(editor, 10);
    expect(editor.prepared.value).toBeNull();
    editor.undo();
    expect(editor.prepared.value?.id).toBe('release-1');
    rotate(editor, 10);
    await editor.save();
    expect(editor.prepared.value).toBeNull();
  });
});

describe('requests that never answer (CP-04)', () => {
  /** Replaces the browser's deadlines with ones the test ends. */
  function deadlines() {
    const started: { ms: number; end: () => void }[] = [];
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const controller = new AbortController();
      started.push({ ms, end: () => controller.abort(new DOMException('Timed out', 'TimeoutError')) });
      return controller.signal;
    });
    return started;
  }
  const stalled = () => createDesignApi(httpOver((() => new Promise(() => {})) as typeof fetch));

  it('ends a stalled save as a timeout', async () => {
    const started = deadlines();
    const { id, title, snapshot } = catalogueDocument();
    const saving = stalled().save(id, title, snapshot, 2);
    await flushPromises();
    expect(started.map((item) => item.ms)).toEqual([DesignRequestTimeoutMs]);
    started[0]!.end();
    const saved = await saving;
    expect(!saved.ok && saved.failure.code).toBe('timeout');
  });

  it('gives a release upload longer, and still lets the person cancel it', async () => {
    const started = deadlines();
    const controller = new AbortController();
    const metadata = { expectedRevision: 2, fingerprint: 'f' };
    const preparing = stalled().prepare('design', metadata, { pdf: new Blob(['pdf']), pages: [] }, controller.signal);
    await flushPromises();
    expect(started.map((item) => item.ms)).toEqual([ReleaseUploadTimeoutMs]);
    controller.abort();
    const prepared = await preparing;
    expect(!prepared.ok && prepared.failure.code).toBe('cancelled');
  });

  it('leaves the designer usable with its edits after a save timed out', async () => {
    const editor = await open();
    rotate(editor, 10);
    api.save.mockResolvedValueOnce(ResultExtensions.fail(ApiFailureFactory.create('timeout')));
    await editor.save();
    expect([editor.busy.value, editor.dirty.value, errors]).toEqual([false, true, ['The operation timed out.']]);
  });
});
