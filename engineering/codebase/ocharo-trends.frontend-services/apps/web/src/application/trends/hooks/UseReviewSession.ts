import { computed } from 'vue';
import { useBffAuth } from '@wod-sdk-beta/fe/auth';

import { identityStrategy } from '../../../integration/trends/TrendsApi';
import { useReviewBoard } from '../stores/ReviewBoardStore';

/** Manages the Ocharo session as the frame and the review page read it. */
export function useReviewSession() {
  const auth = useBffAuth();
  const board = useReviewBoard();
  return {
    signedIn: computed(() => auth.isAuthenticated),
    person: computed(() => auth.person),
    signInHref: identityStrategy.signInUrl('/review'),
    /** Drops the review board before leaving, so nothing of this person stays behind. */
    signOut: () => {
      board.clear();
      return auth.signOut();
    },
    /** Reads the session again, as after signing in from another tab. */
    reconnect: () => auth.refresh(),
  };
}
