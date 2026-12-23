import { onScopeDispose, shallowRef, watch } from 'vue';
import { useRouter, type RouteLocationNormalized } from 'vue-router';
import { BlockerState, useNavigationBlocker } from '@wod-sdk-beta/fe/router';

import { useUiLocale } from '../shared/UseUiLocale';
import { requestConfirmation } from './UseFeedback';

/** Defines the leave question's copy and the navigations that keep the edits. */
export interface UnsavedGuardOptions {
  /** The question's message key; asks about discarding unsaved changes when omitted. */
  readonly message?: string;
  /** The confirming button's message key; `Discard changes` when omitted. */
  readonly confirmLabel?: string;
  /** Whether a navigation keeps the edits and passes unasked; one within the same path always does. */
  readonly allow?: (to: RouteLocationNormalized, from: RouteLocationNormalized) => boolean;
}

/** Manages the question before unsaved edits are lost to a navigation, a reload or a closed tab. */
export function useUnsavedGuard(isDirty: () => boolean, options: UnsavedGuardOptions = {}): void {
  const { t } = useUiLocale();
  const router = useRouter();
  const passes = shallowRef(false);
  /** How far the browser's own Back or Forward went, read before the guards of that navigation; 0 for a link. */
  let step = 0;
  /** How far the held navigation goes, so an accepted Back steps back instead of adding an entry. */
  let heldStep = 0;
  let isAccepted = false;
  onScopeDispose(
    router.options.history.listen((_to, _from, { delta }) => {
      step = delta;
    }),
  );

  // Registered ahead of the blocker's own guard, which reads the verdict on the same navigation.
  onScopeDispose(
    router.beforeEach((to, from) => {
      passes.value = isAccepted || to.path === from.path || (options.allow?.(to, from) ?? false);
      heldStep = step;
      step = 0;
      isAccepted = false;
    }),
  );
  const blocker = useNavigationBlocker(() => isDirty() && !passes.value);
  // The verdict ends with its navigation, so closing the tab afterwards still warns.
  onScopeDispose(
    router.afterEach(() => {
      passes.value = false;
    }),
  );

  watch(
    () => blocker.state,
    async (state) => {
      if (state !== BlockerState.Blocked) return;
      const back = heldStep;
      const hasConsent = await requestConfirmation(t(options.message ?? 'Discard unsaved changes?'), {
        confirmLabel: t(options.confirmLabel ?? 'Discard changes'),
      });
      if (hasConsent && !back) return blocker.proceed();
      blocker.reset();
      isAccepted = hasConsent;
      if (hasConsent) router.go(back);
    },
  );
}
