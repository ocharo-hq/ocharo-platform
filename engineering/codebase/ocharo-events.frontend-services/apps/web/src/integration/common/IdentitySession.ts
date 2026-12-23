import {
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
