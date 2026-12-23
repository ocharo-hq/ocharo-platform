import {
  createAppRouter,
  type GuardDecision,
  type RouteConfig,
  type RouteGuard,
  type RouteHandle,
} from '@wod-sdk-beta/fe/router';
import type { Router } from 'vue-router';

import { ownPath } from '../application/common/hooks/UseNextPerson';
import { useUiLocale } from '../application/common/hooks/UseUiLocale';
import { eventsPath } from '../domain/common/EventsAddresses';
import type { EventsSection } from '../domain/common/EventsSections';
import {
  identityBridge,
  identityStrategy,
  SignInErrorParameter,
  tabOwner,
} from '../integration/common/IdentitySession';
import AppLayout from './AppLayout.vue';

/** The app name after each place's title in the document title. */
export const DocumentTitleSuffix = 'Ocharo Events';

const { t } = useUiLocale();

/** A place's metadata: its English label and the sidebar entry it belongs to, `null` for none. */
function place(label: string, section: EventsSection | null): RouteHandle {
  return { label, section, title: () => t(label) };
}

/** Lets a signed-in person into the frame; anyone else goes to sign in, unless a sign-in just failed. */
export const requireEventsSession: RouteGuard = async ({ to }): Promise<GuardDecision> => {
  if (await identityBridge.isAuthenticated()) return true;
  if (SignInErrorParameter in to.query) return true;
  await identityStrategy.signIn?.(to.fullPath, {});
  return new Promise<never>(() => {});
};

/** Sends `/` to the events of the session's organization; a person in no organization stays on the not-found place. */
export const openSessionOrganization: RouteGuard = (): GuardDecision => {
  const organizationId = identityBridge.getSession().user?.organization?.id;
  if (!organizationId) return true;
  return { redirect: eventsPath(organizationId.toLowerCase(), { view: 'feed', eventId: null }) };
};

/** The lazily loaded places inside the frame, each under its section; an unknown path is not found. */
export const eventsRoutes: RouteConfig = [
  {
    layout: AppLayout,
    guard: requireEventsSession,
    children: [
      {
        index: true,
        guard: openSessionOrganization,
        lazy: () => import('../presentation/common/pages/NotFoundPage.vue'),
        handle: place('Page not found', null),
      },
      {
        path: 'organizations/:organizationId/events/:view(.*)*',
        lazy: () => import('../presentation/events/pages/EventsRoute.vue'),
        handle: place('Feed', 'feed'),
      },
      {
        path: 'organizations/:organizationId/calendar',
        lazy: () => import('../presentation/events/pages/CalendarRoute.vue'),
        handle: place('Calendar', 'calendar'),
      },
      {
        path: 'organizations/:organizationId/reminders',
        lazy: () => import('../presentation/reminders/pages/RemindersRoute.vue'),
        handle: place('Reminders', 'reminders'),
      },
      {
        path: 'organizations/:organizationId/telegram-delivery',
        lazy: () => import('../presentation/delivery/pages/TelegramDeliveryRoute.vue'),
        handle: place('Telegram delivery', 'telegram'),
      },
      {
        path: ':pathMatch(.*)*',
        lazy: () => import('../presentation/common/pages/NotFoundPage.vue'),
        handle: place('Page not found', null),
      },
    ],
  },
];

/** The history state key naming the person and organization an entry was last open to. */
const EntryOwnerKey = 'eventsOwner';

/** Keeps an entry's query to its owner: anyone else going back to it gets the place without it. */
function keepEntriesToTheirOwner(router: Router): void {
  router.beforeResolve((to) => {
    const entry = router.options.history.state;
    // The state is the target's own only for an entry gone back or forward to, or loaded.
    if (entry.current !== to.fullPath) return true;
    const owner = entry[EntryOwnerKey];
    if (owner === undefined || owner === tabOwner()) return true;
    const path = ownPath(to);
    return path === to.fullPath ? true : { path, replace: true };
  });
  router.afterEach((_to, _from, failure) => {
    const owner = tabOwner();
    if (failure || !owner || window.history.state?.[EntryOwnerKey] === owner) return;
    window.history.replaceState({ ...window.history.state, [EntryOwnerKey]: owner }, '');
  });
}

/** Creates the router over `eventsRoutes`; tests pass memory history. */
export function createEventsRouter(options: Parameters<typeof createAppRouter>[1] = {}) {
  const router = createAppRouter(eventsRoutes, {
    titleSuffix: DocumentTitleSuffix,
    routePersistence: false,
    ...options,
  });
  keepEntriesToTheirOwner(router);
  return router;
}
