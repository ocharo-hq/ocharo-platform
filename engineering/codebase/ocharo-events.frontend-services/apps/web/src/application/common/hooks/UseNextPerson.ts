import { computed, nextTick, onScopeDispose, shallowRef } from 'vue';
import { useRoute, useRouter, type RouteLocationNormalized } from 'vue-router';

import { isEventIdentifier } from '@/domain/common/EventsAddresses';
import { eventsSectionPath, readEventsSection } from '@/domain/common/EventsSections';
import { lastSignedInUser, onPersonChange } from '@/integration/common/IdentitySession';

/** The path the signed-in person gets for a place: the same one, or their own organization's where it names another. */
export function ownPath(place: Pick<RouteLocationNormalized, 'path' | 'params' | 'meta'>): string {
  const named = place.params.organizationId;
  const own = lastSignedInUser()?.organization?.id.toLowerCase();
  if (typeof named !== 'string' || !own || !isEventIdentifier(own) || named.toLowerCase() === own) return place.path;
  return eventsSectionPath(readEventsSection(place.meta) ?? 'feed', own);
}

/** Manages the open place as another person signs in: it goes, its address is cleared, then it is built anew. */
export function useNextPerson(forget: () => void) {
  const route = useRoute();
  const router = useRouter();
  /** The person changes seen here, and the one the open place was last built for. */
  const seen = shallowRef(0);
  const built = shallowRef(0);

  async function handOver(): Promise<void> {
    const change = ++seen.value;
    forget();
    // The last person's page goes first, so it never follows the address as their filters leave it.
    await nextTick();
    const path = ownPath(route);
    if (path !== route.path || Object.keys(route.query).length > 0) await router.replace({ path });
    built.value = change;
  }

  onScopeDispose(onPersonChange(() => void handOver()));
  return { placeShown: computed(() => built.value === seen.value) };
}
