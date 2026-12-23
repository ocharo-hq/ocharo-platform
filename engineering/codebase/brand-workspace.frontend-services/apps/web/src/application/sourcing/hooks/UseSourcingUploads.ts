import { computed, onScopeDispose, shallowRef } from 'vue';

import { ApiError } from '@wod-sdk-beta/fe/foundation/http';
import {
  UploadStatus as QueueStatus,
  useUploadQueue,
  type UploadItem as QueuedUpload,
  type UploadTransport,
} from '@wod-sdk-beta/fe/foundation/uploads';

import {
  sourcingLimits,
  uploadRejection,
  type MediaCapture,
  type SourcingUploadResult,
} from '@/domain/sourcing/models/Sourcing';

import { failureDetail, failureMessage } from '../../common/hooks/UseAccess';
import type { SourcingControls } from './UseSourcing';

export type UploadStatus = 'queued' | 'uploading' | 'added' | 'duplicate' | 'failed';
export interface UploadItem {
  key: string;
  name: string;
  size: number;
  status: UploadStatus;
  /** An English interface phrase, translated by the view. */
  message: string | null;
  /** A bounded server explanation for a rejected file, shown verbatim. */
  detail: string | null;
  nearDuplicates: number;
  mediaId: string | null;
  /** The share of the bytes sent, from 0 to 1. */
  progress: number;
  /** A failed upload that sending the same bytes again can fix. */
  canRetry: boolean;
}
export interface UploadTarget {
  supplierId: string | null;
  capture: MediaCapture;
}
export interface PickerRejection {
  file: File;
  reason: string;
}

/** @internal One listed file; `problem` marks a file refused here, which never reaches the queue. */
interface Entry {
  key: string;
  name: string;
  size: number;
  supplierId: string | null;
  problem: string | null;
}

/** @internal The API refuses these for the file itself, so sending it again cannot help. */
const RefusedFileStatuses: readonly number[] = [400, 413, 415];

/** @internal Words a failed upload so the server's reason shows once. */
function uploadFailure(error: Error | undefined): Pick<UploadItem, 'message' | 'detail' | 'canRetry'> {
  const failure = error instanceof ApiError ? error.failure : null;
  if (!failure) return { message: 'This file could not be uploaded.', detail: null, canRetry: true };
  const detail = failureDetail(failure);
  const canRetry = !RefusedFileStatuses.includes(failure.status);
  if (failure.status === 413) return { message: 'This file is larger than the limit for its type.', detail, canRetry };
  if (failure.status === 415) return { message: 'This file type is not accepted.', detail, canRetry };
  if (failure.status === 400)
    return { message: 'The file was rejected. Check its type and contents.', detail, canRetry };
  if (failure.code === 'timeout') return { message: 'The upload did not finish in time.', detail, canRetry };
  // `failureMessage` carries the server's reason itself, so it never sits above the same detail.
  return { message: detail ? 'This file could not be uploaded.' : failureMessage(failure), detail, canRetry };
}
/** @internal What to do with the formats phones and cameras save by themselves, in the API's words. */
const FormatAdvice: readonly (readonly [extension: RegExp, advice: string])[] = [
  [/\.hei[cf]$/i, 'HEIC images are not supported. Convert the photo to JPEG.'],
  [/\.avif$/i, 'AVIF images are not supported. Convert the image to JPEG, PNG or WebP.'],
  [/\.(mov|qt)$/i, 'QuickTime MOV videos are not supported. Convert the video to MP4.'],
];
function pickerReason({ file, reason }: PickerRejection): string {
  if (reason === 'type')
    return (
      FormatAdvice.find(([extension]) => extension.test(file.name))?.[1] ??
      'Only JPEG, PNG, WebP, PDF and MP4 files are accepted.'
    );
  if (reason === 'size') return 'This file is larger than the limit for its type.';
  return 'Too many files in one batch. Add the rest separately.';
}
/** @internal Projects one listed file and its queue state onto the row the view shows. */
function toItem(entry: Entry, upload: QueuedUpload<SourcingUploadResult> | undefined): UploadItem {
  const item: UploadItem = {
    key: entry.key,
    name: entry.name,
    size: entry.size,
    status: 'failed',
    message: entry.problem,
    detail: null,
    nearDuplicates: 0,
    mediaId: null,
    progress: 0,
    canRetry: false,
  };
  if (!upload) return item;
  if (upload.status === QueueStatus.Queued) return { ...item, status: 'queued' };
  if (upload.status === QueueStatus.Uploading) return { ...item, status: 'uploading', progress: upload.progress };
  if (upload.status !== QueueStatus.Succeeded) return { ...item, ...uploadFailure(upload.error) };
  const { media, duplicate, nearDuplicateIds } = upload.result!;
  const message = !duplicate
    ? null
    : media.supplierId === entry.supplierId
      ? 'Already here. Nothing new was stored.'
      : 'Already in Desk under another supplier or the inbox. Nothing new was stored.';
  return {
    ...item,
    status: duplicate ? 'duplicate' : 'added',
    message,
    mediaId: media.id,
    nearDuplicates: nearDuplicateIds.length,
  };
}

