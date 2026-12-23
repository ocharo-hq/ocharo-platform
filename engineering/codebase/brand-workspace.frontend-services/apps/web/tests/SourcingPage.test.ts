import { deskSelect, chooseDeskValue } from './helpers/DeskSelect';
import { deskRouter } from './helpers/DeskRouter';
import { pageOf } from './helpers/Sourcing';
import { computed, ref } from 'vue';
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { DefaultRetryPolicy } from '@wod-sdk-beta/fe/foundation/resilience';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { FileUploadPicker } from '@wod-sdk-beta/fe/presentation/forms';
import { createQueryClient, queryPlugin } from '@wod-sdk-beta/fe/query';

import { confirmation, feedbackBus, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import type { AccessControls } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import type {
  ContactRoute,
  SourcingLocation,
  SourcingMedia,
  Supplier,
  SupplierSummary,
} from '@/domain/sourcing/models/Sourcing';
import { createSourcingPreferencesStorage } from '@/integration/sourcing/SourcingPreferencesStorage';
import SourcingViewSettings from '@/presentation/sourcing/SourcingViewSettings.vue';
import SourcingPage from '@/presentation/sourcing/pages/SourcingPage.vue';

const api = vi.hoisted(() => ({
  listSuppliers: vi.fn(),
  createSupplier: vi.fn(),
  getSupplier: vi.fn(),
  updateSupplier: vi.fn(),
  createPerson: vi.fn(),
  updatePerson: vi.fn(),
  deletePerson: vi.fn(),
  createRoute: vi.fn(),
  updateRoute: vi.fn(),
  deleteRoute: vi.fn(),
  listMedia: vi.fn(),
  mediaSummary: vi.fn(),
  uploadMedia: vi.fn(),
  updateMedia: vi.fn(),
  assignMedia: vi.fn(),
  deleteMedia: vi.fn(),
  checkMedia: vi.fn(),
  contentUrl: vi.fn((_o: string, id: string) => `/content/${id}`),
  thumbnailUrl: vi.fn((_o: string, id: string) => `/thumbnail/${id}`),
}));
vi.mock('@/integration/sourcing/SourcingApi', () => ({ createSourcingApi: () => api }));

const ORG = '11111111-1111-4111-8111-111111111111';
const SUPPLIER = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const PERSON = '44444444-4444-4444-8444-444444444444';
const at = '2026-10-01T00:00:00Z';
const summary = (over: Partial<SupplierSummary>): SupplierSummary => ({
  id: SUPPLIER,
  key: null,
  name: 'Sethi Weaves',
  stage: 'quoted',
  country: 'IN',
  city: 'Varanasi',
  primaryRoute: { channel: 'whatsapp', destination: '+91 98765 43210' },
  routeCount: 2,
  personCount: 1,
  mediaCount: 3,
  coverMediaId: null,
  revision: 1,
  updatedAt: at,
  ...over,
});
const route = (over: Partial<ContactRoute>): ContactRoute => ({
  id: 'route-1',
  supplierId: SUPPLIER,
  personId: null,
  channel: 'whatsapp',
  destination: '+91 98765 43210',
  label: null,
  sourceUrl: null,
  verified: false,
  isPrimary: false,
  notes: '',
  revision: 1,
  createdAt: at,
  updatedAt: at,
  ...over,
});
const supplier = (): Supplier => ({
  id: SUPPLIER,
  key: 'swi',
  name: 'Sethi Weaves',
  stage: 'quoted',
  country: 'IN',
  city: 'Varanasi',
  website: 'https://sethi.example.test',
  notes: 'Silk brocade',
  people: [
    {
      id: PERSON,
      supplierId: SUPPLIER,
      name: 'Navit Sethi',
      role: 'Owner',
      notes: '',
      revision: 1,
      createdAt: at,
      updatedAt: at,
    },
  ],
  routes: [
    route({
      id: 'route-1',
      personId: PERSON,
      verified: true,
      isPrimary: true,
      sourceUrl: 'https://source.example.test/listing',
    }),
    route({ id: 'route-2', channel: 'website', destination: 'javascript:alert(1)' }),
    route({ id: 'route-3', channel: 'email', destination: 'sales@sethi.example.test' }),
  ],
  revision: 4,
  createdAt: at,
  updatedAt: at,
});
const media = (index: number, over: Partial<SourcingMedia> = {}): SourcingMedia => ({
  id: `media-${index}`,
  supplierId: null,
  sha256: String(index).repeat(64).slice(0, 64),
  contentType: 'image/jpeg',
  byteSize: 2048,
  width: 800,
  height: 600,
  hasThumbnail: true,
  capture: 'original',
  originalName: `photo-${index}.jpg`,
  caption: '',
  sourceLabel: 'WhatsApp 2026-09-29',
  sourceMessageId: null,
  receivedAt: '2026-09-29T11:54:00Z',
  takenAt: null,
  hasLocation: false,
  revision: 1,
  createdAt: at,
  updatedAt: at,
  ...over,
});

let wrapper: VueWrapper | undefined;
let client: ReturnType<typeof createQueryClient> | undefined;
beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  api.listSuppliers.mockResolvedValue(
    pageOf([
      summary({}),
      summary({
        id: OTHER,
        name: 'Bukhara Silk',
        stage: 'lead',
        country: 'UZ',
        city: 'Bukhara',
        primaryRoute: null,
        mediaCount: 0,
      }),
    ]),
  );
  api.mediaSummary.mockResolvedValue(ResultExtensions.ok({ total: 7, unassigned: 4 }));
  api.checkMedia.mockResolvedValue(ResultExtensions.ok(undefined));
  api.getSupplier.mockResolvedValue(ResultExtensions.ok(supplier()));
  api.listMedia.mockResolvedValue(
    pageOf([
      media(1),
      media(2, { hasLocation: true }),
      media(3, { contentType: 'application/pdf', hasThumbnail: false, originalName: 'price-list.pdf' }),
    ]),
  );
});
afterEach(() => {
  resolveConfirmation(false);
  wrapper?.unmount();
  wrapper = undefined;
  client?.clear();
});

