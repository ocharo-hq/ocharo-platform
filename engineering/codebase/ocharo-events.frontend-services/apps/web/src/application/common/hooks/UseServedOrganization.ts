import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { BffSessionExtensions, useBffAuth } from '@wod-sdk-beta/fe/auth';

import { EventsPermission, lastSignedInUser } from '@/integration/common/IdentitySession';

/** Manages whether the open address names the session's own organization, for a person who may read its events. */
export function useServedOrganization() {
  const route = useRoute();
  const auth = useBffAuth();
  /** The session's user, else the one last signed in here: an ended session keeps its page. */
  const user = computed(() => auth.user ?? lastSignedInUser());
  /** Whether that user's session has ended. */
  const isEnded = computed(() => auth.user === null && user.value !== null);
  const can = (permission: string) => BffSessionExtensions.hasPermission(user.value, permission);
  const organization = computed(() => user.value?.organization ?? null);
  const person = computed(() => user.value?.person ?? null);
  const canRead = computed(() => can(EventsPermission.Read));
  const canEdit = computed(() => can(EventsPermission.Track));
  const canAdmin = computed(() => can(EventsPermission.Admin));
  /** The session organization's id, lower-cased; `null` for a person acting in none. */
  const organizationId = computed(() => organization.value?.id.toLowerCase() ?? null);
  const served = computed(
    () =>
      organizationId.value !== null &&
      organizationId.value === String(route.params.organizationId).toLowerCase() &&
      canRead.value,
  );
  return { organization, organizationId, served, canRead, canEdit, canAdmin, person, isEnded };
}
