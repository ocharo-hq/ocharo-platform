import './index.css';

import { createApp } from 'vue';

import { DefaultRetryPolicy } from '@wod-sdk-beta/fe/foundation/resilience';
import { createQueryClient, queryPlugin } from '@wod-sdk-beta/fe/query';

import AppRoot from './AppRoot.vue';
import { createDeskRouter } from './router/DeskRoutes';
import { loadOcharoApps, ocharoAppsPlugin, reportOcharoAppsStartup } from '@/application/common/hooks/UseOcharoApps';
import { initializeUiLocale } from '@/application/common/hooks/UseUiLocale';

initializeUiLocale();

const queryClient = createQueryClient({ retry: { ...DefaultRetryPolicy, maxRetries: 0 } });
const router = createDeskRouter();
const app = createApp(AppRoot).use(queryPlugin(queryClient)).use(router);
app.onUnmount(() => queryClient.clear());
// Mounts once the first route and the app addresses resolve; a failure of either still mounts, with its fallback.
void Promise.all([loadOcharoApps(), router.isReady().catch(() => undefined)]).then(([ocharoApps]) => {
  app.use(ocharoAppsPlugin(ocharoApps.addresses)).mount('#app');
  // The feedback host subscribes as the app mounts, so startup problems are reported once it is up.
  reportOcharoAppsStartup(ocharoApps);
});

if (import.meta.hot) import.meta.hot.dispose(() => app.unmount());
