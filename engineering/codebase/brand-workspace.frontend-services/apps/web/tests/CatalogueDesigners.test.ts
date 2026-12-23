import { computed, ref } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { feedbackBus, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import type { DesignSnapshot } from '@/domain/common/models/EditorModels';
import { createCatalogue } from '@/domain/design/catalogue/CatalogueDocuments';
import CatalogueSettingsPanel from '@/presentation/design/catalogue/CatalogueSettingsPanel.vue';
import CatalogueWebDesigner from '@/presentation/design/catalogue/CatalogueWebDesigner.vue';

import { createCatalogueTemplate, readTemplates } from './helpers/CatalogueTemplates';
import { productNamed, savedDraft } from './helpers/Commerce';
import { deskCache } from './helpers/DeskPlugins';
import { chooseDeskValue, deskSelect } from './helpers/DeskSelect';

const commerce = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/integration/common/CommerceApi', () => ({ createCommerceApi: () => commerce }));

const org = '11111111-1111-4111-8111-111111111111',
  first = 'aaaaaaaa-1111-4111-8111-111111111111',
  second = 'bbbbbbbb-2222-4222-8222-222222222222',
  documentId = '22222222-2222-4222-8222-222222222222';
let wrapper: VueWrapper;
beforeEach(() => {
  commerce.get.mockImplementation((_org: string, brandId: string) =>
    Promise.resolve(
      ResultExtensions.ok({
        ...savedDraft(3, (snapshot) => (snapshot.products = [productNamed(`${brandId.slice(0, 1)}-vest`, 'Vest')])),
        brandId,
      }),
    ),
  );
});
afterEach(() => {
  resolveConfirmation(false);
  wrapper?.unmount();
  vi.restoreAllMocks();
  sessionStorage.clear();
});
const workspace = (brands: string[]) =>
  ({
    organization: ref({ id: org }),
    brands: ref(brands.map((id) => ({ id, name: `Brand ${id.slice(0, 1)}` }))),
    canEdit: computed(() => true),
    canApprove: computed(() => true),
  }) as unknown as WorkspaceControls;
const button = (label: string) => wrapper.findAll('button').find((item) => item.text() === label)!;
async function press(label: string): Promise<void> {
  await button(label).trigger('click');
  await flushPromises();
}

describe('the settings of a printed catalogue', () => {
  async function open(snapshot: DesignSnapshot, brands = [first, second]): Promise<void> {
    wrapper = mount(CatalogueSettingsPanel, {
      props: {
        access: { session: ref({ sessionId: 'session' }) } as unknown as AccessControls,
        workspace: workspace(brands),
        snapshot,
        pageId: snapshot.pages[1]!.id,
        selectedId: null,
        disabled: false,
        loadTemplates: readTemplates,
      },
      global: { plugins: [deskCache()] },
    });
    await flushPromises();
  }
  const alerts = () => wrapper.findAll('[role=alert]').map((item) => item.text());
  const changed = () => wrapper.emitted('change')!.at(-1)![0] as DesignSnapshot;
  const connected = (brandId: string) => {
    const snapshot = createCatalogueTemplate('en');
    snapshot.catalogueSettings = {
      brandId,
      copyByLocale: {},
      mediaGroup: 'all',
      priceDisplay: { show: true, showCurrency: true, showQuantity: true, showRetail: true, showWholesale: true },
    };
    return snapshot;
  };

  it('forget a refresh that came too late once the next one is good', async () => {
    await open(connected(first));
    let answer!: (value: unknown) => void;
    const draft = await commerce.get(org, first);
    commerce.get.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await press('Refresh saved product values');
    await wrapper.setProps({ snapshot: connected(first) });
    answer(draft);
    await flushPromises();
    expect(alerts()).toEqual(['The design changed while products loaded. Refresh again.']);

    await press('Refresh saved product values');
    expect(alerts()).toEqual([]);
    expect(changed().catalogueSettings?.sourceRevision).toBe(3);
  });

  it('translate the shipped texts and keep the ones written by hand', async () => {
    const snapshot = createCatalogueTemplate('en'),
      russian = createCatalogueTemplate('ru');
    const title = snapshot.pages[1]!.elements.find((item) => item.id === 'p02-e004')!;
    title.text = 'Written by hand';
    await open(snapshot);
    await chooseDeskValue(wrapper, 'Catalogue language', 'ru');
    await vi.waitFor(() => expect(wrapper.emitted('change')).toBeTruthy());
    const page = changed().pages[1]!;
    expect(page.elements.find((item) => item.id === title.id)?.text).toBe('Written by hand');
    const others = (source: DesignSnapshot) =>
      source.pages[1]!.elements.filter((item) => item.type === 'text' && item.id !== title.id).map((item) => item.text);
    expect(others(changed())).toEqual(others(russian));
    expect(wrapper.get('.catalogue-warnings').text()).toContain('Review unlinked ru text');
  });

  it('link products from the brand of the open design, or ask for one', async () => {
    await open(connected(second));
    expect(deskSelect(wrapper, 'Product brand').props('modelValue')).toBe(second);
    await wrapper.setProps({ snapshot: connected(first) });
    expect(deskSelect(wrapper, 'Product brand').props('modelValue')).toBe(first);
    await wrapper.setProps({ snapshot: createCatalogueTemplate('en') });
    expect(deskSelect(wrapper, 'Product brand').props('modelValue')).toBe('');
    expect(button('Connect products in a new copy').attributes('disabled')).toBeDefined();
  });

  it('never tie a design to a brand by linking a shared text', async () => {
    const snapshot = createCatalogueTemplate('en');
    await open(snapshot, [first]);
    await wrapper.setProps({ selectedId: 'p02-e004' });
    await chooseDeskValue(wrapper, 'Text source', 'shared');
    await press('Connect selected text');
    expect(changed().pages[1]!.elements.find((item) => item.id === 'p02-e004')?.binding).toEqual({
      kind: 'shared',
      field: 'header',
    });
    expect(changed().catalogueSettings?.brandId).toBeUndefined();
  });
});

describe('the web designer', () => {
  const navigate = vi.fn();
  async function open(): Promise<void> {
    const pages = [{ id: 'first', title: 'First section', layout: 'grid' as const, isActive: true, productIds: [] }];
    const outputs = { web: true, pdf: true };
    const snapshot = createCatalogue(
      'Spring',
      'en',
      { slug: 'spring', description: '', isActive: true, outputs, web: { theme: 'editorial', pages } },
      first,
    );
    const document = { id: documentId, organizationId: org, kind: 'catalogue', title: 'Spring', revision: 4, snapshot };
    const access = {
      api: {
        getDesign: vi.fn().mockResolvedValue(ResultExtensions.ok({ ...document, archived: false })),
      },
      busy: ref(false),
      session: ref({ sessionId: 'session' }),
      invalidated: ref(false),
      setDirty: vi.fn(),
      navigate,
    };
    wrapper = mount(CatalogueWebDesigner, {
      props: { access: access as unknown as AccessControls, workspace: workspace([first]), documentId },
      global: { stubs: { CataloguePublication: true, DesignRecovery: true }, plugins: [deskCache()] },
    });
    await flushPromises();
    await flushPromises();
  }
  const pageName = () => wrapper.get<HTMLInputElement>('aside input[maxlength="160"]');

  it('opens the page and the element an export check names where they are edited', async () => {
    await open();
    wrapper.getComponent({ name: 'CataloguePublication' }).vm.$emit('inspect', { pageId: 'cover', elementId: 'title' });
    expect(navigate).toHaveBeenCalledWith(`/organizations/${org}/catalogue?design=${documentId}&page=cover&mode=pdf`);
  });

  it('keeps a page’s name when its field is emptied', async () => {
    const notify = vi.spyOn(feedbackBus, 'notify');
    await open();
    await pageName().setValue(' ');
    await pageName().trigger('change');
    expect(pageName().element.value).toBe('First section');
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ description: 'Give this page a name.' }));
    expect(button('Undo').attributes('disabled')).toBeDefined();
  });

  it('opens a page that exists after an undo takes the open one away', async () => {
    await open();
    await press('Add page');
    expect(pageName().element.value).toBe('New page');
    await press('Undo');
    expect(pageName().element.value).toBe('First section');
  });
});
