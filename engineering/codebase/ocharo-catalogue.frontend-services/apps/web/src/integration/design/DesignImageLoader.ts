import { pLimit } from '@wod-sdk-beta/fe/foundation/async';
import { ApiFailureCode, ApiFailureFactory, type ApiClient, type ApiFailure } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions, type Result } from '@wod-sdk-beta/fe/foundation/results';

import { isSafeDesignSource, type DesignPage } from '../../domain/design/EditorModels';
import { catalogueHttp } from '../common/IdentitySession';
import { withDeadline } from './RequestDeadline';

/** Defines the image loads of one job: each source is read once, a few at a time, until the job is cancelled. */
export interface DesignImageLoader {
  /** Loads one image; a repeated source answers the same load. */
  readonly load: (src: string) => Promise<HTMLImageElement>;
  /** Starts every visible image of the pages, so drawing and checking them wait less. */
  readonly preload: (pages: ReadonlyArray<DesignPage>) => void;
}

/** How long an export waits for one image before calling it unavailable (ms). */
export const DesignImageTimeoutMs = 30_000;
/** How many images one job downloads and decodes at once. */
export const ParallelImageLoads = 5;

/** The image types an export draws; anything else in a design is refused. */
const DesignImageTypeRegex = /^image\/(png|jpeg|svg\+xml|webp)/;
const StoredMediaRegex = /^(\/api\/catalogue\/media\/[a-f0-9]{64})(?:\/preview)?$/;

/** Reads an image's bytes from this origin; stored media answers a redirect everywhere but at `/content`. */
export async function fetchDesignImage(
  src: string,
  signal?: AbortSignal,
  client: ApiClient = catalogueHttp,
): Promise<Result<Blob, ApiFailure>> {
  if (!isSafeDesignSource(src)) return ResultExtensions.fail(ApiFailureFactory.create(ApiFailureCode.Validation));
  const image = await client.get(src.replace(StoredMediaRegex, '$1/content'), {
    signal: withDeadline(DesignImageTimeoutMs, signal),
    response: 'blob',
  });
  if (!image.ok || DesignImageTypeRegex.test(image.value.type)) return image;
  return ResultExtensions.fail(ApiFailureFactory.create(ApiFailureCode.Protocol));
}

/** Decodes a design image for the canvas; a refused, unsupported or unavailable one throws its interface copy. */
export async function loadDesignImage(src: string, signal?: AbortSignal): Promise<HTMLImageElement> {
  const read = await fetchDesignImage(src, signal);
  signal?.throwIfAborted();
  if (!read.ok) {
    if (read.failure.code === ApiFailureCode.Validation) throw new Error('This image source cannot be exported.');
    if (read.failure.code === ApiFailureCode.Protocol) throw new Error('Unsupported image in design.');
    throw new Error('An image is unavailable. Refresh the product library and retry the export.');
  }
  const url = URL.createObjectURL(read.value);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Creates one job's loader over `read`; an aborted signal stops the loads still waiting and running. */
export function createDesignImageLoader(
  signal?: AbortSignal,
  read: typeof loadDesignImage = loadDesignImage,
): DesignImageLoader {
  const limiter = pLimit(ParallelImageLoads);
  const images = new Map<string, Promise<HTMLImageElement>>();

  function load(src: string): Promise<HTMLImageElement> {
    const started = images.get(src);
    if (started) return started;
    const image = limiter.run(() => {
      signal?.throwIfAborted();
      return read(src, signal);
    });
    // A preloaded image can fail before anything waits for it; whoever does still sees the failure.
    image.catch(() => undefined);
    images.set(src, image);
    return image;
  }

  return {
    load,
    preload(pages) {
      for (const page of pages)
        for (const element of page.elements)
          if (element.type === 'image' && element.src && element.opacity !== 0) void load(element.src);
    },
  };
}
