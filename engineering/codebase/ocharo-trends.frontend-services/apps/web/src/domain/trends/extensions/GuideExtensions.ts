import type { Guide, GuideExample, GuideKind } from '../Trends';

/** @internal The hosts whose links take a start time. */
const YouTubeHosts = ['www.youtube.com', 'youtu.be'];

/** Extends guides with the search and the links their pages show. */
export const GuideExtensions = {
  /** Keeps the guides of `kind` whose title or summary holds `query`. */
  filter(guides: readonly Guide[], query: string, kind: GuideKind | ''): Guide[] {
    const needle = query.trim().toLocaleLowerCase();
    return guides.filter(
      (guide) =>
        (!kind || guide.kind === kind) && `${guide.title} ${guide.summary}`.toLocaleLowerCase().includes(needle),
    );
  },

  /** Builds the example's link, starting a YouTube video at its moment. */
  exampleLink(example: GuideExample): string {
    const link = new URL(example.url);
    if (example.startSeconds != null && YouTubeHosts.includes(link.hostname)) {
      // A short's own page ignores the start time, so it opens as a watch page.
      const short = link.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]{11})$/);
      if (short?.[1]) {
        link.pathname = '/watch';
        link.searchParams.set('v', short[1]);
      }
      link.searchParams.set('t', `${example.startSeconds}s`);
    }
    return link.href;
  },

  /** Formats seconds as `m:ss`. */
  timeLabel(seconds: number): string {
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  },
} as const;
