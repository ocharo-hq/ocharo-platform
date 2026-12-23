import { flushPromises } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { feedbackBus, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import { createCatalogue } from '@/domain/design/catalogue/CatalogueDocuments';

import { BrandId, designId, editorAddress, openDesignDesk, savedDesign } from './helpers/DesignDesk';

let desk: Awaited<ReturnType<typeof openDesignDesk>> | undefined;
afterEach(() => {
  resolveConfirmation(false);
  desk?.close();
  desk = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const Name = 'input[aria-label="Catalogue name"]';
const nameOf = () => desk!.wrapper.get<HTMLInputElement>(Name).element.value;
const address = () => Object.fromEntries(new URLSearchParams(window.location.search));
/** Opens the web designer on a catalogue somebody else saved meanwhile, and renames it. */
async function openStale(): Promise<void> {
  const snapshot = createCatalogue(
    'Season',
    'en',
    {
      slug: 'season',
      description: '',
      isActive: true,
      outputs: { web: true, pdf: false },
      web: { theme: 'editorial', pages: [] },
    },
    BrandId,
  );
  desk = await openDesignDesk(editorAddress('catalogue', `design=${designId(1)}&mode=web`), {
    designs: [savedDesign(1, snapshot, 'Season')],
    answer: ({ method }) =>
      method === 'PUT' ? Response.json({ status: 409, title: 'Conflict' }, { status: 409 }) : undefined,
  });
  await vi.waitFor(() => expect(desk!.wrapper.find(Name).exists()).toBe(true));
  await desk.wrapper.get(Name).setValue('My season');
}

describe('a catalogue somebody else saved meanwhile', () => {
  it('can be saved as a copy from the web designer, which then goes on with the copy', async () => {
    const notify = vi.spyOn(feedbackBus, 'notify');
    await openStale();
    await desk!.press('Save catalogue');
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ description: expect.stringContaining('Save a copy') }),
    );

    await desk!.press('Save copy');
    const [refused, copied] = desk!.saves();
    expect(refused!.method).toBe('PUT');
    expect(copied).toMatchObject({ method: 'POST', body: { kind: 'catalogue', title: 'My season' } });
    await flushPromises();
    expect(address()).toEqual({ design: designId(9), mode: 'web' });
    expect(nameOf()).toBe('My season');
    expect(desk!.access.dirty.value).toBe(false);

    // Refresh reads the copy, not the catalogue it was made from.
    await desk!.press('Refresh');
    await flushPromises();
    const reads = desk!.requests.filter(({ path, method }) => method === 'GET' && path.includes('/design-documents/'));
    expect(reads.at(-1)!.path).toContain(designId(9));
    expect(nameOf()).toBe('My season');
  });

  it('stays open with the edits when the copy is refused too', async () => {
    await openStale();
    const answer = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
        init?.method === 'POST'
          ? Promise.resolve(Response.json({ status: 503 }, { status: 503 }))
          : answer(input, init),
      ),
    );
    await desk!.press('Save copy');
    expect(address().design).toBe(designId(1));
    expect(nameOf()).toBe('My season');
    expect(desk!.access.dirty.value).toBe(true);
  });
});
