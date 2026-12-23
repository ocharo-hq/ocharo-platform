import { computed, shallowRef } from 'vue';
import { AuthStatus, BffSessionExtensions, useBffAuth } from '@wod-sdk-beta/fe/auth';
import {
  CataloguePermission,
  identityBridge,
  identityStrategy,
  SignInErrorParameter,
} from '../../integration/common/IdentitySession';
import { useUiLocale } from '../shared/UseUiLocale';
import { notifyError } from './UseFeedback';

// The session as the bridge publishes it: the app root's provider settles it, every reader follows it.
const session = shallowRef(identityBridge.getSession());
/** The last person and organization signed in; a session that ends keeps it, so only another one differs. */
const identity = shallowRef<string | null>(null);
function follow(next: typeof session.value): void {
  session.value = next;
  if (next.status === AuthStatus.Authenticated && next.user) identity.value = BffSessionExtensions.identity(next.user);
}
follow(session.value);
identityBridge.subscribeSession(follow);
const user = computed(() => (session.value.status === AuthStatus.Authenticated ? session.value.user : null));
/** The rights the controls follow: editing, and publishing beside it; the API checks both again. */
const canEdit = computed(() => BffSessionExtensions.hasPermission(user.value, CataloguePermission.Edit));
const canApprove = computed(
  () => canEdit.value && BffSessionExtensions.hasPermission(user.value, CataloguePermission.Approve),
);
const signingOut = shallowRef(false);

/** Provides access to the Ocharo session: who is signed in and what they may do. */
export function useIdentitySession() {
  return {
    isAuthenticated: computed(() => user.value !== null),
    /** Whose page this is: the last person and organization signed in, or null before anyone is. */
    identity: computed(() => identity.value),
    person: computed(() => user.value?.person ?? null),
    canEdit,
    canApprove,
    /** The sign-in address that comes back to `returnUrl`, a local path; anything else comes back to `/`. */
    signInHref: (returnUrl: string) => identityStrategy.signInUrl(returnUrl),
    /** Whether this page is where a failed sign-in came back to (`signInError`). */
    signInFailed: () => new URLSearchParams(globalThis.location.search).has(SignInErrorParameter),
  };
}

/** Answers whether the person a page opened for is still the last one signed in, so nobody saves another’s edits. */
export function usePageOwner(): () => boolean {
  const owner = identity.value;
  return () => identity.value === owner;
}

/** The session's commands, for components under the app root's `AuthProvider`: sign out and read the session again. */
export function useSessionActions() {
  const auth = useBffAuth();
  const { t } = useUiLocale();

  /** Ends the Ocharo sign-in and leaves for Identity; a failure is reported and the session read again. */
  async function signOut(): Promise<void> {
    if (signingOut.value) return;
    signingOut.value = true;
    try {
      const outcome = await auth.signOut();
      if (!outcome.ok && outcome.failure.type !== 'cancelled') {
        notifyError(t('Could not sign out. Try again.'), 'identity:sign-out');
        await auth.refresh();
      }
    } finally {
      signingOut.value = false;
    }
  }

  return {
    signingOut,
    signOut,
    /** Re-reads the session, as after signing in again in another tab. */
    reconnect: () => auth.refresh(),
  };
}
