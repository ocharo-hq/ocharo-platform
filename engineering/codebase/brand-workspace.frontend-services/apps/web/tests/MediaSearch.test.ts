import { ref } from 'vue';
import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AccessControls } from '@/application/common/hooks/UseAccess';
import type { WorkspaceControls } from '@/application/common/hooks/UseWorkspace';
import MediaPage from '@/presentation/media/pages/MediaPage.vue';

import { libraryImage } from './helpers/Commerce';

let wrapper: VueWrapper;
beforeEach(() => {
  const media = [
    { ...libraryImage('ikat', 'a'.repeat(64)), byteLength: 3 * 1024 * 1024 },
    { ...libraryImage('loom', 'b'.repeat(64)), provenance: 'Workshop in Margilan', byteLength: 900 },
  ];
  wrapper = mount(MediaPage, {
    props: {
      access: { busy: ref(false), setDirty: vi.fn() } as unknown as AccessControls,
      workspace: { media: ref(media), canEdit: ref(true) } as unknown as WorkspaceControls,
    },
  });
});
afterEach(() => wrapper.unmount());
const shown = () => wrapper.findAll('article h2').map((item) => item.text());
const search = (query: string) => wrapper.get('input[type=search]').setValue(query);

describe('the media library', () => {
  it('finds images by file name, by source and by fingerprint', async () => {
    expect(shown()).toEqual(['ikat.png', 'loom.png']);
    await search('IKAT');
    expect(shown()).toEqual(['ikat.png']);
    await search('margilan workshop');
    expect(shown()).toEqual(['loom.png']);
    await search('bbbbbb');
    expect(shown()).toEqual(['loom.png']);
  });

  it('says that nothing matches, apart from an empty library', async () => {
    await search('velvet');
    expect(shown()).toEqual([]);
    expect(wrapper.text()).toContain('No image matches “velvet”.');
    expect(wrapper.text()).not.toContain('No media has been uploaded');
  });

  it('loads an image only near the screen, in a box that does not move the page', () => {
    for (const image of wrapper.findAll('article img')) {
      expect(image.attributes('loading')).toBe('lazy');
      expect(image.attributes('decoding')).toBe('async');
      expect(image.classes()).toContain('aspect-[4/3]');
    }
  });

  it('gives sizes in the unit they read best in', () => {
    expect(wrapper.text()).toContain('3 MiB');
    expect(wrapper.text()).toContain('900 B');
  });
});
