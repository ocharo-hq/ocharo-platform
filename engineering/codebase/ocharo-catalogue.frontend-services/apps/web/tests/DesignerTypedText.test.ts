import { flushPromises } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmation, feedbackBus, resolveConfirmation } from '../src/application/common/UseFeedback';
import type { DesignSnapshot } from '../src/domain/design/EditorModels';
import { api, catalogueDocument, RecoveryKey } from './helpers/DesignerHost';
import { openScreen, typeText, type DesignerScreen } from './helpers/DesignerScreen';
import { closesWithQuestion } from './helpers/SheetPages';

vi.mock('../src/integration/design/DesignApi', async (original) => {
  const actual = await original<typeof import('../src/integration/design/DesignApi')>();
  return { ...actual, designApi: Object.fromEntries(Object.keys(actual.designApi).map((key) => [key, vi.fn()])) };
});

const Question = 'Leave without saving catalogue changes? A recovery copy remains in this browser tab.';
let screen: DesignerScreen;

/** Opens a designer of one page with a caption, or of one web page. */
async function open(mode: 'web' | 'pdf' = 'pdf') {
  const value = catalogueDocument(['Cover']);
  value.snapshot.pages[0]!.elements.push({
    id: 'caption',
    type: 'text',
    label: 'Caption',
    text: 'Season',
    color: '#302b25',
    x: 10,
    y: 60,
    width: 80,
    height: 10,
  });
  value.snapshot.catalogue!.web.pages = [
    { id: 'looks', title: 'Looks', layout: 'spread', isActive: true, productIds: [] },
  ];
  screen = await openScreen(value, mode);
}
/** Types into a field and stays in it: no change event, as in a browser that has not left the field. */
async function type(label: string, value: string) {
  const field = screen.field(label);
  field.element.focus();
  await typeText(field, value);
}
async function openCaption() {
  screen.page.get<HTMLElement>('[data-element-id="caption"]').element.focus();
  await flushPromises();
}
/** The newest recovery copy as this tab keeps it now. */
const copy = () =>
  (JSON.parse(sessionStorage.getItem(RecoveryKey) ?? '[]') as { title: string; snapshot: DesignSnapshot }[])[0];

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  feedbackBus.reset();
  api.releases.mockResolvedValue(ResultExtensions.ok([]));
});
afterEach(() => {
  resolveConfirmation(false);
  screen.page.unmount();
});

describe('text still in a focused designer field', () => {
  it('counts as an edit before the field is left', async () => {
    await open();
    await type('Page title', 'Opening');
    expect(screen.status()).toBe('Unsaved changes · Revision 2');
    await type('Page title', 'Cover');
    await screen.field('Page title').trigger('change');
    expect(screen.status()).toBe('Saved · Revision 2');
  });

  it('is in the document and the recovery copy before the leave question is asked, and stays on Cancel', async () => {
    await open();
    await openCaption();
    await type('Text', 'Typed and not left');
    await screen.router.push('/stock');
    expect(confirmation.value?.message).toBe(Question);
    expect(copy()?.snapshot.pages[0]!.elements[1]!.text).toBe('Typed and not left');
    resolveConfirmation(false);
    await flushPromises();
    expect(screen.router.currentRoute.value.path).toMatch(/\/pdf$/);
    expect(screen.field('Text').element.value).toBe('Typed and not left');
    await screen.command('s');
    expect(api.save.mock.calls.at(-1)![2].pages[0]!.elements[1]!.text).toBe('Typed and not left');
  });

  it('is offered again after the person left', async () => {
    await open();
    await openCaption();
    await type('Text', 'Left behind');
    await screen.router.push('/stock');
    resolveConfirmation(true);
    await vi.waitFor(() => expect(screen.router.currentRoute.value.path).toBe('/stock'));
    await flushPromises();
    expect(copy()?.snapshot.pages[0]!.elements[1]!.text).toBe('Left behind');
  });

  it.each([
    ['pdf', 'Page title', (snapshot: DesignSnapshot) => snapshot.pages[0]!.title],
    ['web', 'Page title', (snapshot: DesignSnapshot) => snapshot.catalogue!.web.pages[0]!.title],
    ['web', 'Cover note', (snapshot: DesignSnapshot) => snapshot.catalogueSettings!.copyByLocale.en!.coverNote],
  ] as const)('is kept by a reload or a closed tab: %s, %s', async (mode, label, read) => {
    await open(mode);
    await type(label, 'Typed here');
    expect(closesWithQuestion()).toBe(true);
    expect(read(copy()!.snapshot)).toBe('Typed here');
  });

  it('is kept where a browser sends no question, only the page’s end', async () => {
    await open();
    await type('Page title', 'Swiped away');
    window.dispatchEvent(new Event('pagehide'));
    expect(copy()?.snapshot.pages[0]!.title).toBe('Swiped away');
  });

  it('returns a name being retyped to the whole name instead of keeping its first letter', async () => {
    await open();
    await type('Name', 'Wo');
    for (const value of ['W', '']) await typeText(screen.field('Name'), value);
    window.dispatchEvent(new Event('pagehide'));
    await flushPromises();
    expect([screen.field('Name').element.value, screen.status()]).toEqual(['Woven days', 'Saved · Revision 2']);
  });

  it('asks nothing when the typed text is the saved text again, or a value no design takes', async () => {
    await open();
    await type('Page title', 'Opening');
    await type('Page title', 'Cover');
    await type('Width', '5000');
    await screen.router.push('/stock');
    expect(confirmation.value).toBeNull();
    expect([screen.router.currentRoute.value.path, copy()]).toEqual(['/stock', undefined]);
  });

  it('goes into the reload question, and Cancel keeps it', async () => {
    await open();
    await type('Page title', 'Opening');
    await screen.button('Refresh').trigger('click');
    expect(confirmation.value?.message).toBe('Discard unsaved changes?');
    resolveConfirmation(false);
    await flushPromises();
    expect([screen.field('Page title').element.value, api.get.mock.calls.length]).toEqual(['Opening', 1]);
  });

  it('covers a colour typed into the picker, which the field hands over only when it is left', async () => {
    await open();
    await openCaption();
    await screen.field('Text color').trigger('click');
    await flushPromises();
    const hex = document.querySelector<HTMLInputElement>('[aria-label="Hex color"]')!;
    hex.focus();
    hex.value = '#aa3311';
    hex.dispatchEvent(new Event('input', { bubbles: true }));
    await flushPromises();
    expect(closesWithQuestion()).toBe(true);
    expect(copy()?.snapshot.pages[0]!.elements[1]!.color).toBe('#aa3311');
  });
});
