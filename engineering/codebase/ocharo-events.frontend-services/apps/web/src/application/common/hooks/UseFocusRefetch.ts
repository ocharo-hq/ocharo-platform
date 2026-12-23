import { onScopeDispose } from 'vue';

/** The least time between two reads the tab's return asks for, in ms. */
export const focusRefetchInterval = 60_000;

/** Calls `refetch` when the tab is returned to, at most once per `focusRefetchInterval`; opening the page counts. */
export function useFocusRefetch(refetch: () => void): void {
  let readAt = Date.now();
  function onReturn(): void {
    if (document.visibilityState === 'hidden' || Date.now() - readAt < focusRefetchInterval) return;
    readAt = Date.now();
    refetch();
  }
  window.addEventListener('focus', onReturn);
  document.addEventListener('visibilitychange', onReturn);
  onScopeDispose(() => {
    window.removeEventListener('focus', onReturn);
    document.removeEventListener('visibilitychange', onReturn);
  });
}