async function render(role: 'owner' | 'editor' | 'viewer', initialLocation: SourcingLocation) {
  client = createQueryClient({ retry: { ...DefaultRetryPolicy, maxRetries: 0 } });
  const access = {
    busy: ref(false),
    pendingWrites: ref(0),
    dirty: ref(false),
    invalidated: ref(false),
    checking: ref(false),
    session: ref({ csrfToken: 'token', sessionId: 'session', authenticated: true, user: { id: PERSON } }),
    setDirty: vi.fn((value: boolean) => {
      access.dirty.value = value;
    }),
    recheck: vi.fn(),
    write: vi.fn((operation: (signal: AbortSignal) => unknown) => operation(new AbortController().signal)),
  };
  const workspace = {
    organization: ref({ id: ORG, name: 'Ocharo', slug: 'ocharo', role }),
    canEdit: computed(() => role !== 'viewer'),
  };
  wrapper = mount(SourcingPage, {
    props: {
      access: access as unknown as AccessControls,
      workspace: workspace as unknown as WorkspaceControls,
      initialLocation,
    },
    global: { plugins: [queryPlugin(client), await deskRouter()] },
    attachTo: document.body,
  });
  return { access };
}
const button = (label: string) => wrapper!.findAll('button').find((item) => item.text() === label);
/** The viewer is a modal, so it renders under the body rather than inside the page. */
const page = () => new DOMWrapper(document.body);

describe('sourcing supplier list', () => {
  it('renders suppliers with stage, place, primary channel, media count and the inbox count', async () => {
    await render('editor', { view: 'suppliers', supplierId: null });
    await flushPromises();
    const list = wrapper!.get('nav[aria-label="Suppliers"]');
    expect(list.text()).toContain('Sethi Weaves');
    expect(list.text()).toContain('Quoted');
    expect(list.text()).toContain('Varanasi, IN · WhatsApp · 3 media');
    expect(list.text()).toContain('Bukhara Silk');
    expect(list.text()).toContain('4 unsorted files');
    expect(api.listSuppliers).toHaveBeenCalledWith(
      ORG,
      { query: '', stage: '', limit: 200, offset: 0 },
      expect.any(AbortSignal),
    );
  });

  it('passes the search text and stage filter to the server and opens a supplier', async () => {
    await render('editor', { view: 'suppliers', supplierId: null });
    await flushPromises();
    api.listSuppliers.mockResolvedValue(pageOf([summary({ id: OTHER, name: 'Bukhara Silk', stage: 'lead' })]));
    // The search waits 250 ms after the last keystroke; only the timers that wait is made of are faked.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await wrapper!.get('input[type="search"]').setValue('silk');
    await vi.advanceTimersByTimeAsync(249);
    expect(api.listSuppliers).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    vi.useRealTimers();
    await flushPromises();
    expect(api.listSuppliers).toHaveBeenLastCalledWith(
      ORG,
      { query: 'silk', stage: '', limit: 200, offset: 0 },
      expect.any(AbortSignal),
    );
    await chooseDeskValue(wrapper!, 'Stage', 'lead');
    await flushPromises();
    expect(api.listSuppliers).toHaveBeenLastCalledWith(
      ORG,
      { query: 'silk', stage: 'lead', limit: 200, offset: 0 },
      expect.any(AbortSignal),
    );
    expect(wrapper!.get('nav[aria-label="Suppliers"]').text()).not.toContain('Sethi Weaves');

    await wrapper!
      .findAll('nav[aria-label="Suppliers"] button')
      .find((item) => item.text().includes('Bukhara Silk'))!
      .trigger('click');
    await flushPromises();
    expect(window.location.pathname).toBe(`/organizations/${ORG}/sourcing/${OTHER}`);
    expect(api.getSupplier).toHaveBeenCalledWith(ORG, OTHER, expect.any(AbortSignal));
  });
});

describe('sourcing supplier detail', () => {
  it('renders safe route links only and never a script URL', async () => {
    await render('editor', { view: 'supplier', supplierId: SUPPLIER });
    await flushPromises();
    const routes = wrapper!.get('[aria-labelledby="sourcing-routes-title"]');
    const hrefs = routes.findAll('a').map((link) => link.attributes('href'));
    expect(hrefs).toContain('https://wa.me/919876543210');
    expect(hrefs).toContain('mailto:sales@sethi.example.test');
    expect(hrefs).toContain('https://source.example.test/listing');
    expect(hrefs.some((href) => href?.toLowerCase().startsWith('javascript'))).toBe(false);
    expect(routes.text()).toContain('javascript:alert(1)');
    expect(routes.text()).toContain('Navit Sethi');
    expect(routes.findAll('a[target="_blank"]').every((link) => link.attributes('rel') === 'noopener noreferrer')).toBe(
      true,
    );
    expect(routes.text().indexOf('+91 98765 43210')).toBeLessThan(routes.text().indexOf('sales@sethi.example.test'));
  });

  it('hides every edit control from viewers', async () => {
    await render('viewer', { view: 'supplier', supplierId: SUPPLIER });
    await flushPromises();
    expect(wrapper!.text()).toContain('Sethi Weaves');
    expect(wrapper!.text()).toContain('photo-1.jpg');
    for (const label of ['Add supplier', 'Edit details', 'Add route', 'Add person', 'Edit', 'Delete', 'Select files'])
      expect(button(label)).toBeUndefined();
    expect(wrapper!.findComponent(FileUploadPicker).exists()).toBe(false);
    expect(
      wrapper!
        .findComponent({ name: 'SourcingSupplierDetail' })
        .findAllComponents({ name: 'DeskSelect' })
        .some((select) => select.props('label') === 'Stage'),
    ).toBe(false);
  });

  it('retains the committed stage throughout a pending and rejected update', async () => {
    await render('editor', { view: 'supplier', supplierId: SUPPLIER });
    await flushPromises();
    const detail = wrapper!.findComponent({ name: 'SourcingSupplierDetail' });
    const picker = deskSelect(detail, 'Stage');
    const committed = picker.props('modelValue');
    let finish!: (value: unknown) => void;
    api.updateSupplier.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await chooseDeskValue(detail, 'Stage', 'qualified');
    expect(api.updateSupplier).toHaveBeenCalledTimes(1);
    expect(picker.props('modelValue')).toBe(committed);
    expect(picker.props('disabled')).toBe(true);
    finish(ResultExtensions.fail(ApiFailureFactory.create('http', { status: 409, headers: new Headers() })));
    await flushPromises();
    expect(picker.props('modelValue')).toBe(committed);
    expect(picker.props('disabled')).toBe(false);
    expect(detail.text()).toContain('This record changed. Reload the latest version before trying again.');
  });

  it('shows the edit controls to editors', async () => {
    await render('editor', { view: 'supplier', supplierId: SUPPLIER });
    await flushPromises();
    for (const label of ['Add supplier', 'Edit details', 'Add route', 'Add person', 'Select files'])
      expect(button(label)).toBeDefined();
    expect(wrapper!.findComponent(FileUploadPicker).exists()).toBe(true);
  });

  it('keeps the edited values and explains a revision conflict', async () => {
    const { access } = await render('editor', { view: 'supplier', supplierId: SUPPLIER });
    await flushPromises();
    await button('Edit details')!.trigger('click');
    const name = wrapper!.get('form input');
    await name.setValue('Sethi Weaves Pvt');
    expect(access.setDirty).toHaveBeenLastCalledWith(true);
    api.updateSupplier.mockResolvedValue(
      ResultExtensions.fail(ApiFailureFactory.create('http', { status: 409, headers: new Headers() })),
    );
    await wrapper!.get('form').trigger('submit');
    await flushPromises();
    expect(api.updateSupplier).toHaveBeenCalledWith(
      ORG,
      SUPPLIER,
      4,
      expect.objectContaining({ name: 'Sethi Weaves Pvt', stage: 'quoted', country: 'IN' }),
      expect.any(AbortSignal),
    );
    expect(wrapper!.text()).toContain('This record changed. Your edits are still here.');
    expect((wrapper!.get('form input').element as HTMLInputElement).value).toBe('Sethi Weaves Pvt');
    expect(access.dirty.value).toBe(true);
  });
});

