import { computed, shallowRef } from 'vue';
import { useBffAuth } from '@wod-sdk-beta/fe/auth';
import { EventsPermission, identityStrategy, SignInErrorParameter } from '@/integration/common/IdentitySession';
import { useUiLocale } from '@/application/common/hooks/UseUiLocale';
import { notifyError } from './UseFeedback';

const signingOut = shallowRef(false);

/** The page's own address without a failed sign-in's marker. */
function currentPath(): string {
  const query = new URLSearchParams(globalThis.location.search);
  query.delete(SignInErrorParameter);
  const search = query.toString();
  return globalThis.location.pathname + (search ? `?${search}` : '');
}

/** Provides access to the Ocharo session: who is signed in and what the person may do. */
export function useIdentitySession() {
  const auth = useBffAuth();
  const { t } = useUiLocale();
  const isAuthenticated = computed(() => auth.isAuthenticated);
  const person = computed(() => auth.person);
  const can = (permission: string) => auth.hasPermission(permission);
  /** A signed-in person whose organization grants no `events:read`: the API answers 404 to every route. */
  const organizationDenied = computed(() => auth.user !== null && !can(EventsPermission.Read));

  /** Ends the session and leaves through Identity's sign-out; a failure is reported and the session read again. */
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
    isAuthenticated,
    person,
    organizationDenied,
    /** The session's organization; `null` for a person acting in none. */
    organization: computed(() => auth.organization),
    canRead: computed(() => can(EventsPermission.Read)),
    canEdit: computed(() => can(EventsPermission.Track)),
    /** Whether the person sets the organization's Telegram delivery (`events:admin`). */
    canAdmin: computed(() => can(EventsPermission.Admin)),
    signingOut,
    signOut,
    /** The sign-in address that comes back to `returnUrl`, by default this page without a failed sign-in's marker. */
    signInHref: (returnUrl = currentPath()) => identityStrategy.signInUrl(returnUrl),
    /** Whether this page is where a failed sign-in came back to (`signInError`). */
    signInFailed: () => new URLSearchParams(globalThis.location.search).has(SignInErrorParameter),
    /** Re-reads the session, as after signing in again in another tab. */
    reconnect: () => auth.refresh(),
  };
}
