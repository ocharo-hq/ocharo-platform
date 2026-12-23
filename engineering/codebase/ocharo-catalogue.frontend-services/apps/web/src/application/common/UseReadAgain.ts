import { onMounted, onScopeDispose, watch } from 'vue';

import { useIdentitySession } from './UseIdentitySession';

/** Runs `read` each time the tab is shown again, and once a session that had ended is back. */
export function useReadAgain(read: () => unknown): void {
  const { isAuthenticated } = useIdentitySession();
  const readShown = () => {
    if (document.visibilityState === 'visible' && isAuthenticated.value) read();
  };
  onMounted(() => document.addEventListener('visibilitychange', readShown));
  onScopeDispose(() => document.removeEventListener('visibilitychange', readShown));
  watch(isAuthenticated, (isBack) => {
    if (isBack) read();
  });
}
