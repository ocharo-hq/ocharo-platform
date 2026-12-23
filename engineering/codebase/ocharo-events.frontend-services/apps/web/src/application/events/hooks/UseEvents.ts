import { onScopeDispose, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ApiFailureFactory } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';
import type { TrackingQuery } from '@wod-sdk-beta/fe-events/contracts';
import { localIsoDate, toEventsFailure, type EventsClient } from '@wod-sdk-beta/fe-events/kit';

import {
  eventsPath,
  readEventsAddress,
  readEventsOrganizationId,
  type EventsLocation,
} from '@/domain/common/EventsAddresses';
import { workflowForPage } from '@/domain/common/OcharoWorkflow';
import { withoutHiddenStages } from '@/domain/events/builders/HiddenEvents';
import { eventsApiPrefix, eventsOriginState } from '@/domain/events/models/Events';

import { createOcharoEventsClient } from '@/integration/common/EventsClient';

import type { EventsAccess } from './UseEventsAccess';

/** Creates the page's `fe-events` client; the workflow it reads carries Ocharo's labels. */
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

/** The client of a Feed not shown yet: its facet counts answer cancelled, so no read is sent for them. */
export function withoutCounts(client: EventsClient): EventsClient {
  return {
    ...client,
    getTrackingFacets: async () => ResultExtensions.fail(toEventsFailure(ApiFailureFactory.create('cancelled'))),
  };
}

/** The Feed's client: hidden events are listed, matched and counted in the total once `filter` names their stage. */
export function withoutHiddenEvents(client: EventsClient, filter: () => TrackingQuery): EventsClient {
  return {
    ...client,
    listTracking: (catalog, query, signal) => client.listTracking(catalog, withoutHiddenStages(query), signal),
    getTrackingFacets: (catalog, query, signal) =>
      client.getTrackingFacets(catalog, withoutHiddenStages(query, filter()), signal),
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

/** Manages moves between the Feed and one event; the address keeps its query across them. */
export function useEventsNavigation(access: EventsAccess, organizationId: () => string, initial: EventsLocation) {
  const current = shallowRef<EventsLocation>(initial);
  const route = useRoute();
  const router = useRouter();
  async function open(next: EventsLocation): Promise<boolean> {
    if (access.busy.value) return false;
    const path = eventsPath(organizationId(), next);
    const state = next.view === 'event' ? { state: eventsOriginState('feed') } : {};
    if (route.path !== path && (await router.push({ path, query: route.query, ...state }))) return false;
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
