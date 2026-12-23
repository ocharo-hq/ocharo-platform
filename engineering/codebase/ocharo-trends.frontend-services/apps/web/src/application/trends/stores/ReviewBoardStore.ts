import { inject, provide, shallowReactive, shallowRef, type InjectionKey } from 'vue';

import type { ReviewDraft, TrendVideo } from '../../../domain/trends/Trends';

/** Creates the review board of one person: the loaded videos and what they have not saved yet. */
function createReviewBoardStore() {
  const videos = shallowRef<TrendVideo[]>([]);
  const drafts = shallowReactive(new Map<string, ReviewDraft>());
  const saving = shallowReactive(new Set<string>());
  const editable = shallowRef(false);
  const writes = shallowRef(0);
  const cleared = shallowRef(0);
  // Never forgotten: whoever claims the board next is compared with the last person who held it.
  let owner: string | null = null;

  function clear() {
    videos.value = [];
    drafts.clear();
    cleared.value += 1;
  }

  return {
    videos,
    drafts,
    saving,
    /** Whether the person could edit when their session was last read. */
    editable,
    /** Counts the videos a save answered with, so a read that started earlier is known to be stale. */
    writes,
    /** Counts the times everything on the board was dropped, so what was shown from it can close. */
    cleared,
    /** Gives the board to `identity`, dropping what another person or organization left on it. */
    claim(identity: string) {
      if (owner !== null && owner !== identity) clear();
      owner = identity;
    },
    clear,
  };
}

/** @internal The token the app root provides the board under. */
const ReviewBoardKey: InjectionKey<ReturnType<typeof createReviewBoardStore>> = Symbol('ReviewBoard');

/** Provides one review board to the app, so drafts outlive the review page. */
export function provideReviewBoard(): void {
  provide(ReviewBoardKey, createReviewBoardStore());
}

/** Provides access to the app's review board. */
export function useReviewBoard() {
  const board = inject(ReviewBoardKey);
  if (!board) throw new Error('The review board is provided by the app root.');
  return board;
}
