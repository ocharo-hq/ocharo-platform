import { createAppRouter, lazyPage, type RouteConfig } from '@wod-sdk-beta/fe/router';

import AppLayout from './AppLayout.vue';

/** The app name after each place's title in the document title. */
export const DocumentTitleSuffix = 'Ocharo Trends';

/** Code-split places inside the frame; `label` names the breadcrumb and an unknown path is not found. */
export const trendsRoutes: RouteConfig = [
  {
    layout: AppLayout,
    children: [
      {
        index: true,
        id: 'guides',
        lazy: () => import('../presentation/trends/pages/GuidesPage.vue'),
        handle: { label: 'Trends' },
      },
      {
        path: 'guides/:slug',
        id: 'guide',
        lazy: lazyPage(
          () => import('../presentation/trends/pages/GuidePage.vue'),
          (route) => ({ slug: String(route.params.slug) }),
        ),
        handle: { label: 'Guide', title: 'Guide' },
      },
      {
        path: 'review',
        id: 'review',
        lazy: () => import('../presentation/trends/pages/ReviewPage.vue'),
        handle: { label: 'Review', title: 'Review' },
      },
      {
        path: ':pathMatch(.*)*',
        id: 'not-found',
        lazy: () => import('../presentation/common/pages/NotFoundPage.vue'),
        handle: { label: 'Page not found', title: 'Page not found' },
      },
    ],
  },
];

/** Creates the router over `trendsRoutes`; tests pass memory history. */
export function createTrendsRouter(options: Parameters<typeof createAppRouter>[1] = {}) {
  return createAppRouter(trendsRoutes, { titleSuffix: DocumentTitleSuffix, routePersistence: false, ...options });
}
