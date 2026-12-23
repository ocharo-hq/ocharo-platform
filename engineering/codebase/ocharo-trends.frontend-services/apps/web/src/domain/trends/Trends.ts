/** Defines where a video stands on the review board. */
export const ReviewStatus = ['unreviewed', 'useful', 'skipped'] as const;
export type ReviewStatus = (typeof ReviewStatus)[number];

/** Maps each review status to its label. */
export const ReviewStatusLabels: Record<ReviewStatus, string> = {
  unreviewed: 'Unreviewed',
  useful: 'Useful',
  skipped: 'Skipped',
};

/** Defines the shape of a source video. */
export const VideoFormat = ['short', 'video'] as const;
export type VideoFormat = (typeof VideoFormat)[number];

/** Maps each video format to the label of its filter option. */
export const VideoFormatLabels: Record<VideoFormat, string> = { short: 'Shorts', video: 'Regular videos' };

/** Defines what a guide teaches. */
export const GuideKind = ['trend', 'transition'] as const;
export type GuideKind = (typeof GuideKind)[number];

/** Maps each guide kind to the label of its filter option. */
export const GuideKindLabels: Record<GuideKind, string> = { trend: 'Trends', transition: 'Transitions' };

/** The longest note the API accepts. */
export const NoteMaxLength = 4000;

/** Represents the saved decision on a video. */
export interface VideoReview {
  status: ReviewStatus;
  note: string;
}

/** Represents a review save: the review and the version it was made over. */
export interface VideoReviewSave extends VideoReview {
  /** `updatedAt` of the video last read; `null` while never reviewed. */
  updatedAt: string | null;
}

/** Represents the person who last saved a review. */
export interface Reviewer {
  subject: string;
  name: string | null;
}

/** Represents the fields of a review the person changed and has not saved. */
export interface ReviewDraft {
  readonly status?: ReviewStatus;
  readonly note?: string;
  /** The saved note the edit started from. */
  readonly noteBase: string;
}

/** Represents a source video with its review. */
export interface TrendVideo extends VideoReview {
  id: string;
  title: string;
  url: string;
  creator: string;
  format: VideoFormat;
  publishedAt?: string | null;
  tags?: string[] | null;
  /** The version of the saved review; `null` while never reviewed. */
  updatedAt: string | null;
  reviewer: Reviewer | null;
}

/** Represents an example video of a guide. */
export interface GuideExample {
  title: string;
  url: string;
  startSeconds?: number | null;
}

/** Represents one storyboard frame of a guide. */
export interface GuideFrame {
  /** Path under the storyboard folder, as `{guide-slug}/{file}`. */
  image: string;
  caption: string;
}

/** Represents a published guide. */
export interface Guide {
  slug: string;
  title: string;
  kind: GuideKind;
  summary: string;
  steps: string[];
  examples: GuideExample[];
  storyboard: GuideFrame[];
}
