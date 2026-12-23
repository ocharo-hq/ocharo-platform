import { computed, ref } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { confirmation, feedbackBus, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import { initialCommerce, type CommerceDraft, type PublishInput } from '@/domain/common/models/Commerce';
import type { DesignDocument, DesignPage, DesignSnapshot } from '@/domain/common/models/EditorModels';
import CataloguePublication from '@/presentation/design/catalogue/CataloguePublication.vue';

import { createCatalogueTemplate } from './helpers/CatalogueTemplates';
import { editionOf, productNamed, wouldRemove } from './helpers/Commerce';
import { deskCache } from './helpers/DeskPlugins';
import { chooseDeskValue, deskSelect } from './helpers/DeskSelect';

const api = vi.hoisted(() => ({ get: vi.fn(), uploadEdition: vi.fn(), publishEdition: vi.fn() }));
const render = vi.hoisted(() => vi.fn());
const check = vi.hoisted(() => vi.fn());
vi.mock('@/integration/common/CommerceApi', () => ({ createCommerceApi: () => api }));
vi.mock('@/application/design/ExportDocument', () => ({ renderCatalogueBundle: render }));
vi.mock('@/application/design/hooks/UseDesignPreflight', async () => {
  const vue = await import('vue');
  return { useDesignPreflight: () => ({ review: vue.ref(null), busy: vue.ref(false), check, resolve: vi.fn() }) };
});

const First = 'aaaaaaaa-1111-4111-8111-111111111111';
const Second = 'bbbbbbbb-2222-4222-8222-222222222222';

/** Every product a page names, by the server's rule: its list, its source, each element and its binding. */
function serverProducts(page: DesignPage): string[] {
  const named = [...(page.productIds ?? []), page.catalogueSource?.productId ?? ''];
  for (const element of page.elements) {
    named.push(element.productId ?? '');
    if (element.binding?.kind === 'product') named.push(element.binding.productId ?? '');
  }
  return [...new Set(named.filter(Boolean))];
}
/** A brand that sells `products`; the `held` ones are still in review. */
function brandDraft(brandId: string, products: string[], held: string[] = []): CommerceDraft {
  const snapshot = initialCommerce('Ocharo', 'ocharo');
  snapshot.products = products.map((id) => {
    const product = productNamed(id, id);
    product.document.status = held.includes(id) ? 'draft' : 'active';
    for (const copy of Object.values(product.document.locales)) copy.status = 'approved';
    return product;
  });
  return { brandId, revision: 8, snapshot, updatedAt: '2026-09-29' };
}
const design = (id: string, snapshot: DesignSnapshot): DesignDocument => ({
  id,
  organizationId: 'org',
  kind: 'catalogue',
  title: `Design ${id}`,
  revision: 4,
  archived: false,
  createdAtUtc: '2026-09-29',
  updatedAtUtc: '2026-09-29',
  snapshot,
});
function connected(brandId: string): DesignSnapshot {
  const snapshot = createCatalogueTemplate('uz');
  snapshot.catalogueSettings = {
    brandId,
    copyByLocale: {},
    mediaGroup: 'all',
    priceDisplay: { show: true, showCurrency: true, showQuantity: true, showRetail: true, showWholesale: true },
  };
  return snapshot;
}
const templateProducts = [...new Set(createCatalogueTemplate('uz').pages.flatMap(serverProducts))];

let drafts: Record<string, CommerceDraft>;
let wrapper: VueWrapper;
beforeEach(() => {
  drafts = { [First]: brandDraft(First, templateProducts), [Second]: brandDraft(Second, templateProducts) };
  api.get.mockImplementation((_org: string, brandId: string) => Promise.resolve(ResultExtensions.ok(drafts[brandId]!)));
  api.uploadEdition.mockImplementation((_org: string, brandId: string) =>
    Promise.resolve(ResultExtensions.ok(drafts[brandId]!)),
  );
  check.mockResolvedValue(true);
  render.mockImplementation((snapshot: DesignSnapshot) =>
    Promise.resolve(
      ResultExtensions.ok({
        pdf: new Blob(['pdf']),
        pages: snapshot.pages.map(({ id }) => ({ id, png: new Blob(['png']), pdf: new Blob(['pdf']) })),
      }),
    ),
  );
});
afterEach(() => {
  resolveConfirmation(false);
  wrapper?.unmount();
  vi.restoreAllMocks();
});

async function open(document: DesignDocument, brands = [First, Second]): Promise<void> {
  const access = {
    busy: ref(false),
    session: ref({ sessionId: 'session', csrfToken: 'token' }),
    write: (operation: (signal: AbortSignal) => unknown) => operation(new AbortController().signal),
  };
  const workspace = {
    organization: ref({ id: 'org' }),
    brands: ref(brands.map((id) => ({ id, name: `Brand ${id.slice(0, 1)}` }))),
    canEdit: computed(() => true),
    canApprove: computed(() => true),
  };
  wrapper = mount(CataloguePublication, {
    props: {
      access: access as unknown as AccessControls,
      workspace: workspace as unknown as WorkspaceControls,
      document,
      dirty: false,
      disabled: false,
    },
    global: { plugins: [deskCache()] },
  });
  await flushPromises();
}
const button = (label: string) => wrapper.findAll('button').find((item) => item.text() === label)!;
async function press(label: string): Promise<void> {
  await button(label).trigger('click');
  await flushPromises();
}
async function answer(accepted: boolean): Promise<void> {
  resolveConfirmation(accepted);
  await flushPromises();
}
/** The brands editions were sent to, in order. */
const sentTo = () => api.uploadEdition.mock.calls.map((call) => call[1] as string);
const sentPages = () =>
  [...(api.uploadEdition.mock.calls.at(-1)![2] as FormData).keys()]
    .filter((name) => name.endsWith('.png'))
    .map((name) => name.slice('page-'.length, -'.png'.length));

describe('the brand an edition goes to', () => {
  it('follows the open design, not the one before it', async () => {
    await open(design('one', connected(First)));
    await wrapper.setProps({ document: design('two', connected(Second)) });
    await flushPromises();
    expect(deskSelect(wrapper, 'Publication brand').props('modelValue')).toBe(Second);
    await press('Prepare buyer edition');
    expect(sentTo()).toEqual([Second]);
  });

  it('is never carried over to a design that names no brand', async () => {
    await open(design('one', connected(First)));
    await wrapper.setProps({ document: design('two', createCatalogueTemplate('uz')) });
    await flushPromises();
    await press('Prepare buyer edition');
    expect(api.uploadEdition).not.toHaveBeenCalled();
    expect(deskSelect(wrapper, 'Publication brand').props('modelValue')).toBe('');
    expect(wrapper.text()).toContain('Choose the brand this edition is for.');
  });

  it('is fixed while the design is connected to one', async () => {
    await open(design('one', connected(First)));
    expect(deskSelect(wrapper, 'Publication brand').props('disabled')).toBe(true);
  });

  it('is refused before a page is drawn when it does not sell what the design names', async () => {
    drafts[Second] = brandDraft(Second, templateProducts.slice(1));
    const notify = vi.spyOn(feedbackBus, 'notify');
    await open(design('one', createCatalogueTemplate('uz')));
    await chooseDeskValue(wrapper, 'Publication brand', Second);
    await flushPromises();
    await press('Prepare buyer edition');
    expect(render).not.toHaveBeenCalled();
    expect(api.uploadEdition).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ description: expect.stringContaining(templateProducts[0]!) }),
    );
  });
});

