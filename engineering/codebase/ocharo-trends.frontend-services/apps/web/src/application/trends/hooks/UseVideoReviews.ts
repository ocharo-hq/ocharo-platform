import { computed, onScopeDispose, shallowRef, watch, watchEffect } from 'vue';
import { BffSessionExtensions, useBffAuth } from '@wod-sdk-beta/fe/auth';
import type { ApiFailure } from '@wod-sdk-beta/fe/foundation/http';

import { ReviewExtensions } from '../../../domain/trends/extensions/ReviewExtensions';
import type { ReviewDraft, TrendVideo, VideoReview } from '../../../domain/trends/Trends';
import { staleVideo, trendsApi } from '../../../integration/trends/TrendsApi';
import { notifyError, notifySuccess } from '../../common/UseFeedback';
import { useReviewBoard } from '../stores/ReviewBoardStore';

/** Defines what the board shows. */
export const BoardState = {
  Loading: 'loading',
  Ready: 'ready',
  SignedOut: 'signedOut',
  Forbidden: 'forbidden',
  Unavailable: 'unavailable',
} as const;
export type BoardState = (typeof BoardState)[keyof typeof BoardState];

/** Defines how a save ended: written, left as a draft by the person, or refused. */
export type SaveOutcome = 'saved' | 'kept' | 'failed';

/** Manages the review board's videos, drafts and saves; described in the workspace doc, § Saving a review. */
export function useVideoReviews() {
  const auth = useBffAuth();
  const board = useReviewBoard();
  const request = new AbortController();
  onScopeDispose(() => request.abort());

  const identity = computed(() =>
    auth.isPending ? undefined : auth.user ? BffSessionExtensions.identity(auth.user) : null,
  );
  const outcome = shallowRef<BoardState>(BoardState.Loading);
  const refreshing = shallowRef(false);
  let reads = 0;

  const videos = computed(() => board.videos.value);
  const state = computed<BoardState>(() => (videos.value.length ? BoardState.Ready : outcome.value));

  async function load(): Promise<void> {
    const read = ++reads;
    const writes = board.writes.value;
    refreshing.value = true;
    const result = await trendsApi.listVideos(request.signal);
    if (read !== reads || request.signal.aborted) return;
    // What a save answered meanwhile may be missing from this answer.
    if (writes !== board.writes.value) return load();
    refreshing.value = false;
    if (result.ok) {
      board.videos.value = result.value;
      outcome.value = BoardState.Ready;
      return;
    }
    // A session that ended mid-read is read again by the session watch.
    if (result.failure.type === 'cancelled') return;
    if (result.failure.status === 401) outcome.value = BoardState.SignedOut;
    else if (result.failure.status === 403) deny();
    else {
      outcome.value = BoardState.Unavailable;
      notifyError(
        result.failure.status === 503
          ? 'Video review is unavailable. Ocharo Identity and the review database must be connected.'
          : 'Could not load the review board.',
      );
    }
  }

  /** Drops everything on the board, which this account may not see. */
  function deny() {
    board.clear();
    outcome.value = BoardState.Forbidden;
    notifyError('Your account does not have access to the review board.');
  }

  watch(
    identity,
    (current) => {
      if (current === undefined) return;
      // A session that ended keeps the cards and drafts; the page offers sign-in above them.
      if (current === null && videos.value.length) return;
      if (current !== null) board.claim(current);
      if (!videos.value.length) outcome.value = BoardState.Loading;
      void load();
    },
    { immediate: true },
  );
  watchEffect(() => {
    if (auth.isAuthenticated) board.editable.value = auth.hasPermission('trends:edit');
  });

  /** Puts the video a save answered with on the board. */
  function replace(video: TrendVideo) {
    board.videos.value = board.videos.value.map((current) => (current.id === video.id ? video : current));
    board.writes.value += 1;
  }

  const find = (id: string) => videos.value.find((current) => current.id === id);

  function keep(id: string, draft: ReviewDraft | undefined) {
    if (draft) board.drafts.set(id, draft);
    else board.drafts.delete(id);
  }

  function edit(id: string, patch: Partial<VideoReview>) {
    const video = find(id);
    if (video) keep(id, ReviewExtensions.edit(video, board.drafts.get(id), patch));
  }

  /** Drops the typed note, so the card shows the saved one. */
  function takeSavedNote(id: string) {
    const video = find(id);
    const status = board.drafts.get(id)?.status;
    if (video) keep(id, ReviewExtensions.edit(video, undefined, { status }));
  }

  /** A session that ended raises no error toast: the notice above the cards says what to do. */
  function refuse(failure: ApiFailure): SaveOutcome {
    if (failure.type === 'cancelled' || failure.status === 401) return 'failed';
    if (failure.status === 403) {
      notifyError('Your account does not have permission to save reviews.');
      // The same answer meets a person who lost the board, which only a read tells apart.
      void load();
    } else if (failure.status === 404) notifyError('This video is no longer on the review board.');
    else notifyError('Could not save the review. Try again.');
    return 'failed';
  }

  /** Writes the draft over the version last read; `confirm` is asked before it replaces a newer saved note. */
  async function save(id: string, confirm: (saved: TrendVideo) => Promise<boolean>): Promise<SaveOutcome> {
    const draft = board.drafts.get(id);
    let saved = find(id);
    if (!draft || !saved || board.saving.has(id)) return 'kept';
    board.saving.add(id);
    try {
      for (;;) {
        // The board may have been dropped while a write was out: then nothing is asked about or written.
        if (board.drafts.get(id) !== draft) return 'kept';
        if (ReviewExtensions.overwritesNote(saved, draft) && !(await confirm(saved))) return 'kept';
        const written = await trendsApi.saveReview(id, {
          ...ReviewExtensions.merge(saved, draft),
          updatedAt: saved.updatedAt,
        });
        if (written.ok) {
          replace(written.value);
          board.drafts.delete(id);
          notifySuccess(
            ReviewExtensions.keepsNewerNote(saved, draft) ? 'Review saved. A newer note was kept.' : 'Review saved.',
          );
          return 'saved';
        }
        const current = staleVideo(written.failure);
        // A version that did not move cannot be why the write was refused, so it is not repeated.
        if (!current || current.updatedAt === saved.updatedAt) return refuse(written.failure);
        replace(current);
        saved = current;
      }
    } finally {
      board.saving.delete(id);
    }
  }

  return {
    videos,
    state,
    refreshing,
    drafts: board.drafts,
    saving: board.saving,
    cleared: board.cleared,
    canEdit: computed(() => (auth.isAuthenticated ? auth.hasPermission('trends:edit') : board.editable.value)),
    /** True while loaded cards wait for a session. */
    needsSignIn: computed(() => !auth.isAuthenticated && videos.value.length > 0),
    load,
    edit,
    takeSavedNote,
    save,
  };
}
