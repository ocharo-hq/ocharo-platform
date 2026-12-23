import { webcrypto } from 'node:crypto';
import { computed, ref } from 'vue';
import { flushPromises, mount, RouterLinkStub, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { DefaultRetryPolicy } from '@wod-sdk-beta/fe/foundation/resilience';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { createQueryClient, queryPlugin } from '@wod-sdk-beta/fe/query';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import { feedbackBus } from '@/application/common/hooks/UseFeedback';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import IntegrationsPage from '@/presentation/integrations/pages/IntegrationsPage.vue';

import { productNamed, savedDraft } from './helpers/Commerce';
import { deskSelect } from './helpers/DeskSelect';

const api = vi.hoisted(() => ({ get: vi.fn(), imports: vi.fn(), creative: vi.fn() }));
vi.mock('@/integration/common/CommerceApi', () => ({ createCommerceApi: () => api }));

const bytes = new Uint8Array([1, 2, 3]);
let digest: string;
const imported = (id: string) => ({
  id,
  createdAt: '2026-09-29T00:00:00Z',
  status: 'unreviewed',
  input: {
    brandId: 'brand',
    productId: null,
    source: { application: 'ocharo-studio', workspaceId: 'workspace', lookId: `look-${id}`, revision: 1 },
    assetReleases: [],
    materials: [],
    derivative: { mediaId: 'media', sha256: 'a'.repeat(64), mediaType: 'image/png' },
  },
});
const manifest = (change: Record<string, unknown> = {}) => ({
  schemaVersion: 1,
  source: { application: 'ocharo-studio', workspaceId: 'workspace', lookId: 'look', revision: 1 },
  assetReleases: [],
  materials: [],
  derivative: { sha256: digest, mediaType: 'image/png', fileName: 'render.png', bytes: bytes.length, ...change },
});
const uploadMedia = vi.fn();
let wrapper: VueWrapper;

async function open(): Promise<void> {
  const access = {
    busy: ref(false),
    session: ref({ csrfToken: 'token', sessionId: 'session' }),
    setDirty: vi.fn(),
    navigate: vi.fn(),
    write: (operation: (signal: AbortSignal) => unknown) => operation(new AbortController().signal),
  };
  const workspace = {
    organization: ref({ id: 'org', name: 'Ocharo', role: 'owner' }),
    brands: ref([{ id: 'brand', name: 'Ocharo' }]),
    media: ref([]),
    canEdit: computed(() => true),
    uploadMedia,
  };
  wrapper = mount(IntegrationsPage, {
    props: { access: access as unknown as AccessControls, workspace: workspace as unknown as WorkspaceControls },
    global: {
      plugins: [queryPlugin(createQueryClient({ retry: { ...DefaultRetryPolicy, maxRetries: 0 } }))],
      stubs: { RouterLink: RouterLinkStub },
    },
  });
  await flushPromises();
}
/** Puts a file in one of the form's inputs; jsdom's own `File` cannot read its bytes back. */
async function choose(index: number, file: Partial<File>): Promise<void> {
  const input = wrapper.findAll('form input[type=file]')[index]!;
  Object.defineProperty(input.element, 'files', { configurable: true, value: [file] });
  await input.trigger('change');
}
const text = (content: string): Partial<File> => ({ size: content.length, text: async () => content });
const image = (type = 'image/png'): Partial<File> => ({
  size: bytes.length,
  type,
  arrayBuffer: async () => bytes.buffer as ArrayBuffer,
});
async function submit(): Promise<void> {
  await wrapper.get('form').trigger('submit');
  await vi.waitFor(() => expect(wrapper.text()).not.toContain('Importing…'));
  await flushPromises();
}

beforeEach(async () => {
  vi.stubGlobal('crypto', webcrypto);
  digest = Buffer.from(await webcrypto.subtle.digest('SHA-256', bytes)).toString('hex');
  api.get.mockResolvedValue(
    ResultExtensions.ok(savedDraft(3, (snapshot) => snapshot.products.push(productNamed('coat', 'Coat')))),
  );
  api.imports.mockResolvedValue(ResultExtensions.ok([imported('first')]));
  uploadMedia.mockResolvedValue(ResultExtensions.ok({ id: 'media', sha256: digest, contentType: 'image/png' }));
});
afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
});

describe('a refused Studio package', () => {
  it.each([
    ['a file that is not JSON', () => text('not json'), () => image(), 'Choose a valid Studio JSON manifest.'],
    [
      'a manifest of another kind',
      () => text('{"schemaVersion":2}'),
      () => image(),
      'Choose a valid Studio export manifest',
    ],
    [
      'an image of another type',
      () => text(JSON.stringify(manifest())),
      () => image('image/jpeg'),
      'does not match the manifest size and type',
    ],
    [
      'an image with other bytes',
      () => text(JSON.stringify(manifest({ sha256: 'f'.repeat(64) }))),
      () => image(),
      'fingerprint does not match',
    ],
  ])('says why, beside the files, for %s', async (_name, manifestFile, imageFile, reason) => {
    await open();
    await choose(0, manifestFile());
    await choose(1, imageFile());
    await submit();
    expect(wrapper.get('form [role=alert]').text()).toContain(reason);
    expect(uploadMedia).not.toHaveBeenCalled();
  });

  it('says that the image is in Media when only its record failed, and does not upload it again', async () => {
    const notify = vi.spyOn(feedbackBus, 'notify');
    await open();
    await choose(0, text(JSON.stringify(manifest())));
    await choose(1, image());
    api.creative.mockResolvedValueOnce(
      ResultExtensions.fail(
        ApiFailureFactory.create('http', new Response(null, { status: 400 }), {
          detail: 'Select a product in this brand.',
        }),
      ),
    );
    await submit();
    const notice = notify.mock.calls.at(-1)![0].description as string;
    expect(notice).toContain('The image is in Media');
    expect(notice).toContain('Select a product in this brand.');

    api.creative.mockResolvedValueOnce(ResultExtensions.ok(imported('second')));
    await submit();
    expect(uploadMedia).toHaveBeenCalledOnce();
    expect(api.creative).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('look-second');
  });
});

describe('the imports of a brand', () => {
  it('names the products of its commerce record and links to them', async () => {
    await open();
    expect(deskSelect(wrapper, 'Product (optional)').props('options')).toContainEqual({ value: 'coat', label: 'Coat' });
    expect(wrapper.text()).toContain('look-first');
    const links = wrapper.findAllComponents(RouterLinkStub).map((link) => link.props('to'));
    expect(links).toContain('/organizations/org/products');
  });
});
