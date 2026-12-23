import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import { createQueryClient, queryPlugin } from '@wod-sdk-beta/fe/query';

import { feedbackBus, resolveConfirmation } from '@/application/common/hooks/UseFeedback';
import type { SourcingControls } from '@/application/sourcing/hooks/UseSourcing';
import type { SourcingMedia } from '@/domain/sourcing/models/Sourcing';
import SourcingGallery from '@/presentation/sourcing/media/SourcingGallery.vue';

import { pageOf, storedFile } from './helpers/Sourcing';

const failure = (status: number) =>
  ResultExtensions.fail(ApiFailureFactory.create('http', { status, headers: new Headers() }));
const sourcing = {
  enabled: () => true,
  canEdit: ref(true),
  refreshing: ref(false),
  organizationId: () => 'org',
  keys: { mediaList: () => ['media'], supplierList: () => ['suppliers'] },
  api: { listMedia: vi.fn(), listSuppliers: vi.fn() },
  checkMedia: vi.fn(),
  deleteMedia: vi.fn(),
  setFormDirty: vi.fn(),
  contentUrl: (id: string) => `/content/${id}`,
  thumbnailUrl: (id: string) => `/thumbnail/${id}`,
};
let wrapper: VueWrapper;
const viewer = () => new DOMWrapper(document.body).get('[role="dialog"]');
const inViewer = (label: string) =>
  viewer()
    .findAll('button, a')
    .find((item) => item.text() === label);
async function openGallery(...files: SourcingMedia[]): Promise<void> {
  sourcing.api.listMedia.mockResolvedValue(pageOf(files, files.length));
  sourcing.api.listSuppliers.mockResolvedValue(pageOf([], 0));
  wrapper = mount(SourcingGallery, {
    props: {
      access: { busy: ref(false) } as never,
      sourcing: sourcing as unknown as SourcingControls,
      filter: { kind: 'inbox' },
    },
    global: { plugins: [queryPlugin(createQueryClient())] },
    attachTo: document.body,
  });
  await flushPromises();
}
async function openFile(): Promise<void> {
  await wrapper.get('.sourcing-tile-button').trigger('click');
  await flushPromises();
}
beforeEach(() => sourcing.checkMedia.mockReset());
afterEach(() => {
  resolveConfirmation(false);
  wrapper?.unmount();
  vi.restoreAllMocks();
});

describe('a supplier file whose store is off', () => {
  it('is called temporarily unavailable, and shown once it is back', async () => {
    await openGallery(storedFile(1));
    await openFile();
    expect(sourcing.checkMedia).not.toHaveBeenCalled();
    sourcing.checkMedia.mockResolvedValueOnce(failure(503));
    await viewer().get('.sourcing-lightbox-stage img').trigger('error');
    await flushPromises();
    expect(viewer().text()).toContain('temporarily unavailable');
    expect(viewer().find('.sourcing-lightbox-stage img').exists()).toBe(false);
    expect(inViewer('Open original')).toBeUndefined();

    sourcing.checkMedia.mockResolvedValueOnce(ResultExtensions.ok(undefined));
    await inViewer('Try again')!.trigger('click');
    await flushPromises();
    expect(viewer().text()).not.toContain('temporarily unavailable');
    expect(viewer().find('.sourcing-lightbox-stage img').exists()).toBe(true);
    expect(inViewer('Open original')).toBeDefined();
  });

  it('is said before a document opens an error in a new tab', async () => {
    sourcing.checkMedia.mockResolvedValue(failure(503));
    await openGallery(storedFile(1, { contentType: 'application/pdf', hasThumbnail: false, originalName: 'list.pdf' }));
    await openFile();
    expect(viewer().text()).toContain('temporarily unavailable');
    expect(inViewer('Open PDF')).toBeUndefined();
  });

  it('is not said to be missing when it cannot be deleted', async () => {
    const notify = vi.spyOn(feedbackBus, 'notify');
    sourcing.deleteMedia.mockResolvedValue(failure(503));
    await openGallery(storedFile(1));
    await openFile();
    await inViewer('Delete')!.trigger('click');
    resolveConfirmation(true);
    await flushPromises();
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ description: expect.stringContaining('temporarily unavailable') }),
    );
  });

  it('leaves its name in the gallery instead of a broken picture', async () => {
    await openGallery(storedFile(1));
    await wrapper.get('.sourcing-tile img').trigger('error');
    expect(wrapper.find('.sourcing-tile img').exists()).toBe(false);
    expect(wrapper.get('.sourcing-typed').text()).toContain('photo-1.jpg');
  });
});

describe('a supplier file that cannot be shown', () => {
  it.each([
    [failure(404), 'no longer stored'],
    [ResultExtensions.ok(undefined), 'cannot be shown here'],
  ])('is told apart', async (checked, text) => {
    await openGallery(storedFile(1));
    await openFile();
    sourcing.checkMedia.mockResolvedValueOnce(checked);
    await viewer().get('.sourcing-lightbox-stage img').trigger('error');
    await flushPromises();
    expect(viewer().text()).toContain(text);
    expect(viewer().text()).not.toContain('temporarily unavailable');
  });
});
