import { ReviewStatus, type TrendVideo, type VideoFormat } from '../Trends';

/** @internal A publication day reads the same in every zone, in the interface's English. */
const PublishedDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });

/** Extends source videos for the review board. */
export const VideoExtensions = {
  /** Formats a publication date as `3 May 2026`; `null` without a readable date. */
  publishedLabel(publishedAt: string | null | undefined): string | null {
    const date = new Date(publishedAt ?? '');
    return Number.isNaN(date.getTime()) ? null : PublishedDate.format(date);
  },

  /** Joins the creator, the format and the publication day. */
  byline(video: TrendVideo): string {
    return [video.creator, video.format === 'short' ? 'Short' : 'Video', this.publishedLabel(video.publishedAt)]
      .filter(Boolean)
      .join(' · ');
  },

  /** Keeps the videos of `status` and `format` whose title, creator, note or tag holds `query`. */
  filter(
    videos: readonly TrendVideo[],
    { query, status, format }: { query: string; status: ReviewStatus | ''; format: VideoFormat | '' },
  ): TrendVideo[] {
    const needle = query.trim().toLocaleLowerCase();
    return videos.filter(
      (video) =>
        (!status || video.status === status) &&
        (!format || video.format === format) &&
        [video.title, video.creator, video.note, ...(video.tags ?? [])].some((text) =>
          text.toLocaleLowerCase().includes(needle),
        ),
    );
  },

  /** Counts the videos at each review status. */
  countByStatus(videos: readonly TrendVideo[]): Record<ReviewStatus, number> {
    return Object.fromEntries(
      ReviewStatus.map((status) => [status, videos.filter((video) => video.status === status).length]),
    ) as Record<ReviewStatus, number>;
  },
} as const;
