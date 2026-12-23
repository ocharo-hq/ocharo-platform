import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { feedbackBus, resolveConfirmation } from '../src/application/common/UseFeedback';
import { CatalogueMetadataExtensions } from '../src/domain/design/CatalogueMetadataExtensions';
import type { DesignDocument } from '../src/domain/design/EditorModels';
import { designApi } from '../src/integration/design/DesignApi';
import '../src/presentation/design/CatalogueGalleryPage.vue';
import { mountCatalogue, SelectStub } from './helpers/CatalogueApp';
import { refused } from './helpers/DesignerHost';
import { documentFixture } from './NativeDesignFixture';

let wrapper: VueWrapper;
let messages: string[];
let unsubscribe = () => {};

/** The catalogue as someone else saved it since: a new description and a web page. */
function theirs(): DesignDocument {
  const value = documentFixture();
  value.revision = 3;
  value.snapshot.catalogue!.description = 'Their description';
  value.snapshot.catalogue!.web.pages = [
    { id: 'added', title: 'Added', layout: 'grid', isActive: true, productIds: ['nimcha-v01'] },
  ];
  return value;
}
const dialog = () => document.querySelector<HTMLElement>('.catalogue-settings-modal')!;
const nameField = () => dialog().querySelector<HTMLInputElement>('input[maxlength="160"]')!;
const press = async (text: string) => {
  [...dialog().querySelectorAll('button')].find((button) => button.textContent?.trim() === text)!.click();
  await flushPromises();
};
async function submit() {
  dialog()
    .querySelector('form')!
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await flushPromises();
}

/** Opens the settings, renames the catalogue and saves it into a newer revision. */
async function refuseRename(latest: DesignDocument, detail: string, reason: string) {
  const { snapshot, ...summary } = documentFixture();
  vi.spyOn(designApi, 'list').mockResolvedValue(ResultExtensions.ok([{ ...summary, locale: snapshot.locale }]));
  vi.spyOn(designApi, 'get').mockResolvedValue(ResultExtensions.ok(documentFixture()));
  vi.spyOn(designApi, 'save').mockResolvedValueOnce(refused(409, detail, reason));
  ({ wrapper } = await mountCatalogue('/catalogues', { stubs: { CatalogueSelect: SelectStub } }));
  await vi.waitFor(() => expect(wrapper.find('.catalogue-grid article').exists()).toBe(true));
  await wrapper
    .findAll('.card-actions button')
    .find((button) => button.text() === 'Settings')!
    .trigger('click');
  await flushPromises();
  nameField().value = 'My name';
  nameField().dispatchEvent(new Event('input', { bubbles: true }));
  vi.mocked(designApi.get).mockResolvedValue(ResultExtensions.ok(latest));
  await submit();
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

describe('catalogue settings saved elsewhere first', () => {
  it('shows both versions, and keeps mine without losing what the other person changed', async () => {
    await refuseRename(theirs(), 'The catalogue changed. Reload before saving.', 'stale_revision');
    const alert = dialog().querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain('This catalogue was saved elsewhere. Your settings are still here.');
    expect([...alert.querySelectorAll('dt')].map((item) => item.textContent?.trim())).toEqual(['Name']);
    expect(messages).toEqual([]);

    vi.mocked(designApi.save).mockResolvedValue(ResultExtensions.ok({ ...theirs(), title: 'My name', revision: 4 }));
    await press('Keep mine');
    const [, title, snapshot, revision] = vi.mocked(designApi.save).mock.lastCall!;
    expect([title, revision]).toEqual(['My name', 3]);
    expect(snapshot.catalogue).toMatchObject({ description: 'Their description', web: { pages: [{ id: 'added' }] } });
    expect(dialog()).toBeNull();
  });

  it('takes theirs into the form', async () => {
    await refuseRename(
      { ...theirs(), title: 'Their name' },
      'The catalogue changed. Reload before saving.',
      'stale_revision',
    );
    await press('Take theirs');
    expect(nameField().value).toBe('Their name');
    expect(dialog().querySelector('textarea')!.value).toBe('Their description');
    expect(dialog().querySelector('[role="alert"]')).toBeNull();
    expect(designApi.save).toHaveBeenCalledOnce();
  });

  it('offers no choice when the refusal is about something else', async () => {
    await refuseRename(theirs(), 'This catalogue slug is already used in this language.', 'slug_taken');
    expect(messages).toEqual(['This catalogue slug is already used in this language.']);
    expect(dialog().querySelector('[role="alert"]')).toBeNull();
    expect(nameField().value).toBe('My name');
  });
});

describe('merging catalogue settings', () => {
  const settings = (edit: (value: ReturnType<typeof base>) => void = () => {}) => {
    const value = base();
    edit(value);
    return value;
  };
  function base() {
    const { title, snapshot } = documentFixture();
    return { name: title, metadata: structuredClone(snapshot.catalogue!) };
  }

  it('keeps each setting changed here, takes every other one, and never touches the web pages', () => {
    const mine = settings((value) => {
      value.metadata.slug = 'mine';
      value.metadata.outputs.pdf = false;
    });
    const stored = settings((value) => {
      value.metadata.slug = 'theirs';
      value.metadata.isActive = false;
      value.metadata.outputs.web = false;
      value.metadata.web.theme = 'grid';
    });
    const merged = CatalogueMetadataExtensions.merge(base(), mine, stored);
    expect(merged.metadata).toMatchObject({
      slug: 'mine',
      isActive: false,
      outputs: { web: false, pdf: false },
      web: { theme: 'grid' },
    });
    expect(CatalogueMetadataExtensions.differences(merged, stored).map(({ key }) => key)).toEqual(['slug', 'pdf']);
  });
});
