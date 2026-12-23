import {
  createAppRouter,
  type GuardDecision,
  type RouteConfig,
  type RouteGuard,
  type RouteHandle,
} from '@wod-sdk-beta/fe/router';

import { useUiLocale } from '../application/shared/UseUiLocale';
import type { CatalogueSection } from '../domain/shared/CatalogueSections';
import { DocumentTitleSuffix } from '../domain/shared/DocumentTitle';
import {
  ensureSession,
  identityStrategy,
  sessionReachable,
  SignInErrorParameter,
} from '../integration/common/IdentitySession';

/** Whether `pathname` is the published reader (`/c/{slug}`): anonymous, with no operator session or app menu. */
export function isPublicReaderPath(pathname: string): boolean {
  return pathname.startsWith('/c/');
}

const { t } = useUiLocale();

/** Builds a place's metadata: its English name, and the sidebar section it belongs to, or `null` for none. */
function place(label: string, section: CatalogueSection | null): RouteHandle {
  return { label, section, title: () => t(label) };
}

/** Lets a signed-in person into the operator frame, and sends anyone else to sign in at Ocharo's Identity. */
export const requireCatalogueSession: RouteGuard = async ({ to }): Promise<GuardDecision> => {
  if (await ensureSession()) return true;
  if (SignInErrorParameter in to.query || !sessionReachable()) return true;
  globalThis.location.replace(identityStrategy.signInUrl(to.fullPath));
  return new Promise<never>(() => {});
};

/** The app's code-split places: the authoring ones inside the operator frame, the published reader in its own. */
export const catalogueRoutes: RouteConfig = [
  {
    path: '/c/:slug',
    lazy: () => import('./PublicReaderLayout.vue'),
    children: [
      {
        index: true,
        lazy: () => import('../presentation/public/CatalogueEditionPage.vue'),
        handle: place('Catalogue', null),
      },
    ],
  },
  {
    // Code-split like the pages, so a published edition's visitor never downloads the operator's frame.
    lazy: () => import('./AppLayout.vue'),
    guard: requireCatalogueSession,
    children: [
      {
        index: true,
        lazy: () => import('../presentation/catalogue/ProductsPage.vue'),
        handle: place('Products', 'products'),
      },
      {
        path: 'products/new',
        lazy: () => import('../presentation/catalogue/ProductEditorPage.vue'),
        handle: place('New product', 'products'),
      },
      {
        path: 'products/:id',
        lazy: () => import('../presentation/catalogue/ProductEditorPage.vue'),
        handle: place('Product', 'products'),
      },
      {
        path: 'copy',
        lazy: () => import('../presentation/catalogue/CopyPage.vue'),
        handle: place('Product copy', 'products'),
      },
      {
        path: 'pricing',
        lazy: () => import('../presentation/catalogue/PricingPage.vue'),
        handle: place('Prices', 'products'),
      },
      {
        path: 'print',
        lazy: () => import('../presentation/catalogue/PrintPage.vue'),
        handle: place('Catalogue sheet', 'products'),
      },
      {
        path: 'collections',
        lazy: () => import('../presentation/catalogue/CollectionsPage.vue'),
        handle: place('Collections', 'collections'),
      },
      {
        path: 'catalogues',
        lazy: () => import('../presentation/design/CatalogueGalleryPage.vue'),
        handle: place('Catalogues', 'catalogues'),
      },
      {
        path: 'catalogues/:id/web',
        lazy: () => import('../presentation/design/CatalogueWebDesignerPage.vue'),
        handle: place('Web designer', 'catalogues'),
      },
      {
        path: 'catalogues/:id/pdf',
        lazy: () => import('../presentation/design/CataloguePdfDesignerPage.vue'),
        handle: place('PDF designer', 'catalogues'),
      },
      {
        path: 'stock',
        lazy: () => import('../presentation/catalogue/StockPage.vue'),
        handle: place('Stock', 'stock'),
      },
      {
        path: 'releases',
        lazy: () => import('../presentation/releases/ReleasesPage.vue'),
        handle: place('Releases', 'releases'),
      },
      {
        path: 'settings',
        lazy: () => import('../presentation/catalogue/SettingsPage.vue'),
        handle: place('Settings', 'settings'),
      },
      {
        path: ':pathMatch(.*)*',
        lazy: () => import('../presentation/catalogue/NotFoundPage.vue'),
        handle: place('Page not found', null),
      },
    ],
  },
];

/** Creates the router over `catalogueRoutes`; tests pass memory history. */
export function createCatalogueRouter(options: Parameters<typeof createAppRouter>[1] = {}) {
  return createAppRouter(catalogueRoutes, { titleSuffix: DocumentTitleSuffix, routePersistence: false, ...options });
}
