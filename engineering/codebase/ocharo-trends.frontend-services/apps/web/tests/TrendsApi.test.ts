import { afterEach, describe, expect, it, vi } from 'vitest';

import { trendsApi } from '../src/integration/trends/TrendsApi';
import { guide, video } from './helpers/TrendsServer';

afterEach(() => vi.unstubAllGlobals());

/** Answers every request with `body`. */
function answer(body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(body)),
  );
}

describe('Video decoder', () => {
  it('takes a video with and without its optional members', async () => {
    const full = video(1, {
      publishedAt: '2026-05-03',
      tags: ['spin'],
      format: 'video',
      status: 'useful',
      updatedAt: '2026-01-02T03:04:05.678+00:00',
      reviewer: { subject: 'sam-sub', name: 'Sam' },
    });
    answer([full, video(2, { publishedAt: null, tags: null, reviewer: { subject: 'x', name: null } })]);

    const result = await trendsApi.listVideos();

    expect(result.ok && result.value[0]).toEqual(full);
    expect(result.ok && result.value).toHaveLength(2);
  });

  it.each([
    ['an insecure link', { url: 'http://example.com/v' }],
    ['a link with credentials', { url: 'https://user:secret@example.com/v' }],
    ['a link that is not an address', { url: 'v' }],
    ['an unknown status', { status: 'liked' }],
    ['an unknown format', { format: 'reel' }],
    ['a note that is not text', { note: null }],
    ['a tag that is not text', { tags: [1] }],
    ['a date that is not text', { publishedAt: 1 }],
    ['no version, which a save must send back', { updatedAt: undefined }],
    ['a version that is not text', { updatedAt: 1 }],
    ['no reviewer member', { reviewer: undefined }],
    ['a reviewer without a subject', { reviewer: { name: null } }],
    ['a reviewer name that is not text', { reviewer: { subject: 's', name: 1 } }],
  ])('refuses %s', async (_name, patch) => {
    answer([{ ...video(1), ...patch }]);

    const result = await trendsApi.listVideos();

    expect(!result.ok && result.failure.code).toBe('protocol');
  });

  it('refuses a body that is not a list', async () => {
    answer({ videos: [] });

    expect((await trendsApi.listVideos()).ok).toBe(false);
  });
});

describe('Guide decoder', () => {
  it('takes a published guide', async () => {
    answer([guide('spin')]);

    const result = await trendsApi.listGuides();

    expect(result.ok && result.value).toEqual([guide('spin')]);
  });

  it.each([
    ['an unknown kind', { kind: 'tutorial' }],
    ['a step that is not text', { steps: [1] }],
    ['an insecure example', { examples: [{ title: 'x', url: 'http://example.com' }] }],
    ['a start before the video', { examples: [{ title: 'x', url: 'https://example.com', startSeconds: -1 }] }],
    ['a frame outside its folder', { storyboard: [{ image: '../secret.png', caption: 'x' }] }],
    ['a frame of another type', { storyboard: [{ image: 'spin/frame.svg', caption: 'x' }] }],
    ['no storyboard', { storyboard: null }],
  ])('refuses %s', async (_name, patch) => {
    answer([{ ...guide('spin'), ...patch }]);

    const result = await trendsApi.listGuides();

    expect(!result.ok && result.failure.code).toBe('protocol');
  });
});