describe('the pages of a shipped template', () => {
  it.each(['uz', 'ru', 'en'] as const)('are the ones the server expects for the chosen brand (%s)', async (locale) => {
    const snapshot = createCatalogueTemplate(locale),
      held = templateProducts[0]!;
    snapshot.pages[2]!.isActive = false;
    drafts[Second] = brandDraft(Second, templateProducts, [held]);
    // CatalogueEditionBuilder keeps a page that is active and whose products are all eligible in the brand.
    const expected = snapshot.pages
      .filter((page) => page.isActive !== false && !serverProducts(page).includes(held))
      .map((page) => page.id);
    expect(expected.length).toBeGreaterThan(8);

    await open(design('one', snapshot));
    await chooseDeskValue(wrapper, 'Publication brand', Second);
    await flushPromises();
    await press('Prepare buyer edition');
    await answer(true);
    expect(sentTo()).toEqual([Second]);
    expect(sentPages()).toEqual(expected);
  });

  it('are all sent when the only brand sells everything they name', async () => {
    await open(design('one', createCatalogueTemplate('en')), [First]);
    await press('Prepare buyer edition');
    expect(confirmation.value).toBeNull();
    expect(sentPages()).toHaveLength(16);
  });
});

describe('a question answered with no', () => {
  it('ends the preparation in words, not in “Checking…”', async () => {
    const snapshot = connected(First);
    snapshot.pages[1]!.isActive = false;
    await open(design('one', snapshot));
    await press('Prepare buyer edition');
    expect(confirmation.value?.message).toContain(snapshot.pages[1]!.title);
    await answer(false);
    expect(wrapper.text()).toContain('Edition preparation cancelled. Your saved design is unchanged.');
    expect(wrapper.text()).not.toContain('Checking');
    expect(render).not.toHaveBeenCalled();
  });
});

