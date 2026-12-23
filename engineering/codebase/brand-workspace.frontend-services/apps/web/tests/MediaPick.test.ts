import { nextTick, ref } from 'vue';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import MediaPage from '@/presentation/media/pages/MediaPage.vue';

let wrapper: VueWrapper | undefined;
afterEach(() => wrapper?.unmount());

/** Mounts Media over an upload that stays in flight, as a write, until the test answers it. */
function open() {
  const busy = ref(false);
  let answer!: () => void;
  const uploadMedia = vi.fn<(file: File, provenance: string, signal: AbortSignal) => Promise<unknown>>(() => {
    busy.value = true;
    return new Promise((resolve) => {
      answer = () => {
        busy.value = false;
        resolve(ResultExtensions.ok({}));
      };
    });
  });
  wrapper = mount(MediaPage, {
    props: {
      access: { busy, setDirty: vi.fn() } as unknown as AccessControls,
      workspace: { media: ref([]), canEdit: ref(true), uploadMedia } as unknown as WorkspaceControls,
    },
  });
  return { busy, uploadMedia, answer: () => answer() };
}
async function pick(name: string): Promise<void> {
  const input = wrapper!.get('input[type=file]');
  Object.defineProperty(input.element, 'files', {
    configurable: true,
    value: [new File(['image'], name, { type: 'image/png' })],
  });
  await input.trigger('change');
}
async function upload(provenance: string): Promise<void> {
  await wrapper!.get('textarea').setValue(provenance);
  await wrapper!.get('form').trigger('submit');
  await flushPromises();
}
const uploadButton = () => wrapper!.get('button[type=submit]');

describe('a photo picked while a write is in flight', () => {
  it('is kept and waits for the write', async () => {
    const { busy } = open();
    busy.value = true;
    await nextTick();

    await pick('ikat.png');

    expect(wrapper!.text()).toContain('ikat.png');
    expect(uploadButton().attributes('disabled')).toBeDefined();
  });

  it('survives the upload that was running, says it waits, and goes next', async () => {
    const { uploadMedia, answer } = open();
    await pick('first.png');
    await upload('Photograph by Ocharo');

    await pick('second.png');
    expect(wrapper!.text()).toContain('Upload it when the current one finishes.');
    answer();
    await flushPromises();

    expect(wrapper!.text()).toContain('second.png');
    expect(wrapper!.text()).not.toContain('Upload it when the current one finishes.');
    await upload('Second photograph');
    expect(uploadMedia.mock.calls.map(([file]) => file.name)).toEqual(['first.png', 'second.png']);
  });
});
