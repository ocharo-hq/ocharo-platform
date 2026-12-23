import {
  AuthStatus,
  BffSessionExtensions,
  createAuthBridge,
  createBffStrategy,
  type AuthStrategyHost,
  type BffStrategy,
  type BffUser,
} from '@wod-sdk-beta/fe/auth';

/** The permissions the Events API checks in the session's organization. */
export const EventsPermission = { Read: 'events:read', Track: 'events:track', Admin: 'events:admin' } as const;

/** The query a failed sign-in comes back with (`signInError=callback_failed`). */
export const SignInErrorParameter = 'signInError';

/** The Events session hub; another person or organization drops every request and cached read. */
export const identityBridge = createAuthBridge<BffUser>({ getIdentity: BffSessionExtensions.identity });

const bff = createBffStrategy();
let sessionHost: AuthStrategyHost<BffUser> | undefined;

/** Ocharo's Identity session at `/api/identity`: the SDK strategy, whose silent re-read it keeps. */
export const identityStrategy: BffStrategy = {
  ...bff,
  connect(host) {
    sessionHost = host;
    const disconnect = bff.connect?.(host);
    return () => {
      if (sessionHost === host) sessionHost = undefined;
      disconnect?.();
    };
  },
};

/** Re-reads the session without leaving it, so the permissions follow a refusal; a no-op before the app mounts. */
export async function revalidateSession(): Promise<void> {
  await sessionHost?.revalidate();
}

/** The user last signed in at this tab; a session ending in between leaves them standing. */
let tabUser: BffUser | null = null;
/** How many times another person or organization has taken the tab over. */
let takeovers = 0;
const takeoverListeners = new Set<() => void>();
/** Whether that session has ended and nobody has signed in since. */
let ended = false;
const returnListeners = new Set<() => void>();

identityBridge.subscribeSession(({ status, user }) => {
  if (status === AuthStatus.Anonymous) ended = tabUser !== null;
  if (status !== AuthStatus.Authenticated || !user) return;
  const previous = tabOwner();
  const returned = ended;
  ended = false;
  tabUser = user;
  if (previous === null) return;
  if (previous === tabOwner()) {
    if (returned) for (const listener of [...returnListeners]) listener();
    return;
  }
  takeovers += 1;
  for (const listener of [...takeoverListeners]) listener();
});

/** The user last signed in at this tab, an ended session's included; `null` before anyone has. */
export function lastSignedInUser(): BffUser | null {
  return tabUser;
}

/** The person and organization last signed in at this tab, as one key; `null` before anyone has. */
export function tabOwner(): string | null {
  return tabUser && BffSessionExtensions.identity(tabUser);
}

/** Runs `listener` when another person or organization signs in at this tab; returns what stops it. */
export function onPersonChange(listener: () => void): () => void {
  takeoverListeners.add(listener);
  return () => void takeoverListeners.delete(listener);
}

/** Whether the tab's session has ended and nobody has signed in since. */
export function isSessionEnded(): boolean {
  return ended;
}

/** Runs `listener` when the same person signs in again after their session ended; returns what stops it. */
export function onSignInAgain(listener: () => void): () => void {
  returnListeners.add(listener);
  return () => void returnListeners.delete(listener);
}

/** Captures whose tab this is; the check answers false once another person or organization has signed in. */
export function holdTab(): () => boolean {
  const held = takeovers;
  return () => takeovers === held;
}