describe('sourcing inbox', () => {
  it('uploads dropped files to the inbox and shows duplicates', async () => {
    await render('editor', { view: 'inbox', supplierId: null });
    await flushPromises();
    expect(api.listMedia).toHaveBeenCalledWith(
      ORG,
      { kind: 'inbox' },
      { limit: 100, offset: 0 },
      expect.any(AbortSignal),
    );
    api.uploadMedia
      .mockResolvedValueOnce(ResultExtensions.ok({ media: media(9), duplicate: false, nearDuplicateIds: [] }))
      .mockResolvedValueOnce(
        ResultExtensions.ok({ media: media(1, { supplierId: SUPPLIER }), duplicate: true, nearDuplicateIds: [] }),
      );
    const files = [
      new File(['a'], 'new.jpg', { type: 'image/jpeg' }),
      new File(['b'], 'again.jpg', { type: 'image/jpeg' }),
    ];
    wrapper!.findComponent(FileUploadPicker).vm.$emit('files-change', files, []);
    await flushPromises();
    expect(api.uploadMedia).toHaveBeenCalledWith(
      ORG,
      files[0],
      { supplierId: null, capture: 'original', caption: '' },
      expect.any(AbortSignal),
      expect.any(Function),
    );
    const uploads = wrapper!.get('ul[aria-label="Uploads"]');
    expect(uploads.get('[data-status="added"]').text()).toContain('new.jpg');
    expect(uploads.get('[data-status="duplicate"]').text()).toContain('Already in Desk');
    expect(api.listMedia.mock.calls.length).toBeGreaterThan(1);
  });

  it('assigns selected files to a supplier in one request', async () => {
    await render('editor', { view: 'inbox', supplierId: null });
    await flushPromises();
    api.assignMedia.mockResolvedValue(ResultExtensions.ok({ updated: 2 }));
    await button('Select files')!.trigger('click');
    const tiles = wrapper!.findAll('.sourcing-tile-button');
    await tiles[0]!.trigger('click');
    await tiles[2]!.trigger('click');
    expect(wrapper!.text()).toContain('2 selected');
    await chooseDeskValue(wrapper!, 'Destination supplier', OTHER);
    await button('Assign')!.trigger('click');
    await flushPromises();
    expect(api.assignMedia).toHaveBeenCalledWith(ORG, ['media-1', 'media-3'], OTHER, expect.any(AbortSignal));
    expect(wrapper!.text()).toContain('2 files moved to Bukhara Silk.');
  });

  it('opens a lightbox in grid order with keyboard navigation and returns focus', async () => {
    await render('editor', { view: 'inbox', supplierId: null });
    await flushPromises();
    expect(wrapper!.findAll('.sourcing-tile-badge')).toHaveLength(1);
    const tile = wrapper!.findAll('.sourcing-tile-button')[1]!;
    (tile.element as HTMLElement).focus();
    await tile.trigger('click');
    await flushPromises();
    const dialog = () => page().find('[role="dialog"]');
    expect(dialog().exists()).toBe(true);
    expect(document.activeElement).toBe(dialog().element);
    expect(dialog().text()).toContain('photo-2.jpg');
    expect(dialog().text()).toContain('2 of 3');
    expect(dialog().text()).toContain('location (GPS)');
    expect(dialog().get('img').attributes('src')).toBe('/content/media-2');

    await dialog().trigger('keydown', { key: 'ArrowRight' });
    expect(dialog().text()).toContain('3 of 3');
    expect(dialog().find('a[href="/content/media-3"]').text()).toBe('Open PDF');
    await dialog().trigger('keydown', { key: 'ArrowRight' });
    expect(dialog().text()).toContain('3 of 3');
    await dialog().trigger('keydown', { key: 'ArrowLeft' });
    await dialog().trigger('keydown', { key: 'ArrowLeft' });
    expect(dialog().text()).toContain('1 of 3');

    await dialog().trigger('keydown', { key: 'Escape' });
    expect(dialog().exists()).toBe(false);
    expect(document.activeElement).toBe(tile.element);
  });
});

