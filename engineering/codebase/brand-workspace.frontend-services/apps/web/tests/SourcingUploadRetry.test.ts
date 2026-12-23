import { defineComponent, h } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import type { SourcingControls } from '@/application/sourcing/hooks/UseSourcing';
import { useSourcingUploads, type SourcingUploads } from '@/application/sourcing/hooks/UseSourcingUploads';
import type { SourcingMedia } from '@/domain/sourcing/models/Sourcing';
import SourcingUploader from '@/presentation/sourcing/media/SourcingUploader.vue';

const media: SourcingMedia = {
  id: 'media-1',
  supplierId: 'sup',
  sha256: 'a'.repeat(64),
  contentType: 'image/jpeg',
  byteSize: 1,
  width: 10,
  height: 10,
  hasThumbnail: true,
  capture: 'screenshot',
  originalName: 'rack.jpg',
  caption: '',
  sourceLabel: null,
  sourceMessageId: null,
  receivedAt: null,
  takenAt: null,
  hasLocation: false,
  revision: 1,
  createdAt: '2026-10-08T00:00:00Z',
  updatedAt: '2026-10-08T00:00:00Z',
};
const stored = ResultExtensions.ok({ media, duplicate: false, nearDuplicateIds: [] });
const refused = (status: number, detail?: string) =>
  ResultExtensions.fail(
    ApiFailureFactory.create('http', { status, headers: new Headers() }, detail ? { detail } : null),
  );
const photo = () => new File(['x'], 'rack.jpg', { type: 'image/jpeg' });
const target = { supplierId: 'sup', capture: 'screenshot' as const };

let wrapper: VueWrapper | undefined;
afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
});

function render(uploadMedia: unknown) {
  const refreshMediaViews = vi.fn(async () => {});
  let uploads!: SourcingUploads;
  wrapper = mount(
    defineComponent({
      setup() {
        uploads = useSourcingUploads({ uploadMedia, refreshMediaViews } as unknown as SourcingControls);
        return () => h(SourcingUploader, { uploads, supplierId: 'sup' });
      },
    }),
  );
  return { uploads, refreshMediaViews };
}
async function send(uploadMedia: unknown, file = photo()) {
  const rendered = render(uploadMedia);
  rendered.uploads.enqueue([file], [], target);
  await flushPromises();
  return rendered;
}
const retry = () => wrapper!.find('button[aria-label="Retry rack.jpg"]');
const failed = () => wrapper!.get('[data-status="failed"]').text();

describe('a failed sourcing upload', () => {
  it('sends the same file again on request and refreshes the views once it is stored', async () => {
    const uploadMedia = vi.fn().mockResolvedValueOnce(refused(503)).mockResolvedValueOnce(stored);
    const file = photo();
    const { refreshMediaViews } = await send(uploadMedia, file);
    expect(failed()).toContain('The service could not complete this request.');
    expect(refreshMediaViews).not.toHaveBeenCalled();
    await retry().trigger('click');
    await flushPromises();
    expect(uploadMedia).toHaveBeenCalledTimes(2);
    expect(uploadMedia.mock.calls[1]![0]).toBe(file);
    expect(uploadMedia.mock.calls[1]![1]).toEqual({ ...target, caption: '' });
    expect(wrapper!.get('[data-status="added"]').text()).toContain('rack.jpg');
    expect(retry().exists()).toBe(false);
    expect(refreshMediaViews).toHaveBeenCalledTimes(1);
  });

  it.each([404, 409, 429])('states the reason of a %i answer once', async (status) => {
    await send(vi.fn().mockResolvedValue(refused(status, 'This supplier was removed.')));
    expect(failed().split('This supplier was removed.')).toHaveLength(2);
    expect(failed()).toContain('This file could not be uploaded.');
    expect(retry().exists()).toBe(true);
  });

  it.each([400, 413, 415])('offers no retry when a %i answer refuses the file itself', async (status) => {
    await send(vi.fn().mockResolvedValue(refused(status)));
    expect(retry().exists()).toBe(false);
  });

  it('says an upload that ran out of time did not finish, and offers it again', async () => {
    await send(vi.fn().mockResolvedValue(ResultExtensions.fail(ApiFailureFactory.create('timeout'))));
    expect(failed()).toContain('The upload did not finish in time.');
    expect(retry().exists()).toBe(true);
  });

  it('offers no retry for a file refused before it was sent', async () => {
    const uploadMedia = vi.fn();
    await send(uploadMedia, new File(['x'], 'rack.jpg', { type: 'image/gif' }));
    expect(failed()).toContain('Only JPEG, PNG, WebP, PDF and MP4 files are accepted.');
    expect(retry().exists()).toBe(false);
    expect(uploadMedia).not.toHaveBeenCalled();
  });
});

describe('a running sourcing upload', () => {
  it('shows how much of the file is sent', async () => {
    let report!: (sent: number, total?: number) => void;
    const uploadMedia = vi.fn((_file: File, _options: unknown, _signal: AbortSignal, onProgress: typeof report) => {
      report = onProgress;
      return new Promise(() => {});
    });
    await send(uploadMedia);
    const bar = () => wrapper!.get('progress[aria-label="Uploading rack.jpg"]');
    expect(bar().attributes('value')).toBeUndefined();
    report(50, 200);
    await flushPromises();
    expect(bar().attributes('value')).toBe('0.25');
    report(200, 200);
    await flushPromises();
    expect(bar().attributes('value')).toBeUndefined();
  });

  it('is aborted with its view, which then refreshes nothing', async () => {
    const signals: AbortSignal[] = [];
    const uploadMedia = vi.fn((_file: File, _options: unknown, signal: AbortSignal) => {
      signals.push(signal);
      return signals.length === 1 ? Promise.resolve(stored) : new Promise(() => {});
    });
    const { uploads, refreshMediaViews } = render(uploadMedia);
    uploads.enqueue([photo(), photo()], [], target);
    await flushPromises();
    wrapper!.unmount();
    wrapper = undefined;
    await flushPromises();
    expect(signals[1]!.aborted).toBe(true);
    expect(refreshMediaViews).not.toHaveBeenCalled();
  });
});