/** Uploads one request per file, at most three at a time, then refreshes the affected views once per batch. */
export function useSourcingUploads(sourcing: SourcingControls) {
  const entries = shallowRef<readonly Entry[]>([]);
  const targets = new WeakMap<File, UploadTarget>();
  let sequence = 0;
  let completed = 0;
  let disposed = false;
  // Registered before the queue's own cleanup, so clearing the queue on dispose starts no refresh.
  onScopeDispose(() => {
    disposed = true;
  });

  const transport: UploadTransport<SourcingUploadResult> = {
    async upload(file, { signal, onProgress }) {
      const result = await sourcing.uploadMedia(file, { ...targets.get(file)!, caption: '' }, signal, onProgress);
      if (!result.ok) throw new ApiError(result.failure);
      completed += 1;
      return result.value;
    },
  };
  // A failed file is sent again only when the user asks.
  const {
    queue,
    items: uploads,
    add,
    remove,
    retry,
  } = useUploadQueue<SourcingUploadResult>({ transport, concurrency: sourcingLimits.concurrentUploads, retry: false });
  const unsubscribe = queue.subscribe(() => {
    if (disposed || !completed || queue.state().isUploading) return;
    completed = 0;
    void sourcing.refreshMediaViews();
  });
  onScopeDispose(() => unsubscribe());

  const items = computed(() => {
    const byId = new Map(uploads.value.map((upload) => [upload.id, upload] as const));
    return entries.value.map((entry) => toItem(entry, byId.get(entry.key))).reverse();
  });
  const running = computed(() => items.value.some((item) => item.status === 'queued' || item.status === 'uploading'));

  function enqueue(accepted: readonly File[], rejected: readonly PickerRejection[], target: UploadTarget): void {
    const entry = (key: string, file: File, problem: string | null): Entry => ({
      key,
      name: file.name,
      size: file.size,
      supplierId: target.supplierId,
      problem,
    });
    const refuse = (file: File, problem: string) => entry(`refused-${++sequence}`, file, problem);
    const added = rejected.map((rejection) => refuse(rejection.file, pickerReason(rejection)));
    for (const file of accepted) {
      const problem = uploadRejection(file);
      if (problem) {
        added.push(refuse(file, problem));
        continue;
      }
      targets.set(file, { ...target });
      added.push(entry(add(file)[0]!, file, null));
    }
    entries.value = [...entries.value, ...added];
  }
  function clearFinished(): void {
    const unfinished = new Set(
      items.value.filter((item) => item.status === 'queued' || item.status === 'uploading').map((item) => item.key),
    );
    for (const entry of entries.value) if (!unfinished.has(entry.key)) remove(entry.key);
    entries.value = entries.value.filter((entry) => unfinished.has(entry.key));
  }
  return {
    /** The listed files, newest first. */
    get items() {
      return items.value;
    },
    running,
    enqueue,
    retry,
    clearFinished,
  };
}
export type SourcingUploads = ReturnType<typeof useSourcingUploads>;
