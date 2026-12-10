import { onScopeDispose, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { localIsoDate, type EventsClient } from '@wow-two-beta/fe-events/kit';

import {
  eventsApiPrefix,
  eventsPath,
  readEventsAddress,
  readEventsOrganizationId,
  workflowForPage,
  type EventsLocation,
} from '@/domain/events/Events';

import { createOcharoEventsClient } from '@/integration/events/EventsClient';

import type { EventsAccess } from './UseEventsAccess';

/**
 * The Events page's `fe-events` client over this app's mirror of WoW2 Events for the organization (OE07). It only reads
 * the workflow: a screen that asks for it (the event's tracking form) gets the stored one with Ocharo's labels filling
 * what it lacks and the current Favorites label (`workflowForPage`). The deploy writes the stored workflow
 * (`engineering/deployment/deployment.md`).
 */
export function createEventsPageClient(organizationId: string): EventsClient {
  const client = createOcharoEventsClient(eventsApiPrefix(organizationId));
  return {
    ...client,
    getWorkflow: async (signal) => {
      const stored = await client.getWorkflow(signal);
      return stored.ok ? { ...stored, value: workflowForPage(stored.value) } : stored;
    },
  };
}

/** Keeps the person's calendar day current across midnight and sleeping browser tabs, for deadlines and past events. */
export function useEventToday() {
  const today = ref(localIsoDate());
  let timer: ReturnType<typeof setTimeout>;
  function update(): void {
    clearTimeout(timer);
    const now = new Date();
    today.value = localIsoDate(now);
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    timer = setTimeout(update, Math.max(1, midnight.getTime() - now.getTime()));
  }
  update();
  window.addEventListener('focus', update);
  document.addEventListener('visibilitychange', update);
  onScopeDispose(() => {
    clearTimeout(timer);
    window.removeEventListener('focus', update);
    document.removeEventListener('visibilitychange', update);
  });
  return today;
}

/**
 * Moves between the feed and one event inside one document. The address keeps its query across the move, so the feed's
 * filters, which the address carries, are still there when the event is closed and the page, which stays mounted,
 * does not read an empty query as a clean filter.
 */
export function useEventsNavigation(access: EventsAccess, organizationId: () => string, initial: EventsLocation) {
  const current = shallowRef<EventsLocation>(initial);
  const route = useRoute();
  const router = useRouter();
  async function open(next: EventsLocation): Promise<boolean> {
    if (access.busy.value) return false;
    const path = eventsPath(organizationId(), next);
    if (route.path !== path && (await router.push({ path, query: route.query }))) return false;
    current.value = next;
    return true;
  }
  /* Back and forward arrive through the router, whose guard has already held a move while the session signs out. */
  watch(
    () => route.path,
    (path) => {
      const view = readEventsAddress(path);
      if (!view || readEventsOrganizationId(path)?.toLowerCase() !== organizationId().toLowerCase()) return;
      current.value = view;
    },
  );
  return { current, open };
}
