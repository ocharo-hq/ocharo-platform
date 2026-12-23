import {
  memoryStorageBroker,
  namespacedBroker,
  sessionStorageStorageBroker,
  type StorageBroker,
} from '@wod-sdk-beta/fe/foundation/storage';

import { useIdentitySession } from './UseIdentitySession';

/** Provides this tab's storage of the person and organization a page opened for; nobody else is offered it. */
export function usePersonalStorage(): StorageBroker {
  const owner = useIdentitySession().identity.value;
  // Before anyone signs in there is nobody to give anything back to.
  return owner === null
    ? memoryStorageBroker()
    : namespacedBroker(sessionStorageStorageBroker, `ocharo-catalogue:${owner}`);
}
