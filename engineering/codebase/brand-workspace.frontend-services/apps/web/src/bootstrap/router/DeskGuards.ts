import type { Router } from 'vue-router';

import type { AccessControls } from '@/application/common/hooks/UseAccess';

/** Installs Desk's navigation guard, which asks the session controls before every move; returns its remover. */
export function installDeskGuards(router: Router, access: Pick<AccessControls, 'admit'>): () => void {
  // Only a fragment link makes an entry without a state; an editor's own address may differ from the router's.
  let followsFragment = false;
  const note = (event: PopStateEvent) => (followsFragment = !event.state);
  window.addEventListener('popstate', note, { capture: true });
  const remove = router.beforeEach((to, from) => {
    to.meta.followsFragment = followsFragment && to.hash !== '';
    followsFragment = false;
    return access.admit(to, from);
  });
  return () => {
    window.removeEventListener('popstate', note, { capture: true });
    remove();
  };
}