describe('sourcing collection outcomes', () => {
  it('loads supplier rows and media tiles without replacing their toolbars', async () => {
    let finishSuppliers!: (value: ReturnType<typeof pageOf<SupplierSummary>>) => void;
    let finishMedia!: (value: ReturnType<typeof pageOf<SourcingMedia>>) => void;
    api.listSuppliers.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishSuppliers = resolve;
        }),
    );
    api.listMedia.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishMedia = resolve;
        }),
    );
    await render('viewer', { view: 'inbox', supplierId: null });
    await flushPromises();
    expect(wrapper!.findAll('nav[aria-label="Suppliers"] div.sourcing-row')).toHaveLength(4);
    expect(wrapper!.get('.sourcing-gallery').findAll(':scope > div')).toHaveLength(6);
    expect(
      wrapper!.findAll('[aria-busy="true"] [role="status"]').every((item) => item.classes().includes('sr-only')),
    ).toBe(true);
    expect(button('Refresh suppliers')).toBeDefined();
    expect(button('Refresh media')).toBeDefined();
    expect(wrapper!.text()).not.toContain('0 files shown');
    expect(wrapper!.text()).not.toContain('The inbox is empty.');
    finishSuppliers(pageOf([]));
    finishMedia(pageOf([]));
    await flushPromises();
    const labels = wrapper!.findAll('.empty-state');
    expect(labels.map((label) => label.text())).toEqual(['No suppliers yet.', 'The inbox is empty.']);
    expect(labels.every((label) => !label.classes().includes('editor-prompt'))).toBe(true);
  });

  it('toasts initial failures and keeps refresh separate from empty results', async () => {
    const notice = vi.spyOn(feedbackBus, 'notify');
    const failure = ResultExtensions.fail(ApiFailureFactory.create('http', { status: 500, headers: new Headers() }));
    api.listSuppliers.mockResolvedValue(failure);
    api.listMedia.mockResolvedValue(failure);
    await render('viewer', { view: 'inbox', supplierId: null });
    await flushPromises();
    expect(notice).toHaveBeenCalledWith(expect.objectContaining({ tone: 'danger' }));
    expect(wrapper!.text()).not.toContain('unavailable');
    expect(wrapper!.text()).not.toContain('No suppliers yet.');
    expect(wrapper!.text()).not.toContain('The inbox is empty.');
    expect(wrapper!.findAll('.empty-state').map((label) => label.text())).toEqual([
      'Suppliers could not be loaded. Choose Refresh suppliers to try again.',
      'Media could not be loaded. Choose Refresh media to try again.',
    ]);
    expect(wrapper!.find('[aria-busy="true"]').exists()).toBe(false);
    api.listSuppliers.mockResolvedValue(pageOf([summary({})]));
    api.listMedia.mockResolvedValue(pageOf([media(1)]));
    await button('Refresh suppliers')!.trigger('click');
    await button('Refresh media')!.trigger('click');
    await flushPromises();
    expect(wrapper!.text()).toContain('Sethi Weaves');
    expect(wrapper!.text()).toContain('photo-1.jpg');
    notice.mockRestore();
  });

  it('retains a confirmed empty collection when refresh fails', async () => {
    api.listSuppliers.mockResolvedValue(pageOf([]));
    api.listMedia.mockResolvedValue(pageOf([]));
    await render('viewer', { view: 'inbox', supplierId: null });
    await flushPromises();
    const failure = ResultExtensions.fail(ApiFailureFactory.create('http', { status: 503, headers: new Headers() }));
    api.listSuppliers.mockResolvedValue(failure);
    api.listMedia.mockResolvedValue(failure);
    await button('Refresh suppliers')!.trigger('click');
    await button('Refresh media')!.trigger('click');
    await flushPromises();
    expect(wrapper!.findAll('.empty-state').map((label) => label.text())).toEqual([
      'No suppliers yet.',
      'The inbox is empty.',
    ]);
  });

  it('preserves loaded suppliers and media after a failed refetch', async () => {
    await render('viewer', { view: 'inbox', supplierId: null });
    await flushPromises();
    const failure = ResultExtensions.fail(ApiFailureFactory.create('http', { status: 503, headers: new Headers() }));
    api.listSuppliers.mockResolvedValue(failure);
    api.listMedia.mockResolvedValue(failure);
    await button('Refresh suppliers')!.trigger('click');
    await button('Refresh media')!.trigger('click');
    await flushPromises();
    expect(wrapper!.text()).toContain('Sethi Weaves');
    expect(wrapper!.findAll('.sourcing-tile')).toHaveLength(3);
    expect(wrapper!.find('.empty-state').exists()).toBe(false);
    expect(wrapper!.text()).not.toContain('unavailable');
  });
});

