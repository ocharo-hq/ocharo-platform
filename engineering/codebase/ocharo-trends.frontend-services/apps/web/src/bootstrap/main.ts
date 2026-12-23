import './index.css';

import { createApp } from 'vue';
import { queryPlugin } from '@wod-sdk-beta/fe/query';

import AppRoot from './AppRoot.vue';
import { createTrendsQueryClient } from './TrendsQueryClient';
import { createTrendsRouter } from './TrendsRouter';

createApp(AppRoot).use(createTrendsRouter()).use(queryPlugin(createTrendsQueryClient())).mount('#root');
