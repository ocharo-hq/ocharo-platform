import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import type { CatalogueMetadata, DesignSnapshot } from '@/domain/common/models/EditorModels';
import { createCatalogue } from '@/domain/design/catalogue/CatalogueDocuments';
import { createCardTemplate } from '@/domain/design/Templates';

import {
  BrandId,
  designId,
  editorAddress,
  openDesignDesk,
  savedDesign,
  type DesignDeskControls,
} from './helpers/DesignDesk';

let desk: DesignDeskControls | undefined;
/** Lets the save in flight reach the store; until then it stays open. */
let finish: (() => void) | undefined;
beforeEach(() => sessionStorage.clear());
afterEach(() => {
  resolveConfirmation(false);
  desk?.close();
  desk = finish = undefined;
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const metadata: CatalogueMetadata = {
  slug: 'spring',
  description: '',
  isActive: true,
  outputs: { web: true, pdf: true },
  web: { theme: 'editorial', pages: [{ id: 'one', title: 'One', layout: 'grid', isActive: true, productIds: [] }] },
};
/** Opens a design whose first save waits for `finish`. */
async function open(address: string, snapshot: DesignSnapshot): Promise<DesignDeskControls> {
  let saved: { title: string; snapshot: DesignSnapshot } | undefined;
  const design = savedDesign(1, snapshot, 'Spring');
  desk = await openDesignDesk(address, {
    designs: [design],
    answer: ({ method, body, path }) => {
      if (saved && method === 'GET' && path.endsWith(design.id))
        return Response.json({ data: { ...design, ...saved, revision: 2 } });
      if (method !== 'PUT' || saved) return undefined;
      return new Promise((resolve) => {
        finish = () => {
          saved = body as typeof saved;
          resolve(Response.json({ data: { ...design, ...saved, revision: 2 } }));
        };
      });
    },
  });
  return desk;
}
const openCard = () =>
  open(editorAddress('business-cards', `design=${designId(1)}`), createCardTemplate('labelled', 'en'));
const name = () => desk!.wrapper.get<HTMLInputElement>('input[aria-label="Design name"], .catalogue-title').element;
const pageName = () =>
  desk!.wrapper
    .findAll('label')
    .find((item) => item.text().startsWith('Page name'))!
    .get('input').element;
/** Types over a field's text as a browser reports it: one `input`, and a `change` once the field is left. */
function type(field: HTMLInputElement, text: string): void {
  field.value = text;
  field.dispatchEvent(new Event('input', { bubbles: true }));
}
const leave = (field: HTMLInputElement) => field.dispatchEvent(new Event('change', { bubbles: true }));
async function saveNow(): Promise<void> {
  await desk!.keys('s', { mod: true });
  await vi.waitFor(() => expect(finish).toBeDefined());
}
async function finishSave(): Promise<void> {
  finish!();
  await flushPromises();
  await vi.waitFor(() => expect(desk!.access.busy.value).toBe(false));
  await flushPromises();
}

describe('what is typed while a save runs', () => {
  it('stays in the name, and waits for the next save', async () => {
    await openCard();
    const field = name();
    field.focus();
    type(field, 'Spring card ');
    await saveNow();
    expect(field.disabled).toBe(false);
    expect(document.activeElement).toBe(field);
    type(field, 'Spring card renamed');
    await finishSave();

    expect(name().value).toBe('Spring card renamed');
    expect(desk!.access.dirty.value).toBe(true);
    await desk!.press('Save design');
    expect(desk!.saves()[1]!.body).toMatchObject({ title: 'Spring card renamed', expectedRevision: 2 });
  });

  it('keeps the space before the next word, which is no change of its own', async () => {
    await openCard();
    const field = name();
    field.focus();
    type(field, 'Spring card ');
    await saveNow();
    expect(desk!.saves()[0]!.body).toMatchObject({ title: 'Spring card' });
    await finishSave();
    expect(field.value).toBe('Spring card ');
    expect(desk!.access.dirty.value).toBe(false);
  });

  it('stays in a field that hands its text over later, and in the design', async () => {
    await openCard();
    type(name(), 'Spring card');
    const field = pageName();
    field.focus();
    await saveNow();
    expect(field.closest('fieldset')!.disabled).toBe(false);
    type(field, 'Portrait');
    await finishSave();
    expect(field.value).toBe('Portrait');
    expect(document.activeElement).toBe(field);

    leave(field);
    await flushPromises();
    expect(desk!.access.dirty.value).toBe(true);
    await desk!.press('Save design');
    const { snapshot } = desk!.saves()[1]!.body as { snapshot: DesignSnapshot };
    expect(snapshot.pages[0]!.title).toBe('Portrait');
  });

  it('is kept by tab recovery, over the revision just saved', async () => {
    await openCard();
    await desk!.press('Enable tab recovery');
    type(name(), 'Spring card');
    await saveNow();
    leave(Object.assign(pageName(), { value: 'Portrait' }));
    await finishSave();
    const kept = Object.values({ ...sessionStorage }).find((value) => value.includes('Portrait'));
    expect(kept).toBeDefined();
    expect(JSON.parse(kept!)).toMatchObject([{ source: { documentId: designId(1), revision: 2 } }]);
  });

  it('stays in the web designer too', async () => {
    await open(
      editorAddress('catalogue', `design=${designId(1)}&mode=web`),
      createCatalogue('Spring', 'en', metadata, BrandId),
    );
    await vi.waitFor(() => expect(name().disabled).toBe(false));
    type(name(), 'Spring renamed');
    const field = pageName();
    field.focus();
    await saveNow();
    type(field, 'Look book');
    await finishSave();
    expect(field.value).toBe('Look book');
    leave(field);
    await flushPromises();
    expect(desk!.wrapper.get('.page-choice').text()).toContain('Look book');
    expect(desk!.access.dirty.value).toBe(true);
  });
});
