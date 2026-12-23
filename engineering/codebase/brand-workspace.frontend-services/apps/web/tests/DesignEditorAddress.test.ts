import { flushPromises } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { confirmation, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import type { DesignSnapshot } from '@/domain/common/models/EditorModels';
import { createCardTemplate } from '@/domain/design/Templates';

import { designId, editorAddress, openDesignDesk, savedDesign, type DesignDeskControls } from './helpers/DesignDesk';
import { Org, unanswered } from './helpers/DeskShell';

let desk: DesignDeskControls | undefined;
afterEach(() => {
  resolveConfirmation(false);
  desk?.close();
  desk = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const card = (index: number) => savedDesign(index, createCardTemplate('labelled', 'en'), `Card ${index}`);
const media = `/organizations/${Org}/media`;
const name = () => desk!.wrapper.find<HTMLInputElement>('input[aria-label="Design name"]').element?.value;
const openPage = () => desk!.wrapper.get('.page-tile.active').text();
const address = () => window.location.pathname + window.location.search;
const opened = (title: string) => vi.waitFor(() => expect(name()).toBe(title));
async function leave(): Promise<void> {
  await desk!.router.push(media);
  await flushPromises();
}
/** Opens a saved card from the list and turns to its second page. */
async function openSecondPage(): Promise<void> {
  desk = await openDesignDesk(editorAddress('business-cards'), { designs: [card(1), card(2)] });
  await desk.wrapper.get('[aria-label="Saved designs"] a.saved-design').trigger('click');
  await opened('Card 1');
  await desk.wrapper.findAll('.page-tile')[1]!.trigger('click');
  await flushPromises();
  expect(address()).toBe(editorAddress('business-cards', `design=${designId(1)}&page=card-back`));
}

describe('the address of the open design', () => {
  it('brings the same design and page back after a visit to another section', async () => {
    await openSecondPage();
    await leave();
    expect(address()).toBe(media);
    window.history.back();
    await opened('Card 1');
    expect(openPage()).toContain('Back');
    expect(address()).toBe(editorAddress('business-cards', `design=${designId(1)}&page=card-back`));

    window.history.forward();
    await vi.waitFor(() => expect(desk!.router.currentRoute.value.path).toBe(media));
    window.history.back();
    await opened('Card 1');
    expect(openPage()).toContain('Back');
  });

  it('asks before Back or Forward drops unsaved edits, and keeps the editor after a no', async () => {
    await openSecondPage();
    await leave();
    window.history.back();
    await opened('Card 1');
    await desk!.wrapper.get('input[aria-label="Design name"]').setValue('Edited');
    await flushPromises();

    window.history.forward();
    await vi.waitFor(() => expect(confirmation.value).not.toBeNull());
    resolveConfirmation(false);
    await vi.waitFor(() => expect(address()).toContain('page=card-back'));
    expect(name()).toBe('Edited');

    window.history.forward();
    await vi.waitFor(() => expect(confirmation.value).not.toBeNull());
    resolveConfirmation(true);
    await vi.waitFor(() => expect(desk!.router.currentRoute.value.path).toBe(media));
    window.history.back();
    await opened('Card 1');
  });

  it('is not left when only the page of a design with unsaved edits changes', async () => {
    await openSecondPage();
    await desk!.wrapper.get('input[aria-label="Design name"]').setValue('Edited');
    await desk!.wrapper.findAll('.page-tile')[0]!.trigger('click');
    await flushPromises();
    expect(confirmation.value).toBeNull();
    expect(name()).toBe('Edited');
    expect(address()).toContain('page=card-front');
  });

  it('is a link of the app for every saved design, and asks about unsaved edits once', async () => {
    await openSecondPage();
    await desk!.wrapper.get('input[aria-label="Design name"]').setValue('Edited');
    await desk!.press('Saved designs 2');
    const second = desk!.wrapper.findAll('[aria-label="Saved designs"] a.saved-design')[1]!;
    await second.trigger('click');
    await flushPromises();
    expect(confirmation.value).not.toBeNull();
    resolveConfirmation(true);
    await opened('Card 2');
    expect(confirmation.value).toBeNull();
    window.history.back();
    await opened('Card 1');
  });

  it('opens a design again from the list after a new one took its place', async () => {
    await openSecondPage();
    await desk!.press('New from template');
    await opened('Ocharo · business card');
    expect(address()).toBe(editorAddress('business-cards'));
    await desk!.press('Saved designs 2');
    await desk!.wrapper.get('[aria-label="Saved designs"] a.saved-design').trigger('click');
    await flushPromises();
    resolveConfirmation(true);
    await opened('Card 1');
  });
});

describe('the reads of the editor', () => {
  it('open a linked design without waiting for the list', async () => {
    desk = await openDesignDesk(editorAddress('business-cards', `design=${designId(1)}`), {
      designs: [card(1)],
      answer: ({ path, method, signal }) =>
        path.endsWith('/design-documents') && method === 'GET' ? unanswered(signal) : undefined,
    });
    await opened('Card 1');
  });

  it('stop with the page: an upload and an export check end when it is left', async () => {
    desk = await openDesignDesk(editorAddress('business-cards', `design=${designId(1)}`), {
      designs: [card(1)],
      answer: ({ path, method, signal }) =>
        (path.endsWith('/media') && method === 'POST') || path.startsWith('/templates/')
          ? unanswered(signal)
          : undefined,
    });
    const input = desk.wrapper.get<HTMLInputElement>('input[aria-label="Upload design photo"]').element;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'photo.png', { type: 'image/png' })] });
    input.dispatchEvent(new Event('change'));
    await flushPromises();
    const upload = desk.requests.find((request) => request.method === 'POST')!;
    expect(upload.signal!.aborted).toBe(false);
    desk.wrapper.unmount();
    expect(upload.signal!.aborted).toBe(true);
  });
});

describe('a shipped catalogue', () => {
  it('starts a new design only once it has loaded, and keeps the open one after a no', async () => {
    const snapshot: DesignSnapshot = {
      schemaVersion: 1,
      kind: 'catalogue',
      templateId: 'fixture',
      locale: 'en',
      pages: [{ id: 'cover', title: 'Cover', width: 210, height: 297, background: '#ffffff', elements: [] }],
    };
    desk = await openDesignDesk(editorAddress('catalogue', `design=${designId(1)}&mode=pdf`), {
      designs: [savedDesign(1, snapshot, 'Season')],
    });
    await opened('Season');
    await desk.wrapper.get('input[aria-label="Design name"]').setValue('Edited');
    await desk.press('New from template');
    await vi.waitFor(() => expect(confirmation.value).not.toBeNull());
    resolveConfirmation(false);
    await flushPromises();
    expect(name()).toBe('Edited');

    await desk.press('New from template');
    await vi.waitFor(() => expect(confirmation.value).not.toBeNull());
    resolveConfirmation(true);
    await vi.waitFor(() => expect(name()).toContain('2026 collection'));
    expect(desk.wrapper.findAll('.page-tile')).toHaveLength(16);
  });
});
