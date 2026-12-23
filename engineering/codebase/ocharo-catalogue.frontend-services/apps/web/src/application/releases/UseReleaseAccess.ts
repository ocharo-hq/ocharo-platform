import { computed, readonly, shallowRef, watch } from 'vue';
import { useIdentitySession } from '../common/UseIdentitySession';
import { useUiLocale } from '../shared/UseUiLocale';

/** Provides access to whether this session may publish products, and why it cannot now. */
export function useReleaseAccess() {
  const { t } = useUiLocale();
  const { isAuthenticated, canEdit, canApprove } = useIdentitySession();
  const isOffered = shallowRef(canApprove.value);
  watch(canApprove, (can) => {
    if (can) isOffered.value = true;
  });

  return {
    /** Why products cannot be published now; empty when they can. */
    publishBlock: computed(() => {
      if (canApprove.value) return '';
      if (!isAuthenticated.value) return t('You are signed out. Sign in again to publish products.');
      return canEdit.value
        ? t('Your account can edit products, not publish them. An owner of the organization publishes what you saved.')
        : t('Your account can only view the catalogue. An owner of the organization publishes products.');
    }),
    /** Whether the page could publish since it opened: a session that ends blocks its forms and keeps their text. */
    isOffered: readonly(isOffered),
  };
}
