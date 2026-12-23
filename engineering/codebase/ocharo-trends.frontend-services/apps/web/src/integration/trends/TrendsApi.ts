import { BffSessionExtensions, createAuthBridge, createBffStrategy } from '@wod-sdk-beta/fe/auth';
import { ApiFailureFactory, createApiClient, type ApiDecoder, type ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import {
  GuideKind,
  ReviewStatus,
  VideoFormat,
  type Guide,
  type GuideExample,
  type GuideFrame,
  type Reviewer,
  type TrendVideo,
  type VideoReviewSave,
} from '../../domain/trends/Trends';

export const identityStrategy = createBffStrategy();
export const identityBridge = createAuthBridge({ getIdentity: BffSessionExtensions.identity });
const api = createApiClient({ retry: false });
const review = createApiClient({
  retry: false,
  scope: identityBridge.scope,
  onUnauthorized: identityBridge.onUnauthorized,
  antiforgery: identityStrategy.antiforgery,
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === 'https:' && !url.username && !url.password;
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isReviewer(value: unknown): value is Reviewer {
  return (
    isRecord(value) && typeof value.subject === 'string' && (value.name === null || typeof value.name === 'string')
  );
}

function isVideo(value: unknown): value is TrendVideo {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.creator === 'string' &&
    isHttpsUrl(value.url) &&
    typeof value.note === 'string' &&
    VideoFormat.some((format) => format === value.format) &&
    ReviewStatus.some((status) => status === value.status) &&
    (value.publishedAt == null || typeof value.publishedAt === 'string') &&
    (value.tags == null || isStringList(value.tags)) &&
    // Both are always sent: a video read without its version could not be saved.
    (value.updatedAt === null || typeof value.updatedAt === 'string') &&
    (value.reviewer === null || isReviewer(value.reviewer))
  );
}

function isExample(value: unknown): value is GuideExample {
  return (
    isRecord(value) &&
    typeof value.title === 'string' &&
    isHttpsUrl(value.url) &&
    (value.startSeconds == null || (typeof value.startSeconds === 'number' && value.startSeconds >= 0))
  );
}

function isFrame(value: unknown): value is GuideFrame {
  return (
    isRecord(value) &&
    typeof value.caption === 'string' &&
    typeof value.image === 'string' &&
    /^[a-z0-9-]+\/[a-z0-9-]+\.(png|jpg|webp)$/.test(value.image)
  );
}

function isGuide(value: unknown): value is Guide {
  return (
    isRecord(value) &&
    typeof value.slug === 'string' &&
    typeof value.title === 'string' &&
    typeof value.summary === 'string' &&
    GuideKind.some((kind) => kind === value.kind) &&
    isStringList(value.steps) &&
    Array.isArray(value.examples) &&
    value.examples.every(isExample) &&
    Array.isArray(value.storyboard) &&
    value.storyboard.every(isFrame)
  );
}

function decode<T>(isValid: (value: unknown) => value is T): ApiDecoder<T> {
  return (value) =>
    isValid(value) ? ResultExtensions.ok(value) : ResultExtensions.fail(ApiFailureFactory.create('protocol'));
}

function list<T>(check: (value: unknown) => value is T): ApiDecoder<T[]> {
  return decode((value): value is T[] => Array.isArray(value) && value.every(check));
}

/** URL of a storyboard frame served by the public API. */
export function storyboardImageUrl(frame: GuideFrame) {
  return `/api/trends/public/storyboards/${frame.image}`;
}

/** The stored video a save over an older version is refused with. */
export function staleVideo(failure: ApiFailure): TrendVideo | undefined {
  const current = failure.status === 409 ? failure.problem?.current : undefined;
  return isVideo(current) ? current : undefined;
}

export const trendsApi = {
  /** `GET /api/trends/public/guides`. */
  listGuides: (signal?: AbortSignal) =>
    api.get('/api/trends/public/guides', { signal, unwrap: false, decode: list(isGuide) }),
  /** `GET /api/trends/review/videos`. */
  listVideos: (signal?: AbortSignal) =>
    review.get('/api/trends/review/videos', { signal, unwrap: false, decode: list(isVideo) }),
  /** `PUT /api/trends/review/videos/{id}`. */
  saveReview: (id: string, body: VideoReviewSave) =>
    review.put(`/api/trends/review/videos/${encodeURIComponent(id)}`, {
      body,
      unwrap: false,
      decode: decode(isVideo),
    }),
};
