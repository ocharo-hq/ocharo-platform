import { flushPromises, type VueWrapper } from '@vue/test-utils';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { catalogueApi, createCatalogueApi } from '../src/integration/catalogue';
import { createDesignApi } from '../src/integration/design/DesignApi';
import CollectionsPage from '../src/presentation/catalogue/CollectionsPage.vue';
import SettingsPage from '../src/presentation/catalogue/SettingsPage.vue';
import CataloguePublicationCard from '../src/presentation/design/LanguageEditionsList.vue';
import { ReleaseSummaryExtensions } from '../src/application/design/ReleaseSummaryExtensions';
import { mount } from '@vue/test-utils';
import { sourceFixture } from './NativeDesignFixture';
import { storedCollection } from './helpers/Collections';
import { closeProducts, ok, openProducts, savedProduct, summary } from './helpers/ProductsHost';
import { Aziza, editionSummary } from './helpers/Releases';
import { openPage } from './helpers/SheetPages';
import { httpOver } from './helpers/TestHttp';

const At = '2026-12-20T09:00:00Z';
let page: VueWrapper | undefined;
afterEach(() => {
  closeProducts();
  page?.unmount();
  page = undefined;
});

describe('who saved', () => {
  it('stands on each entry of a product’s history', async () => {
    vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ok([summary('nimcha-v01')]));
    vi.spyOn(catalogueApi, 'getProduct').mockResolvedValue(ok(savedProduct(3)));
    vi.spyOn(catalogueApi, 'revisions').mockResolvedValue(
      ok([
        { revision: 3, savedAt: At, summary: 'Saved', savedBy: Aziza },
        { revision: 2, savedAt: At, summary: 'Saved', savedBy: { subject: 'person', name: null } },
        { revision: 1, savedAt: At, summary: 'Imported', savedBy: null },
      ]),
    );
    const { wrapper } = await openProducts('/products/nimcha-v01');
    const entries = wrapper.findAll('[aria-labelledby="history-heading"] li p:last-child').map((item) => item.text());
    expect(entries).toEqual([
      'Saved 20 Dec 2026, 14:00 by Aziza',
      'Saved 20 Dec 2026, 14:00 by a member without a name',
      'Saved 20 Dec 2026, 14:00 by unknown',
    ]);
  });

  it('stands on a collection’s card', async () => {
    vi.spyOn(catalogueApi, 'listProducts').mockResolvedValue(ok([]));
    vi.spyOn(catalogueApi, 'listCollections').mockResolvedValue(
      ok([{ ...storedCollection(2), updatedAt: At, savedBy: Aziza }]),
    );
    page = (await openPage(CollectionsPage)).wrapper;
    expect(page.get('li').text()).toContain('Saved 20 Dec 2026, 14:00 by Aziza');
  });

  it('stands over the settings, unknown for a save from before people were kept', async () => {
    const envelope = { settings: sourceFixture().settings, revision: 7, sourceRoot: null };
    vi.mocked(catalogueApi.getSettings).mockResolvedValue(ok({ ...envelope, savedBy: null }));
    page = (await openPage(SettingsPage)).wrapper;
    expect(page.text()).toContain('Revision 7, last saved by unknown');
  });

  it('is read from the wire, where nobody is left out', async () => {
    const rows = [
      { revision: 2, savedAt: At, summary: 'Saved', savedBy: Aziza },
      { revision: 1, savedAt: At, summary: 'Saved' },
    ];
    const http = httpOver((async () => Response.json({ data: rows })) as typeof globalThis.fetch);
    const products = await createCatalogueApi(http).revisions('nimcha-v01');
    expect(products.ok && products.value.map((row) => row.savedBy)).toEqual([Aziza, null]);
    const designs = await createDesignApi(http).revisions('design');
    expect(designs.ok && designs.value.map((row) => row.savedBy)).toEqual([Aziza, null]);
  });
});

describe('who published an edition', () => {
  it('stands beside it, with the first time when it was published again', async () => {
    const languages = ReleaseSummaryExtensions.byLanguage(
      [
        editionSummary({
          ...{ id: 'now', designRevision: 4, isCurrent: true, publishedAtUtc: At, publishedBy: Aziza },
          ...{ firstPublishedAtUtc: '2026-12-02T09:00:00Z', firstPublishedBy: null },
        }),
        editionSummary({ id: 'gone', designRevision: 3, publishedAtUtc: At, withdrawnAtUtc: At, withdrawnBy: Aziza }),
        editionSummary({ id: 'next', designRevision: 5, createdAtUtc: At }),
      ],
      'en',
    );
    page = mount(CataloguePublicationCard, {
      props: { languages },
      global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    });
    await flushPromises();
    expect(page.findAll('ul ul li, li ul li').map((item) => item.text().replace(/\s+/g, ' '))).toEqual([
      'Revision 4 · Published · 20 Dec 2026, 14:00 by Aziza · First published 2 Dec 2026, 14:00 by unknown',
      'Revision 3 · Withdrawn · 20 Dec 2026, 14:00 by Aziza',
      'Revision 5 · Prepared · 20 Dec 2026, 14:00 by unknown',
    ]);
  });

  it('is read from the wire with whether it is public and outdated', async () => {
    const raw = { id: 'a', designRevision: 1, slug: 's', locale: 'en', createdAtUtc: At };
    const rows = [
      { ...raw, preparedBy: Aziza, publishedAtUtc: At, publishedBy: Aziza, isCurrent: true, isOutdated: true },
      raw,
    ];
    const http = httpOver((async () => Response.json({ data: rows })) as typeof globalThis.fetch);
    const read = await createDesignApi(http).releases('design');
    expect(read).toEqual(
      ResultExtensions.ok([
        editionSummary({ ...rows[0], excludedProducts: null }),
        editionSummary({ ...raw, excludedProducts: null }),
      ]),
    );
  });
});
