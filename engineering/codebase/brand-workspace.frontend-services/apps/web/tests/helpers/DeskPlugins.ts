import type { Plugin } from 'vue';

import { DefaultRetryPolicy } from '@wod-sdk-beta/fe/foundation/resilience';
import { createQueryClient, queryPlugin } from '@wod-sdk-beta/fe/query';

import { deskRouter } from './DeskRouter';
import { stubLayout } from './Layout';

/** A query cache of its own, as every signed-in document has. */
export const deskCache = (): Plugin =>
  queryPlugin(createQueryClient({ retry: { ...DefaultRetryPolicy, maxRetries: 0 } }));

/** What a page mounts into: a cache of its own and the router at the current address. */
export async function deskPlugins(): Promise<Plugin[]> {
  stubLayout();
  return [deskCache(), await deskRouter()];
}
