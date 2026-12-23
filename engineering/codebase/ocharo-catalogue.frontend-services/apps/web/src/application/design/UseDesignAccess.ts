import { computed } from 'vue';

import { useIdentitySession } from '../common/UseIdentitySession';
import { useUiLocale } from '../shared/UseUiLocale';

/** Provides access to why this session cannot change or publish a catalogue; both are empty when it can. */
export function useDesignAccess() {
  const { t } = useUiLocale();
  const { isAuthenticated, canEdit, canApprove } = useIdentitySession();

  return {
    editBlock: computed(() => {
      if (canEdit.value) return '';
      return isAuthenticated.value
        ? t('Your account can view this catalogue, not change it.')
        : t('You are signed out. Sign in again to change this catalogue.');
    }),
    approveBlock: computed(() => {
      if (canApprove.value) return '';
      return isAuthenticated.value
        ? t('Your account cannot publish catalogues.')
        : t('You are signed out. Sign in again to publish catalogues.');
    }),
  };
}
