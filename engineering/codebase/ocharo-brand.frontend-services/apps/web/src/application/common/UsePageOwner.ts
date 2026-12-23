import { onBeforeUnmount } from 'vue';

import { useIdentitySession } from './UseIdentitySession';

/** Answers whether the page is still on screen for the person it was opened for; call it in the page's setup. */
export function usePageOwner(): () => boolean {
  const { identity } = useIdentitySession();
  const owner = identity.value;
  let isClosed = false;
  onBeforeUnmount(() => (isClosed = true));
  // A page opened while signed out has no owner to hold it to.
  return () => !isClosed && (owner === null || identity.value === owner);
}
