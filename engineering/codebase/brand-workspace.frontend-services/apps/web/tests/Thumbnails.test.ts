import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DesignCover, DesignSummary } from '@/domain/common/models/EditorModels';
import { commerceImage, mediaImage } from '@/domain/common/StoredImages';
import { designListDecoder } from '@/integration/common/Decoders';
import ThumbnailImage from '@/presentation/common/ThumbnailImage.vue';
import CatalogueCover from '@/presentation/design/catalogue/CatalogueCover.vue';

import { openDesk, Org } from './helpers/DeskShell';

const brand = 'aaaaaaaa-1111-4111-8111-111111111111';
const hash = 'c'.repeat(64);

describe('the addresses of a stored image', () => {
  it('name the small version beside the original', () => {
    expect(mediaImage(Org, 'photo')).toEqual({
      thumbnail: `/api/organizations/${Org}/media/photo/thumbnail`,
      original: `/api/organizations/${Org}/media/photo/content`,
    });
    expect(commerceImage(Org, brand, hash)).toEqual({
      thumbnail: `/api/organizations/${Org}/brands/${brand}/commerce/media/${hash}/thumbnail`,
      original: `/api/organizations/${Org}/brands/${brand}/commerce/media/${hash}`,
    });
  });
});

describe('a small image', () => {
  it('gives way to its original once, then says that neither loads', async () => {
    const wrapper = mount(ThumbnailImage, { props: { image: mediaImage(Org, 'photo'), alt: 'Vest' } });
    const image = wrapper.get('img');
    expect(image.attributes('src')).toMatch(/\/thumbnail$/);
    await image.trigger('error');
    expect(image.attributes('src')).toMatch(/\/content$/);
    expect(wrapper.emitted('failed')).toBeUndefined();
    await image.trigger('error');
    expect(wrapper.emitted('failed')).toHaveLength(1);

    await wrapper.setProps({ image: mediaImage(Org, 'other') });
    expect(image.attributes('src')).toBe(mediaImage(Org, 'other').thumbnail);
  });
});

describe('a catalogue’s cover', () => {
  const summary = (cover?: Partial<DesignCover>): unknown => ({
    id: 'design',
    organizationId: Org,
    kind: 'catalogue',
    title: 'Spring',
    locale: 'en',
    revision: 1,
    archived: false,
    createdAtUtc: '2026-10-01T00:00:00Z',
    updatedAtUtc: '2026-10-01T00:00:00Z',
    ...(cover ? { cover } : {}),
  });
  /** Draws a card from what the API sends, which leaves out the members it does not have. */
  const cover = (sent?: Partial<DesignCover>) => {
    const decoded = designListDecoder([summary(sent)]);
    if (!decoded.ok) throw new Error('The summary was refused.');
    return mount(CatalogueCover, { props: { design: decoded.value[0] as DesignSummary } });
  };

  it('is its photo on the background of its first page, without reading the design', () => {
    const wrapper = cover({ background: '#302b25', brandId: brand, imageSha256: hash });
    expect(wrapper.get('img').attributes('src')).toBe(commerceImage(Org, brand, hash).thumbnail);
    expect(wrapper.get('.catalogue-cover').attributes('style')).toContain('rgb(48, 43, 37)');
  });

  it('is its name, in letters that read on that background, where there is no photo', async () => {
    const dark = cover({ background: '#302b25' });
    expect(dark.find('img').exists()).toBe(false);
    expect(dark.text()).toContain('Spring');
    expect(dark.get<HTMLElement>('.catalogue-cover').element.style.color).toBe('rgb(250, 250, 250)');
    expect(cover().get('.catalogue-cover').attributes('style')).toBeUndefined();

    const broken = cover({ background: '#f6f0e5', brandId: brand, imageSha256: hash });
    await broken.get('img').trigger('error');
    await broken.get('img').trigger('error');
    expect(broken.find('img').exists()).toBe(false);
    expect(broken.text()).toContain('Spring');
  });

  it('is refused when it is not one', () => {
    expect(designListDecoder([summary({ background: 7 as never })]).ok).toBe(false);
  });
});

describe('the media library', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows small versions, never the originals', async () => {
    const asset = {
      id: 'photo',
      organizationId: Org,
      fileName: 'ikat.png',
      contentType: 'image/png',
      byteLength: 7,
      sha256: hash,
      provenance: 'Photograph by Ocharo',
      createdAtUtc: '2026-12-01T00:00:00Z',
    };
    const desk = await openDesk(`/organizations/${Org}/media`, ({ path }) =>
      path.endsWith('/media') ? Response.json({ data: [asset] }) : undefined,
    );
    await vi.waitFor(() => expect(desk.wrapper.find('article img').exists()).toBe(true));
    expect(desk.wrapper.get('article img').attributes('src')).toBe(mediaImage(Org, 'photo').thumbnail);
    desk.close();
  });
});
