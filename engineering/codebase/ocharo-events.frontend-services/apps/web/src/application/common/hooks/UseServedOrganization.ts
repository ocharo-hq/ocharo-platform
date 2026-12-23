import { computed } from 'vue';
import { useRoute } from 'vue-router';

import { useIdentitySession } from '@/application/common/hooks/UseIdentitySession';

/** Manages whether the open address names the session's own organization, for a person who may read its events. */
export function useServedOrganization() {
  const route = useRoute();
  const { organization, canRead, canEdit, canAdmin, person } = useIdentitySession();
  /** The session organization's id, lower-cased; `null` for a person acting in none. */
  const organizationId = computed(() => organization.value?.id.toLowerCase() ?? null);
  const served = computed(
    () =>
      organizationId.value !== null &&
      organizationId.value === String(route.params.organizationId).toLowerCase() &&
      canRead.value,
  );
  return { organization, organizationId, served, canRead, canEdit, canAdmin, person };
}