describe('publishing an edition that takes catalogues off the public site', () => {
  const refused = (detail: string) =>
    ResultExtensions.fail(ApiFailureFactory.create('http', { status: 409, headers: new Headers() }, { detail }));
  const removal = wouldRemove(["catalogue 'season' (ru)", 'the en catalogue']);
  const sent = () => api.publishEdition.mock.calls.map((call) => call[3] as PublishInput);
  const removalsAllowed = () => sent().map((input) => input.allowRemovals);
  beforeEach(async () => {
    drafts[First]!.snapshot.catalogueEditions = [
      {
        id: 'edition',
        sourceDesignId: 'one',
        sourceRevision: 4,
        title: 'Design one',
        locale: 'uz',
        templateId: 'fixture',
        pages: [],
        pdfSha256: 'a'.repeat(64),
        approvedForPublication: false,
        createdAt: '2026-09-29',
      },
    ];
    api.publishEdition.mockReset();
    await open(design('one', connected(First)));
    await wrapper.get('input[type=checkbox]').setValue(true);
    await wrapper.get('textarea').setValue('Renamed the season');
  });

  it('names what the site would lose, and publishes only after a yes', async () => {
    api.publishEdition.mockResolvedValueOnce(removal).mockResolvedValueOnce(ResultExtensions.ok({ revision: 7 }));
    await press('Publish buyer edition');
    expect(confirmation.value?.lists.flatMap((list) => list.items)).toEqual([
      "catalogue 'season' (ru)",
      'the en catalogue',
    ]);
    expect(removalsAllowed()).toEqual([false]);
    await answer(true);
    expect(removalsAllowed()).toEqual([false, true]);
    expect(wrapper.text()).toContain('published in release 7');
  });

  it('approves another catalogue that was prepared again in the same publish', async () => {
    drafts[First]!.snapshot.catalogueEditions!.push(editionOf('winter', { title: 'Winter 2026', locale: 'uz' }));
    api.publishEdition
      .mockResolvedValueOnce(wouldRemove(["catalogue 'winter' (uz)"], ['winter']))
      .mockResolvedValueOnce(ResultExtensions.ok({ revision: 7 }));
    await press('Reload edition status');
    await wrapper.get('input[type=checkbox]').setValue(true);
    await press('Publish buyer edition');
    expect(confirmation.value?.lists).toHaveLength(1);
    expect(confirmation.value?.lists[0]!.items).toEqual(['Winter 2026 · O‘zbekcha']);
    await answer(true);
    expect(sent().map((input) => [input.editionIds, input.allowRemovals])).toEqual([
      [[], false],
      [['winter'], false],
    ]);
    expect(wrapper.text()).toContain('published in release 7');
  });

  it('publishes nothing after a no, says so and keeps the note', async () => {
    const notify = vi.spyOn(feedbackBus, 'notify');
    api.publishEdition.mockResolvedValueOnce(removal);
    await press('Publish buyer edition');
    await answer(false);
    expect(removalsAllowed()).toEqual([false]);
    expect(wrapper.text()).toContain('Publication cancelled. The public site is unchanged.');
    expect(wrapper.get<HTMLTextAreaElement>('textarea').element.value).toBe('Renamed the season');
    expect(notify).not.toHaveBeenCalled();
  });

  it('asks nothing about another conflict, and shows its reason', async () => {
    const notify = vi.spyOn(feedbackBus, 'notify');
    api.publishEdition.mockResolvedValueOnce(refused('The draft changed. Review the latest revision.'));
    await press('Publish buyer edition');
    expect(confirmation.value).toBeNull();
    expect(removalsAllowed()).toHaveLength(1);
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ description: expect.stringContaining('The draft changed.') }),
    );
  });
});