describe('personal sourcing views', () => {
  it('opens the material gallery and follows a supplier association', async () => {
    api.listMedia.mockResolvedValue(
      pageOf([
        media(1, { supplierId: SUPPLIER }),
        media(2, { supplierId: '55555555-5555-4555-8555-555555555555' }),
        media(3),
      ]),
    );
    await render('viewer', { view: 'suppliers', supplierId: null });
    await flushPromises();
    await button('Materials')!.trigger('click');
    await flushPromises();
    expect(window.location.pathname).toBe(`/organizations/${ORG}/sourcing/materials`);
    expect(api.listMedia).toHaveBeenCalledWith(
      ORG,
      { kind: 'all' },
      { limit: 100, offset: 0 },
      expect.any(AbortSignal),
    );
    expect(button('Open supplier')).toBeDefined();
    expect(wrapper!.text()).toContain('Unassigned');
    await button('Sethi Weaves')!.trigger('click');
    await flushPromises();
    expect(window.location.pathname).toBe(`/organizations/${ORG}/sourcing/${SUPPLIER}`);
    expect(wrapper!.get('[aria-labelledby="sourcing-routes-title"]').text()).toContain('Contacts');
  });
  it('restores default material entry but preserves explicit supplier routes', async () => {
    const store = createSourcingPreferencesStorage({ userId: PERSON, organizationId: ORG });
    expect(store.save({ start: 'materials', order: 'contacts-first', visible: ['contacts'] })).toBe(true);
    api.listMedia.mockResolvedValue(pageOf([media(1, { supplierId: SUPPLIER })]));
    window.history.replaceState(null, '', `/organizations/${ORG}/sourcing`);
    await render('viewer', { view: 'suppliers', supplierId: null });
    await flushPromises();
    expect(wrapper!.find('#sourcing-materials-title').exists()).toBe(true);
    expect(window.location.pathname).toBe(`/organizations/${ORG}/sourcing/materials`);
    await button('Sethi Weaves')!.trigger('click');
    await flushPromises();
    expect(wrapper!.find('#sourcing-supplier-title').exists()).toBe(true);
    window.history.replaceState(null, '', `/organizations/${ORG}/sourcing/materials`);
    window.dispatchEvent(new PopStateEvent('popstate'));
    await flushPromises();
    expect(wrapper!.find('#sourcing-materials-title').exists()).toBe(true);
    wrapper!.unmount();
    client!.clear();
    await render('viewer', { view: 'supplier', supplierId: SUPPLIER });
    await flushPromises();
    expect(wrapper!.find('#sourcing-supplier-title').exists()).toBe(true);
    expect(wrapper!.find('#sourcing-routes-title').exists()).toBe(true);
    expect(wrapper!.find('#sourcing-media-title').exists()).toBe(false);
    expect(wrapper!.find('#sourcing-people-title').exists()).toBe(false);
  });
  it('saves view settings separately from supplier records and guards dirty forms', async () => {
    const { access } = await render('viewer', { view: 'supplier', supplierId: SUPPLIER });
    await flushPromises();
    access.dirty.value = true;
    await button('View settings')!.trigger('click');
    expect(wrapper!.findComponent(SourcingViewSettings).exists()).toBe(false);
    access.dirty.value = false;
    await button('View settings')!.trigger('click');
    await flushPromises();
    const settings = wrapper!.getComponent(SourcingViewSettings);
    const updated = { start: 'suppliers', order: 'contacts-first', visible: ['contacts'] } as const;
    access.invalidated.value = true;
    expect(settings.props('save')({ ...updated, visible: [...updated.visible] })).toBe(false);
    access.invalidated.value = false;
    access.session.value.user.id = OTHER;
    expect(settings.props('save')({ ...updated, visible: [...updated.visible] })).toBe(false);
    access.session.value.user.id = PERSON;
    expect(settings.props('save')({ ...updated, visible: [...updated.visible] })).toBe(true);
    await flushPromises();
    expect(wrapper!.find('#sourcing-media-title').exists()).toBe(false);
    expect(wrapper!.find('#sourcing-supplier-title').exists()).toBe(true);
    expect(api.updateSupplier).not.toHaveBeenCalled();
  });
});

