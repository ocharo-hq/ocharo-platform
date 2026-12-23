import './index.css';

import { createApp } from 'vue';
import { queryPlugin } from '@wod-sdk-beta/fe/query';

import { loadOcharoApps, ocharoAppsPlugin, reportOcharoAppsStartup } from '../application/common/hooks/UseOcharoApps';
import { initializeUiLocale } from '../application/common/hooks/UseUiLocale';
import AppRoot from './AppRoot.vue';
import { createEventsQueryClient } from './EventsQueryClient';
import { createEventsRouter } from './EventsRouter';

initializeUiLocale();

// A failed or late read of the runtime settings falls back to the build-time addresses.
void loadOcharoApps().then((startup) => {
  createApp(AppRoot)
    .use(createEventsRouter())
    .use(queryPlugin(createEventsQueryClient()))
    .use(ocharoAppsPlugin(startup))
    .mount('#root');
  // The toast host subscribes as the app mounts, so startup problems are reported once it is up.
  reportOcharoAppsStartup(startup);
});
