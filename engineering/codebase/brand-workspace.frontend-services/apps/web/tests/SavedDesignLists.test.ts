import { flushPromises } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { feedbackBus, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import type { CatalogueMetadata, DesignDocument } from '@/domain/common/models/EditorModels';
import { createCatalogue } from '@/domain/design/catalogue/CatalogueDocuments';
import { createCardTemplate } from '@/domain/design/Templates';

import { BrandId, editorAddress, openDesignDesk, savedDesign, type DesignDeskControls } from './helpers/DesignDesk';

let desk: DesignDeskControls | undefined;
afterEach(() => {
  resolveConfirmation(false);
  desk?.close();
  desk = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const metadata: CatalogueMetadata = {
  slug: 'spring',
  description: '',
  isActive: true,
  outputs: { web: false, pdf: true },
  web: { theme: 'editorial', pages: [] },
};
/** Saved designs, the first one changed last, so the list shows them in this order. */
const numbered = (count: number, make: (title: string) => DesignDocument['snapshot'], name: string) =>
  Array.from({ length: count }, (_, index): DesignDocument => {
    const title = `${name} ${index + 1}`;
    return {
      ...savedDesign(1, make(title), title),
      id: `${String(index + 1).padStart(8, '0')}-0000-4000-8000-000000000000`,
      updatedAtUtc: new Date(Date.UTC(2026, 9, 1) - index * 60_000).toISOString(),
    };
  });
const catalogues = (count: number) =>
  numbered(count, (title) => createCatalogue(title, 'en', metadata, BrandId), 'Season');
const lists = () =>
  desk!.requests.filter(({ path, method }) => path.endsWith('/design-documents') && method === 'GET').map(read);
const read = ({ search }: { search: string }) => search.replace(/^\?kind=[a-z-]+&/, '');
const titles = () => desk!.wrapper.findAll('.catalogue-grid h2').map((item) => item.text());

describe('the catalogue gallery', () => {
  it('shows one page of cards and brings the next ones on demand', async () => {
    desk = await openDesignDesk(editorAddress('catalogue'), { designs: catalogues(60) });
    expect(lists()).toEqual(['limit=24&offset=0']);
    expect(titles()).toHaveLength(24);
    expect(titles()[0]).toBe('Season 1');

    await desk.press('Show more');
    await vi.waitFor(() => expect(titles().length).toBeGreaterThan(24));
    expect(lists()[1]).toMatch(/&offset=24$/);
    expect(new Set(titles()).size).toBe(titles().length);
  });

  it('asks the server once for what a search finds, however many catalogues there are', async () => {
    desk = await openDesignDesk(editorAddress('catalogue'), { designs: catalogues(130) });
    await desk.wrapper.get('.search input').setValue(' season 12 & 50%');
    await vi.waitFor(() => expect(desk!.wrapper.text()).toContain('No catalogues match this search.'));
    await desk.wrapper.get('.search input').setValue('season 128');
    await vi.waitFor(() => expect(titles()).toEqual(['Season 128']));
    expect(lists().slice(1)).toEqual([
      'limit=24&offset=0&search=season+12+%26+50%25',
      'limit=24&offset=0&search=season+128',
    ]);
    await desk.wrapper.get('.search input').setValue('winter');
    await vi.waitFor(() => expect(desk!.wrapper.text()).toContain('No catalogues match this search.'));
  });

  it('acts on what the designer saved last, however soon after it opens again', async () => {
    const [design] = catalogues(1);
    desk = await openDesignDesk(editorAddress('catalogue'), {
      designs: [design!],
      answer: ({ path, body }) =>
        path.endsWith('/archive')
          ? Response.json({ data: { ...design!, ...(body as object), archived: true, revision: 3 } })
          : undefined,
    });
    expect(titles()).toEqual(['Season 1']);
    await desk.router.push(editorAddress('catalogue', `design=${design!.id}&mode=pdf`));
    const name = 'input[aria-label="Design name"]';
    await vi.waitFor(() => expect(desk!.wrapper.find(name).exists()).toBe(true));
    await desk.wrapper.get(name).setValue('Renamed season');
    await desk.press('Save design');
    await vi.waitFor(() => expect(desk!.access.dirty.value).toBe(false));

    await desk.router.push(editorAddress('catalogue'));
    await vi.waitFor(() => expect(titles()).toEqual(['Renamed season']));
    await desk.press('Remove');
    resolveConfirmation(true);
    await flushPromises();
    const archived = desk.requests.find(({ path }) => path.endsWith('/archive'));
    expect(archived?.body).toEqual({ expectedRevision: 2 });
  });

  it('says each failed read, the same one twice too', async () => {
    let isDown = false;
    desk = await openDesignDesk(editorAddress('catalogue'), {
      designs: catalogues(2),
      answer: ({ path }) =>
        isDown && path.endsWith('/design-documents') ? Response.json({ status: 503 }, { status: 503 }) : undefined,
    });
    const notify = vi.spyOn(feedbackBus, 'notify');
    isDown = true;
    for (const failures of [1, 2]) {
      await desk.press('Refresh');
      await vi.waitFor(() => expect(notify).toHaveBeenCalledTimes(failures));
      await vi.waitFor(() => expect(desk!.byText('button', 'Refresh').attributes('disabled')).toBeUndefined());
    }
    expect(titles()).toHaveLength(2);
  });
});

describe('the saved designs of an editor', () => {
  it('name how many there are in all, and load the rest on demand', async () => {
    const cards = numbered(60, () => createCardTemplate('labelled', 'en'), 'Card');
    desk = await openDesignDesk(editorAddress('business-cards'), { designs: cards });
    const library = desk.wrapper.get('[aria-label="Saved designs"]');
    expect(desk.wrapper.get('.design-heading .quiet-button span').text()).toBe('60');
    expect(library.findAll('a.saved-design')).toHaveLength(24);
    expect(desk.wrapper.findAll('.recent-designs a.saved-design')).toHaveLength(3);

    await desk.press('Show more');
    await vi.waitFor(() => expect(library.findAll('a.saved-design').length).toBeGreaterThan(24));
    const read = desk.requests.length;
    await library.get('input[type="search"]').setValue('card 59');
    await vi.waitFor(() => expect(library.findAll('a.saved-design')).toHaveLength(1));
    expect(desk.requests.slice(read).map(({ search }) => search)).toEqual([
      '?kind=business-card&limit=24&offset=0&search=card+59',
    ]);
    expect(desk.wrapper.get('.design-heading .quiet-button span').text()).toBe('60');
    expect(desk.wrapper.findAll('.recent-designs a.saved-design')).toHaveLength(3);
  });
});
