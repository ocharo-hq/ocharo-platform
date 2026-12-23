import { mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { expect, it, vi } from 'vitest';

import { useSourcingUploads } from '@/application/sourcing/hooks/UseSourcingUploads';

it.each([
  ['IMG_0001.HEIC', 'HEIC images are not supported. Convert the photo to JPEG.'],
  ['look.avif', 'AVIF images are not supported. Convert the image to JPEG, PNG or WebP.'],
  ['walk.MOV', 'QuickTime MOV videos are not supported. Convert the video to MP4.'],
  ['list.xlsx', 'Only JPEG, PNG, WebP, PDF and MP4 files are accepted.'],
])('says what to do with %s, which the file picker refuses before the API can', (name, message) => {
  let uploads!: ReturnType<typeof useSourcingUploads>;
  const host = mount(
    defineComponent({
      setup() {
        uploads = useSourcingUploads({ uploadMedia: vi.fn(), refreshMediaViews: vi.fn() } as never);
        return () => h('div');
      },
    }),
  );
  uploads.enqueue([], [{ file: new File(['x'], name), reason: 'type' }], { supplierId: null, capture: 'original' });
  expect(uploads.items[0]).toMatchObject({ name, status: 'failed', message });
  host.unmount();
});
