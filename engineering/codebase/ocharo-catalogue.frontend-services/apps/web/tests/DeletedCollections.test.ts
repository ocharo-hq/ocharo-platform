import { enableAutoUnmount, flushPromises, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCatalogueStore } from '../src/application/catalogue';
import { resolveConfirmation } from '../src/application/common/UseFeedback';
import type { DeletedCollection } from '../src/domain/catalogue/CatalogueModels';
import { catalogueApi, createCatalogueApi } from '../src/integration/catalogue';
import CollectionsPage from '../src/presentation/catalogue/CollectionsPage.vue';
import { storedCollection } from './helpers/Collections';
import { ok } from './helpers/ProductsHost';
import { Aziza } from './helpers/Releases';
import { button, openPage, refusal } from './helpers/SheetPages';
import { httpOver } from './helpers/TestHttp';

const deletion = (change: Partial<DeletedCollection> = {}): DeletedCollection => ({
  ...{ id: 'deletion-1', collectionId: 'spring', names: { uz: 'Bahor' }, revision: 3 },
  ...{ deletedAtUtc: '2026-12-20T09:00:00Z', deletedBy: Aziza },
  ...change,
});
const rows = (page: VueWrapper) => page.findAll('.deleted-collections li').map((row) => row.text());

async function openList() {
  const { wrapper } = await openPage(CollectionsPage);
  return wrapper;
}
async function unfold(page: VueWrapper) {
  const details = page.get<HTMLDetailsElement>('.deleted-collections');
  details.element.open = true;
  await details.trigger('toggle');
  await flushPromises();
}

enableAutoUnmount(afterEach);
afterEach(() => resolveConfirmation(false));
beforeEach(() => {
  useCatalogueStore().error.value = null;
  vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ok([]));
  vi.spyOn(catalogueApi, 'listCollections').mockResolvedValue(ok([storedCollection(4)]));
});

describe('deleted collections', () => {
  it('are read when somebody asks, and say who deleted each and when', async () => {
    const read = vi
      .spyOn(catalogueApi, 'deletedCollections')
      .mockResolvedValue(
        ok([deletion(), deletion({ id: 'deletion-2', collectionId: 'old', names: {}, deletedBy: null })]),
      );
    const page = await openList();
    expect(read).not.toHaveBeenCalled();
    await unfold(page);
    expect(rows(page)).toEqual([
      expect.stringMatching(/^Bahor \(spring\)\s*Deleted 20 Dec 2026, 14:00 by Aziza$/),
      expect.stringMatching(/^old\s*Deleted 20 Dec 2026, 14:00 by unknown$/),
    ]);
  });

  it('hold a collection as soon as it is deleted here', async () => {
    const read = vi.spyOn(catalogueApi, 'deletedCollections').mockResolvedValue(ok([]));
    vi.spyOn(catalogueApi, 'deleteCollection').mockResolvedValue(ok(undefined));
    const page = await openList();
    await unfold(page);
    expect(page.get('.deleted-collections').text()).toContain('No deletion is recorded.');
    read.mockResolvedValue(ok([deletion({ collectionId: 'kuz', names: { uz: 'Kuz' } })]));
    await page.get('.catalogue-result-region li button').trigger('click');
    await button(page, 'Delete').trigger('click');
    resolveConfirmation(true);
    await flushPromises();
    expect(rows(page)).toEqual([expect.stringContaining('Kuz (kuz)')]);
  });

  it('report a failed read, and do not claim that nothing was deleted', async () => {
    vi.spyOn(catalogueApi, 'deletedCollections').mockResolvedValue(refusal(500));
    const page = await openList();
    await unfold(page);
    expect(useCatalogueStore().error.value).toBe('The catalogue service returned error 500.');
    expect(page.get('.deleted-collections').text()).not.toContain('No deletion is recorded.');
  });

  it('are read from the wire, where nobody is left out', async () => {
    const unnamed = { ...deletion({ id: 'deletion-2' }), deletedBy: undefined };
    const http = httpOver((async () => Response.json({ data: [deletion(), unnamed] })) as typeof globalThis.fetch);
    const read = await createCatalogueApi(http).deletedCollections();
    expect(read.ok && read.value.map((row) => row.deletedBy)).toEqual([Aziza, null]);
  });
});
