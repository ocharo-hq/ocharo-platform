import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmation, resolveConfirmation } from '../src/application/common/UseFeedback';
import { designApi } from '../src/integration/design/DesignApi';
import { documentFixture, sourceFixture } from './NativeDesignFixture';
import { mountCatalogue, SelectStub } from './helpers/CatalogueApp';
import { OtherUser, OwnerUser, publishSession } from './helpers/IdentitySessions';

vi.mock('../src/integration/design/DesignApi', async (original) => {
  const actual = await original<typeof import('../src/integration/design/DesignApi')>();
  return { ...actual, designApi: Object.fromEntries(Object.keys(actual.designApi).map((key) => [key, vi.fn()])) };
});

const ok = ResultExtensions.ok;
let wrapper: VueWrapper;

/** The cover note, which hands its text to the draft only when it is left. */
function note(): HTMLTextAreaElement {
  const label = [...document.querySelectorAll('label')].find((item) => item.textContent?.trim() === 'Cover note')!;
  return document.getElementById(label.htmlFor) as HTMLTextAreaElement;
}
const buttons = () => [...document.querySelectorAll('button')].map((button) => button.textContent?.trim() ?? '');

async function signIn(user: typeof OwnerUser) {
  publishSession(user);
  await flushPromises();
}
/** Types a cover note and stays in it, as a person does whose session changes in another tab. */
async function typeNote(value: string) {
  note().focus();
  note().value = value;
  note().dispatchEvent(new Event('input', { bubbles: true }));
  await flushPromises();
}

beforeEach(async () => {
  sessionStorage.clear();
  vi.mocked(designApi.get).mockImplementation(async () => ok(documentFixture()));
  vi.mocked(designApi.source).mockImplementation(async () => ok(sourceFixture()));
  vi.mocked(designApi.revisions).mockResolvedValue(ok([]));
  vi.mocked(designApi.releases).mockResolvedValue(ok([]));
  const path = `/catalogues/${documentFixture().id}/web`;
  wrapper = (await mountCatalogue(path, { stubs: { CatalogueSelect: SelectStub } })).wrapper;
  await flushPromises();
});
afterEach(() => {
  resolveConfirmation(false);
  wrapper.unmount();
  document.body.innerHTML = '';
});

describe('another person signing in at an open designer', () => {
  it('gets the saved catalogue, and the first one is offered the text they were still typing', async () => {
    const saved = note().value;
    await typeNote('Typed and not left');
    await signIn(OtherUser);
    expect([note().value, confirmation.value]).toEqual([saved, null]);
    expect(buttons()).not.toContain('Restore recovery copy');

    await signIn(OwnerUser);
    const restore = [...document.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Restore recovery copy',
    )!;
    restore.click();
    await flushPromises();
    expect(note().value).toBe('Typed and not left');
  });

  it('leaves the first one’s copy alone while editing the same catalogue', async () => {
    await typeNote('First person');
    await signIn(OtherUser);
    await typeNote('Second person');
    await signIn(OwnerUser);
    expect(Object.keys(sessionStorage).filter((key) => key.includes('design:'))).toHaveLength(2);
    const copies = Object.values(sessionStorage) as string[];
    expect(copies.filter((value) => value.includes('First person'))).toHaveLength(1);
    expect(copies.filter((value) => value.includes('Second person'))).toHaveLength(1);
  });
});
