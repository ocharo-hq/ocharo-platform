import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { confirmation, feedbackBus, resolveConfirmation } from '../src/application/common/UseFeedback';
import type { DesignDocument, DesignSummary } from '../src/domain/design/EditorModels';
import { createDesignApi, designApi } from '../src/integration/design/DesignApi';
import '../src/presentation/design/CatalogueGalleryPage.vue';
import { mountCatalogue, SelectStub } from './helpers/CatalogueApp';
import { httpOver } from './helpers/TestHttp';
import { documentFixture } from './NativeDesignFixture';

/** A design saved before catalogues had metadata of their own. */
function legacyDocument(): DesignDocument {
  const document = documentFixture();
  delete document.snapshot.catalogue;
  return { ...document, title: 'First lookbook' };
}
const summary = ({ snapshot, ...document }: DesignDocument): DesignSummary => ({
  ...document,
  locale: snapshot.locale,
  ...(snapshot.catalogue
    ? { catalogue: { ...snapshot.catalogue, web: { theme: 'editorial' as const, pageCount: 0 }, pdfPageCount: 1 } }
    : {}),
});

let wrapper: VueWrapper;
let messages: string[];
let unsubscribe = () => {};
async function openGallery(document: DesignDocument) {
  vi.spyOn(designApi, 'list').mockResolvedValue(ResultExtensions.ok([summary(document)]));
  vi.spyOn(designApi, 'get').mockResolvedValue(ResultExtensions.ok(document));
  vi.spyOn(designApi, 'save').mockImplementation(async (id, title, snapshot, revision = 0) =>
    ResultExtensions.ok({ ...document, id: id ?? 'new', title, snapshot, revision: revision + 1 }),
  );
  const mounted = await mountCatalogue('/catalogues', { stubs: { CatalogueSelect: SelectStub } });
  wrapper = mounted.wrapper;
  await vi.waitFor(() => expect(wrapper.find('.catalogue-grid article').exists()).toBe(true));
  return mounted.router;
}
const action = (label: string) => wrapper.findAll('.card-actions button').find((button) => button.text() === label)!;
const form = () => document.querySelector<HTMLFormElement>('.catalogue-settings-modal form')!;
/** Types a name into the open settings dialog. */
async function rename(value: string) {
  const name = form().querySelector<HTMLInputElement>('input[maxlength="160"]')!;
  name.value = value;
  name.dispatchEvent(new Event('input', { bubbles: true }));
  await flushPromises();
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  feedbackBus.reset();
  messages = [];
  unsubscribe = feedbackBus.subscribe((notice) => messages.push(String(notice.description)));
});
afterEach(() => {
  resolveConfirmation(false);
  unsubscribe();
  wrapper?.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('a design saved without catalogue metadata (CF-23)', () => {
  it('switches off and on from what its card shows: active, PDF only', async () => {
    await openGallery(legacyDocument());
    await action('Deactivate').trigger('click');
    await flushPromises();
    expect(messages).toEqual([]);
    const [id, title, snapshot, revision] = vi.mocked(designApi.save).mock.calls[0]!;
    expect([id, title, revision]).toEqual([documentFixture().id, 'First lookbook', 2]);
    expect(snapshot.catalogue).toEqual({
      slug: 'first-lookbook',
      description: '',
      isActive: false,
      outputs: { web: false, pdf: true },
      web: { theme: 'editorial', pages: [] },
    });
    expect(designApi.list).toHaveBeenCalledTimes(2);
  });

  it('reports a refused snapshot as a failed save, never as a failed load', async () => {
    await openGallery(documentFixture());
    vi.mocked(designApi.save).mockImplementation(() => {
      throw new TypeError('Cannot read properties of undefined');
    });
    await action('Deactivate').trigger('click');
    await flushPromises();
    expect(messages).toEqual(['Unable to save this catalogue.']);
    expect(action('Deactivate').attributes('aria-busy')).not.toBe('true');
    expect(designApi.list).toHaveBeenCalledTimes(1);
  });
});

describe('gallery writes', () => {
  it('holds every control until the list carries the new revision', async () => {
    await openGallery(documentFixture());
    let finishList!: () => void;
    vi.mocked(designApi.list).mockReturnValue(
      new Promise((resolve) => {
        finishList = () => resolve(ResultExtensions.ok([{ ...summary(documentFixture()), revision: 3 }]));
      }),
    );
    await action('Deactivate').trigger('click');
    await flushPromises();
    expect(designApi.save).toHaveBeenCalledOnce();
    expect(action('Remove').attributes('disabled')).toBeDefined();
    expect(wrapper.findAll('.card-actions button').map((button) => button.text())).toContain('Working…');
    finishList();
    await flushPromises();
    expect(action('Remove').attributes('disabled')).toBeUndefined();

    vi.spyOn(designApi, 'archive').mockResolvedValue(ResultExtensions.ok(undefined));
    await action('Remove').trigger('click');
    resolveConfirmation(true);
    await flushPromises();
    expect(designApi.archive).toHaveBeenCalledExactlyOnceWith(documentFixture().id, 3);
  });

  it('keeps the settings dialog and its edits when the save is refused', async () => {
    await openGallery(documentFixture());
    await action('Settings').trigger('click');
    await flushPromises();
    await rename('Renamed');
    vi.mocked(designApi.save).mockResolvedValue(ResultExtensions.fail(ApiFailureFactory.create('transport')));
    form().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flushPromises();
    expect(messages).toHaveLength(1);
    expect(form().querySelector<HTMLInputElement>('input[maxlength="160"]')!.value).toBe('Renamed');

    vi.mocked(designApi.save).mockResolvedValue(ResultExtensions.ok({ ...documentFixture(), title: 'Renamed' }));
    form().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flushPromises();
    expect(vi.mocked(designApi.save).mock.lastCall?.slice(0, 2)).toEqual([documentFixture().id, 'Renamed']);
    expect(form()).toBeNull();
  });

  it('reads designs through its own composable, never the integration in the page', () => {
    expect(readFileSync('src/presentation/design/CatalogueGalleryPage.vue', 'utf8')).not.toContain('designApi');
  });
});

describe('archived catalogues', () => {
  const kept = summary(documentFixture());
  const gone = { ...summary(documentFixture()), id: 'gone', title: 'Last winter', revision: 5, archived: true };
  const titles = () => wrapper.findAll('.catalogue-grid h2').map((heading) => heading.text());
  const choose = (label: string) =>
    wrapper
      .findAll('.gallery-filters button')
      .find((button) => button.text() === label)!
      .trigger('click');
  async function openArchive() {
    await openGallery(documentFixture());
    vi.mocked(designApi.list).mockImplementation(async (_signal, archived) =>
      ResultExtensions.ok(archived ? [kept, gone] : [kept]),
    );
    await choose('Archived');
    await flushPromises();
  }

  it('lists only them, with Restore as their one action', async () => {
    await openArchive();
    expect(vi.mocked(designApi.list).mock.lastCall?.[1]).toBe(true);
    expect(titles()).toEqual(['Last winter']);
    expect(wrapper.findAll('.catalogue-grid article button').map((button) => button.text())).toEqual(['Restore']);
    await choose('Current');
    await flushPromises();
    expect(titles()).toEqual([kept.title]);
  });

  it('restores one at its revision and reads the list again', async () => {
    await openArchive();
    const restore = vi.spyOn(designApi, 'restore').mockResolvedValue(ResultExtensions.ok(documentFixture()));
    vi.mocked(designApi.list).mockResolvedValue(ResultExtensions.ok([kept, { ...gone, archived: false }]));
    await action('Restore').trigger('click');
    await flushPromises();
    expect(restore).toHaveBeenCalledExactlyOnceWith('gone', 5);
    expect(titles()).toEqual([]);
    expect(wrapper.text()).toContain('No archived catalogues.');
  });

  it('shows why a restore was refused and keeps the card', async () => {
    await openArchive();
    const problem = new Response(
      JSON.stringify({ detail: 'This catalogue slug is already used in this language.', status: 409 }),
      { status: 409, headers: { 'content-type': 'application/problem+json' } },
    );
    const api = createDesignApi(httpOver((async () => problem) as typeof globalThis.fetch));
    vi.spyOn(designApi, 'restore').mockImplementation(api.restore);
    await action('Restore').trigger('click');
    await flushPromises();
    expect(messages).toEqual(['This catalogue slug is already used in this language.']);
    expect(titles()).toEqual(['Last winter']);
  });

  it('never calls the list empty when the archive could not be read', async () => {
    await openGallery(documentFixture());
    vi.mocked(designApi.list).mockResolvedValue(ResultExtensions.fail(ApiFailureFactory.create('transport')));
    await choose('Archived');
    await flushPromises();
    expect(wrapper.text()).toContain('Content unavailable');
    expect(wrapper.text()).not.toContain('No archived catalogues.');
  });
});

describe('unsaved catalogue settings (CX-04)', () => {
  it('asks before leaving and stays on Cancel, with the shared guard', async () => {
    const router = await openGallery(documentFixture());
    await action('Settings').trigger('click');
    await flushPromises();
    await router.push('/catalogues?from=settings');
    expect(confirmation.value).toBeNull();
    await rename('Unsaved name');

    await router.push('/stock');
    await flushPromises();
    expect(confirmation.value).toMatchObject({
      message: 'Discard unsaved catalogue settings?',
      confirmLabel: 'Discard changes',
    });
    const closing = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(true);
    resolveConfirmation(false);
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/catalogues');
    expect(form().querySelector<HTMLInputElement>('input[maxlength="160"]')!.value).toBe('Unsaved name');

    await router.push('/stock');
    await flushPromises();
    resolveConfirmation(true);
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/stock'));
  });

  it('leaves an unchanged gallery without a question', async () => {
    const router = await openGallery(documentFixture());
    await action('Settings').trigger('click');
    await flushPromises();
    await router.push('/stock');
    expect(confirmation.value).toBeNull();
    expect(router.currentRoute.value.path).toBe('/stock');
  });
});