describe('sourcing pagination and editing recovery', () => {
  const supplierKey = ['session', ORG, 'sourcing', 'supplier', SUPPLIER];
  const inboxKey = ['session', ORG, 'sourcing', 'media', 'inbox', null];
  const failure = (status: number) =>
    ResultExtensions.fail(ApiFailureFactory.create('http', { status, headers: new Headers() }));
  const dialog = () => page().get('.sourcing-lightbox');
  const dialogButton = (label: string) =>
    dialog()
      .findAll('button')
      .find((item) => item.text() === label)!;
  async function editMedia() {
    await render('editor', { view: 'inbox', supplierId: null });
    await flushPromises();
    await wrapper!.findAll('.sourcing-tile-button')[1]!.trigger('click');
    await flushPromises();
    await dialogButton('Edit details').trigger('click');
    await dialog().get('textarea').setValue('My caption');
  }

  it('loads suppliers beyond the first page and resets pagination for a new filter', async () => {
    const first = Array.from({ length: 200 }, (_, index) =>
      summary({ id: `supplier-${index}`, name: `Supplier ${index}` }),
    );
    api.listSuppliers.mockImplementation((_org, filter) =>
      Promise.resolve(
        pageOf(
          filter.stage === 'lead'
            ? [summary({ name: 'Filtered supplier' })]
            : filter.offset === 0
              ? first
              : [summary({ name: 'Last supplier' })],
        ),
      ),
    );
    await render('viewer', { view: 'suppliers', supplierId: null });
    await flushPromises();
    expect(button('Load more suppliers')).toBeDefined();
    await button('Load more suppliers')!.trigger('click');
    await flushPromises();
    expect(api.listSuppliers).toHaveBeenLastCalledWith(
      ORG,
      { query: '', stage: '', limit: 200, offset: 200 },
      expect.any(AbortSignal),
    );
    expect(wrapper!.get('nav[aria-label="Suppliers"]').text()).toContain('Last supplier');
    expect(button('Load more suppliers')).toBeUndefined();
    await chooseDeskValue(wrapper!, 'Stage', 'lead');
    await flushPromises();
    expect(api.listSuppliers).toHaveBeenLastCalledWith(
      ORG,
      { query: '', stage: 'lead', limit: 200, offset: 0 },
      expect.any(AbortSignal),
    );
    expect(wrapper!.text()).toContain('Filtered supplier');
    expect(wrapper!.text()).not.toContain('Last supplier');
  });

  it('deduplicates adjacent supplier pages without changing server offsets', async () => {
    api.listSuppliers.mockImplementation((_org, filter) =>
      Promise.resolve(
        pageOf(
          filter.offset < 400
            ? Array.from({ length: 200 }, (_, index) =>
                summary({
                  id: `supplier-${index + (filter.offset === 200 ? 199 : 0)}`,
                  name: `Supplier ${index + filter.offset}`,
                }),
              )
            : [],
        ),
      ),
    );
    await render('viewer', { view: 'suppliers', supplierId: null });
    await flushPromises();
    await button('Load more suppliers')!.trigger('click');
    await flushPromises();
    // 399 unique suppliers plus the Inbox entry. The boundary duplicate uses its newer fields.
    expect(wrapper!.findAll('nav[aria-label="Suppliers"] button.sourcing-row')).toHaveLength(400);
    expect(wrapper!.text()).not.toContain('Supplier 199');
    expect(wrapper!.text()).toContain('Supplier 200');
    await button('Load more suppliers')!.trigger('click');
    await flushPromises();
    expect(api.listSuppliers).toHaveBeenLastCalledWith(
      ORG,
      { query: '', stage: '', limit: 200, offset: 400 },
      expect.any(AbortSignal),
    );
    expect(button('Load more suppliers')).toBeUndefined();
  });

  it('deduplicates adjacent media pages while requesting the next raw offset', async () => {
    api.listMedia.mockImplementation((_org, _filter, page) =>
      Promise.resolve(
        pageOf(
          page.offset < 200
            ? Array.from({ length: 100 }, (_, index) => media(index + (page.offset === 100 ? 99 : 0)))
            : [],
        ),
      ),
    );
    await render('viewer', { view: 'inbox', supplierId: null });
    await flushPromises();
    await button('Load more')!.trigger('click');
    await flushPromises();
    expect(wrapper!.findAll('.sourcing-tile')).toHaveLength(199);
    await button('Load more')!.trigger('click');
    await flushPromises();
    expect(api.listMedia).toHaveBeenLastCalledWith(
      ORG,
      { kind: 'inbox' },
      { limit: 100, offset: 200 },
      expect.any(AbortSignal),
    );
    expect(button('Load more')).toBeUndefined();
  });

  it('retains supplier drafts and their original revision through refresh and failed conflict reload', async () => {
    await render('editor', { view: 'supplier', supplierId: SUPPLIER });
    await flushPromises();
    await button('Edit details')!.trigger('click');
    await wrapper!.get('form input').setValue('My supplier edit');
    client!.setQueryData(supplierKey, { ...supplier(), name: 'Changed elsewhere', revision: 5 });
    await flushPromises();
    api.updateSupplier.mockResolvedValue(failure(409));
    await wrapper!.get('form').trigger('submit');
    await flushPromises();
    expect(api.updateSupplier).toHaveBeenLastCalledWith(
      ORG,
      SUPPLIER,
      4,
      expect.objectContaining({ name: 'My supplier edit' }),
      expect.any(AbortSignal),
    );
    api.getSupplier.mockResolvedValue(failure(503));
    await button('Discard my edits and reload')!.trigger('click');
    await flushPromises();
    expect((wrapper!.get('form input').element as HTMLInputElement).value).toBe('My supplier edit');
    expect(wrapper!.get('form').text()).toContain('This record changed.');
    api.getSupplier.mockResolvedValue(ResultExtensions.ok({ ...supplier(), name: 'Latest supplier', revision: 6 }));
    await button('Discard my edits and reload')!.trigger('click');
    await flushPromises();
    expect((wrapper!.get('form input').element as HTMLInputElement).value).toBe('Latest supplier');
    await wrapper!.get('form').trigger('submit');
    await flushPromises();
    expect(api.updateSupplier).toHaveBeenLastCalledWith(ORG, SUPPLIER, 6, expect.any(Object), expect.any(AbortSignal));
  });

  it.each(['person', 'route'] as const)('uses the edited %s revision after supplier data changes', async (kind) => {
    await render('editor', { view: 'supplier', supplierId: SUPPLIER });
    await flushPromises();
    const section = wrapper!.get(`[aria-labelledby="sourcing-${kind === 'person' ? 'people' : 'routes'}-title"]`);
    await section
      .findAll('button')
      .find((item) => item.text() === 'Edit')!
      .trigger('click');
    await section
      .get('form input:not([type=hidden])')
      .setValue(kind === 'person' ? 'My person edit' : '+91 99999 88888');
    const latest = supplier();
    latest.people[0]!.revision = 2;
    latest.routes[0]!.revision = 2;
    client!.setQueryData(supplierKey, latest);
    await flushPromises();
    const update = kind === 'person' ? api.updatePerson : api.updateRoute;
    update.mockResolvedValue(failure(409));
    await section.get('form').trigger('submit');
    await flushPromises();
    expect(update).toHaveBeenLastCalledWith(
      ORG,
      kind === 'person' ? PERSON : 'route-1',
      1,
      expect.any(Object),
      expect.any(AbortSignal),
    );
    api.getSupplier.mockResolvedValue(failure(503));
    await section
      .findAll('button')
      .find((item) => item.text() === 'Discard my edits and reload')!
      .trigger('click');
    await flushPromises();
    expect((section.get('form input:not([type=hidden])').element as HTMLInputElement).value).toBe(
      kind === 'person' ? 'My person edit' : '+91 99999 88888',
    );
  });

  it.each(['person', 'route'] as const)(
    'retains a dirty %s after a remote removal and a successful missing-record reload',
    async (kind) => {
      const { access } = await render('editor', { view: 'supplier', supplierId: SUPPLIER });
      await flushPromises();
      const section = wrapper!.get(`[aria-labelledby="sourcing-${kind === 'person' ? 'people' : 'routes'}-title"]`);
      await section
        .findAll('button')
        .find((item) => item.text() === 'Edit')!
        .trigger('click');
      const draft = kind === 'person' ? 'Retained person draft' : '+91 99999 88888';
      await section.get('form input:not([type=hidden])').setValue(draft);
      const removed = supplier();
      if (kind === 'person') removed.people = [];
      else removed.routes = [];
      client!.setQueryData(supplierKey, removed);
      await flushPromises();
      expect((section.get('form input:not([type=hidden])').element as HTMLInputElement).value).toBe(draft);
      expect(section.text()).toContain('This item is no longer in this view.');
      expect(access.dirty.value).toBe(true);
      api.getSupplier.mockResolvedValue(ResultExtensions.ok(removed));
      await section
        .findAll('button')
        .find((item) => item.text() === 'Reload latest')!
        .trigger('click');
      await flushPromises();
      expect((section.get('form input:not([type=hidden])').element as HTMLInputElement).value).toBe(draft);
      const update = kind === 'person' ? api.updatePerson : api.updateRoute;
      update.mockResolvedValue(failure(404));
      const notice = vi.spyOn(feedbackBus, 'notify');
      await section.get('form').trigger('submit');
      await flushPromises();
      expect(update).toHaveBeenLastCalledWith(
        ORG,
        kind === 'person' ? PERSON : 'route-1',
        1,
        expect.any(Object),
        expect.any(AbortSignal),
      );
      expect(notice).toHaveBeenCalledWith(expect.objectContaining({ tone: 'danger' }));
      expect((section.get('form input:not([type=hidden])').element as HTMLInputElement).value).toBe(draft);
      expect(access.dirty.value).toBe(true);
      notice.mockRestore();
      await section
        .findAll('button')
        .find((item) => item.text() === 'Cancel')!
        .trigger('click');
      expect(section.find('form').exists()).toBe(false);
      expect(access.dirty.value).toBe(false);
    },
  );

  it('retains a media draft after its file leaves the gallery and cannot be found by reload', async () => {
    await editMedia();
    client!.setQueryData(inboxKey, { pages: [{ items: [media(1), media(3)], total: null }], pageParams: [0] });
    await flushPromises();
    expect((dialog().get('textarea').element as HTMLTextAreaElement).value).toBe('My caption');
    expect(dialog().text()).toContain('This item is no longer in this view.');
    expect(wrapper!.findAll('.sourcing-tile')).toHaveLength(2);
    api.listMedia.mockResolvedValue(pageOf([media(1), media(3)]));
    await dialogButton('Reload latest').trigger('click');
    await flushPromises();
    expect((dialog().get('textarea').element as HTMLTextAreaElement).value).toBe('My caption');
    api.updateMedia.mockResolvedValue(failure(404));
    const notice = vi.spyOn(feedbackBus, 'notify');
    await dialog().get('form').trigger('submit');
    await flushPromises();
    expect(notice).toHaveBeenCalledWith(expect.objectContaining({ tone: 'danger' }));
    expect((dialog().get('textarea').element as HTMLTextAreaElement).value).toBe('My caption');
    expect(api.updateMedia).toHaveBeenLastCalledWith(
      ORG,
      'media-2',
      1,
      expect.objectContaining({ caption: 'My caption' }),
      expect.any(AbortSignal),
    );
    notice.mockRestore();
    await dialog().get('button[aria-label="Close"]').trigger('click');
    resolveConfirmation(true);
    await flushPromises();
    expect(page().find('.sourcing-lightbox').exists()).toBe(false);
  });

  it.each([true, false])('closes the viewer only after a confirmed own delete (success=%s)', async (succeeded) => {
    await render('editor', { view: 'inbox', supplierId: null });
    await flushPromises();
    await wrapper!.findAll('.sourcing-tile-button')[1]!.trigger('click');
    await flushPromises();
    api.deleteMedia.mockResolvedValue(succeeded ? ResultExtensions.ok(undefined) : failure(404));
    api.listMedia.mockResolvedValue(pageOf([media(1), media(3)]));
    await dialogButton('Delete').trigger('click');
    expect(confirmation.value?.confirmLabel).toBe('Delete');
    resolveConfirmation(true);
    await flushPromises();
    expect(api.deleteMedia).toHaveBeenLastCalledWith(ORG, 'media-2', 1, expect.any(AbortSignal));
    expect(page().find('.sourcing-lightbox').exists()).toBe(!succeeded);
    if (succeeded) expect(wrapper!.findAll('.sourcing-tile')).toHaveLength(2);
    else expect(dialog().get('img').attributes('src')).toBe('/content/media-2');
  });

  it('asks before discarding media edits and preserves them when dismissal is declined', async () => {
    await editMedia();
    await dialog().get('button[aria-label="Close"]').trigger('click');
    expect(confirmation.value?.message).toBe('Discard unsaved changes?');
    resolveConfirmation(false);
    await flushPromises();
    expect((dialog().get('textarea').element as HTMLTextAreaElement).value).toBe('My caption');
    await dialog().trigger('keydown', { key: 'Escape' });
    expect(confirmation.value?.message).toBe('Discard unsaved changes?');
    resolveConfirmation(true);
    await flushPromises();
    expect(dialog().find('textarea').exists()).toBe(false);
    expect(dialog().text()).not.toContain('My caption');
    await dialog().get('button[aria-label="Close"]').trigger('click');
    await flushPromises();
    expect(page().find('.sourcing-lightbox').exists()).toBe(false);
  });

  it('keeps the viewed file and edit revision when refreshed media are inserted ahead of it', async () => {
    await editMedia();
    client!.setQueryData(inboxKey, {
      pages: [
        { items: [media(9), media(1), media(2, { caption: 'Remote caption', revision: 2 }), media(3)], total: null },
      ],
      pageParams: [0],
    });
    await flushPromises();
    expect(dialog().get('img').attributes('src')).toBe('/content/media-2');
    expect(dialog().text()).toContain('3 of 4');
    expect((dialog().get('textarea').element as HTMLTextAreaElement).value).toBe('My caption');
    api.updateMedia.mockResolvedValue(failure(409));
    await dialog().get('form').trigger('submit');
    await flushPromises();
    expect(api.updateMedia).toHaveBeenLastCalledWith(
      ORG,
      'media-2',
      1,
      expect.objectContaining({ caption: 'My caption' }),
      expect.any(AbortSignal),
    );
  });

  it('preserves media drafts after failed conflict reload and adopts the revision only after success', async () => {
    await editMedia();
    api.updateMedia.mockResolvedValue(failure(409));
    await dialog().get('form').trigger('submit');
    await flushPromises();
    api.listMedia.mockResolvedValue(failure(503));
    await dialogButton('Discard my edits and reload').trigger('click');
    await flushPromises();
    expect((dialog().get('textarea').element as HTMLTextAreaElement).value).toBe('My caption');
    api.listMedia.mockResolvedValue(pageOf([media(1), media(2, { caption: 'Latest caption', revision: 3 })]));
    await dialogButton('Discard my edits and reload').trigger('click');
    await flushPromises();
    expect((dialog().get('textarea').element as HTMLTextAreaElement).value).toBe('Latest caption');
    await dialog().get('form').trigger('submit');
    await flushPromises();
    expect(api.updateMedia).toHaveBeenLastCalledWith(
      ORG,
      'media-2',
      3,
      expect.objectContaining({ caption: 'Latest caption' }),
      expect.any(AbortSignal),
    );
  });
});

