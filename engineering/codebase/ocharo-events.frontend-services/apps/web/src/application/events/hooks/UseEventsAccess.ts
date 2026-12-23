import { computed } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';

import { useIdentitySession } from '@/application/common/hooks/UseIdentitySession';

/** Manages what holds the page where it is: the session signing out. */
export function useEventsAccess() {
  const { signingOut } = useIdentitySession();
  const busy = computed(() => signingOut.value);

  /** Holds a router move while the session signs out. */
  onBeforeRouteLeave(() => !busy.value);
  return { busy };
}
export type EventsAccess = ReturnType<typeof useEventsAccess>;

/** The organization the events belong to and whether the person may read, and propose or track, in it. */
export interface EventsWorkspace {
  readonly organization: { readonly value: { readonly id: string; readonly name: string | null } | null };
  /** `events:read`: the session may use the saved filters. */
  readonly canRead: { readonly value: boolean };
  readonly canEdit: { readonly value: boolean };
  /** Whether the session has ended under the page, which stays open for the person to sign in again. */
  readonly isEnded?: { readonly value: boolean };
}
