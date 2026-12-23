/// <reference types="node" />
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { VideoExtensions } from '../src/domain/trends/extensions/VideoExtensions';
import { card, mountTrends } from './helpers/TrendsApp';
import { serveTrends, video } from './helpers/TrendsServer';

const zone = process.env.TZ;
beforeAll(() => {
  process.env.TZ = 'America/New_York';
});
afterAll(() => {
  process.env.TZ = zone;
});

describe('Publication dates west of UTC', () => {
  it('read the published day, in English', async () => {
    serveTrends({ videos: [video(1, { publishedAt: '2026-05-03' })] });

    await mountTrends('/review');

    expect(new Date('2026-05-03').getDate()).toBe(2);
    expect(card('v1').text()).toContain('Creator · Short · 3 May 2026');
  });

  it('are left out when there is none to read', () => {
    expect(VideoExtensions.byline(video(1, { publishedAt: 'soon', format: 'video' }))).toBe('Creator · Video');
    expect(VideoExtensions.publishedLabel(null)).toBeNull();
  });
});