describe('sourcing supplier that did not load', () => {
  const failure = (status: number) =>
    ResultExtensions.fail(ApiFailureFactory.create('http', { status, headers: new Headers() }));

  it('says a missing supplier was not found', async () => {
    api.getSupplier.mockResolvedValue(failure(404));
    await render('viewer', { view: 'supplier', supplierId: SUPPLIER });
    await flushPromises();
    expect(wrapper!.text()).toContain('This supplier was not found.');
    expect(wrapper!.find('[aria-busy="true"] .workspace-card').exists()).toBe(false);
  });

  it('says a failed read did not load and reads it again from the toolbar', async () => {
    api.getSupplier.mockResolvedValue(failure(500));
    await render('viewer', { view: 'supplier', supplierId: SUPPLIER });
    await flushPromises();
    expect(wrapper!.text()).toContain('The supplier could not be loaded. Choose Refresh supplier to try again.');
    api.getSupplier.mockResolvedValue(ResultExtensions.ok(supplier()));
    await button('Refresh supplier')!.trigger('click');
    await flushPromises();
    expect(wrapper!.find('#sourcing-supplier-title').text()).toBe('Sethi Weaves');
    expect(wrapper!.text()).not.toContain('could not be loaded');
  });
});

describe('sourcing contact routes', () => {
  const number = 'Enter a number of 6 to 20 digits, optionally starting with +.';
  const address = 'Enter the destination as a full http:// or https:// address.';

  async function addRoute(channel: string, destination: string) {
    await render('editor', { view: 'supplier', supplierId: SUPPLIER });
    await flushPromises();
    const section = wrapper!.get('[aria-labelledby="sourcing-routes-title"]');
    await section
      .findAll('button')
      .find((item) => item.text() === 'Add route')!
      .trigger('click');
    await chooseDeskValue(wrapper!, 'Channel', channel);
    await section.get('form input:not([type=hidden])').setValue(destination);
    await section.get('form').trigger('submit');
    await flushPromises();
    return section;
  }

  it.each([
    ['whatsapp', '12345', number],
    ['whatsapp', 'https://wa.me/919876543210', number],
    ['phone', 'call the shop', number],
    ['email', 'sales at sethi', 'Enter a valid email address.'],
    ['website', 'sethi.example.test', address],
    ['marketplace', 'javascript:alert(1)', address],
  ])('refuses a %s destination of "%s" before any request', async (channel, destination, problem) => {
    const section = await addRoute(channel, destination);
    expect(section.text()).toContain(problem);
    expect(api.createRoute).not.toHaveBeenCalled();
  });

  it.each([
    ['phone', '+91 98765 43210'],
    ['email', 'sales@sethi.example.test'],
    ['form', 'https://sethi.example.test'],
    ['instagram', '@sethi'],
  ])('sends a %s destination of "%s" as typed', async (channel, destination) => {
    api.createRoute.mockResolvedValue(ResultExtensions.ok(route({ id: 'route-4' })));
    await addRoute(channel, destination);
    expect(api.createRoute).toHaveBeenCalledWith(
      ORG,
      SUPPLIER,
      expect.objectContaining({ channel, destination }),
      expect.any(AbortSignal),
    );
  });

  it('says why the server refused a route and keeps what was typed', async () => {
    api.createRoute.mockResolvedValue(
      ResultExtensions.fail(
        ApiFailureFactory.create(
          'http',
          { status: 400, headers: new Headers() },
          { detail: 'That number is already on another route.' },
        ),
      ),
    );
    const notice = vi.spyOn(feedbackBus, 'notify');
    const section = await addRoute('phone', '+91 98765 43210');
    expect(notice).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'That number is already on another route.' }),
    );
    expect(section.get<HTMLInputElement>('form input:not([type=hidden])').element.value).toBe('+91 98765 43210');
    notice.mockRestore();
  });
});

describe('sourcing while a write is in flight', () => {
  it('says why a move waits instead of doing nothing', async () => {
    const { access } = await render('editor', { view: 'supplier', supplierId: SUPPLIER });
    await flushPromises();
    const notice = vi.spyOn(feedbackBus, 'notify');
    access.pendingWrites.value = 1;
    access.busy.value = true;
    await flushPromises();
    const moves = [
      wrapper!.findAll('nav[aria-label="Suppliers"] button').find((item) => item.text().includes('Bukhara Silk'))!,
      button('Materials')!,
      button('← All suppliers')!,
    ];
    for (const move of moves) {
      notice.mockClear();
      await move.trigger('click');
      await flushPromises();
      expect(notice).toHaveBeenCalledWith(expect.objectContaining({ id: 'navigation-held' }));
    }
    expect(wrapper!.find('#sourcing-supplier-title').text()).toBe('Sethi Weaves');
    expect(wrapper!.find('#sourcing-materials-title').exists()).toBe(false);
    notice.mockRestore();
  });

  it('keeps a file picked during another write', async () => {
    const { access } = await render('editor', { view: 'inbox', supplierId: null });
    await flushPromises();
    api.uploadMedia.mockResolvedValue(ResultExtensions.ok({ media: media(9), duplicate: false, nearDuplicateIds: [] }));
    access.pendingWrites.value = 1;
    access.busy.value = true;
    await flushPromises();
    const input = wrapper!.get<HTMLInputElement>('input[type="file"]').element;
    const picked = new File(['a'], 'new.jpg', { type: 'image/jpeg' });
    Object.defineProperty(input, 'files', { configurable: true, value: [picked] });
    input.dispatchEvent(new Event('change'));
    await flushPromises();
    expect(api.uploadMedia).toHaveBeenCalledWith(
      ORG,
      picked,
      { supplierId: null, capture: 'original', caption: '' },
      expect.any(AbortSignal),
      expect.any(Function),
    );
  });
});

describe('sourcing viewer as a modal', () => {
  it('names the dialog by its file and makes the page behind it inert until it closes', async () => {
    await render('viewer', { view: 'inbox', supplierId: null });
    await flushPromises();
    await wrapper!.findAll('.sourcing-tile-button')[0]!.trigger('click');
    await flushPromises();
    const dialog = page().get('[role="dialog"]');
    expect(dialog.attributes('aria-modal')).toBe('true');
    expect(document.getElementById(dialog.attributes('aria-labelledby')!)?.textContent).toBe('photo-1.jpg');
    expect(wrapper!.element.closest('[inert]')).not.toBeNull();
    expect(dialog.element.closest('[inert]')).toBeNull();
    await dialog.get('button[aria-label="Close"]').trigger('click');
    await flushPromises();
    expect(page().find('[role="dialog"]').exists()).toBe(false);
    expect(wrapper!.element.closest('[inert]')).toBeNull();
  });
});
