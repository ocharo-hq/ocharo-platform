import {
  AuthStatus,
  BffSessionExtensions,
  createAuthBridge,
  createBffStrategy,
  type AuthStrategyHost,
  type BffStrategy,
  type BffUser,
} from '@wod-sdk-beta/fe/auth';
import { createApiClient, wodEnvelope, type ApiClient } from '@wod-sdk-beta/fe/foundation/http';

/** The permissions Ocharo's Identity grants Catalogue's client, as the session route lists them. */
export const CataloguePermission = { Edit: 'catalogue:edit', Approve: 'catalogue:approve' } as const;

/** The query a failed sign-in comes back with (`signInError=callback_failed`). */
export const SignInErrorParameter = 'signInError';

/** The ASP.NET Core refusal of a write whose CSRF token went stale (`code` of the 400 problem). */
const AntiforgeryFailedCode = 'AntiforgeryValidationFailed';

/** The session hub every private request and cached read follows; another person or organization drops both. */
export const identityBridge = createAuthBridge<BffUser>({ getIdentity: BffSessionExtensions.identity });

const bff = createBffStrategy();
let sessionHost: AuthStrategyHost<BffUser> | undefined;
let reachable = true;

/** Catalogue's Identity BFF session at `/api/identity`, which also notes whether its last read was answered. */
export const identityStrategy: BffStrategy = {
  ...bff,
  async resolveUser(context) {
    const outcome = await bff.resolveUser(context);
    if (outcome.ok) reachable = true;
    else if (outcome.failure.type !== 'cancelled') reachable = false;
    return outcome;
  },
  connect(host) {
    sessionHost = host;
    const disconnect = bff.connect?.(host);
    return () => {
      if (sessionHost === host) sessionHost = undefined;
      disconnect?.();
    };
  },
};

/** Whether the last session read reached the API; a visit it did not reach opens and offers sign-in instead. */
export function sessionReachable(): boolean {
  return reachable;
}

/** Re-reads the session without leaving it, so the permissions follow a refusal; a no-op before the app mounts. */
export async function revalidateSession(): Promise<void> {
  await sessionHost?.revalidate();
}

/** Settles the session, reading it when nothing has yet, and answers whether it is signed in. */
export async function ensureSession(): Promise<boolean> {
  if (identityBridge.getSession().status === AuthStatus.Unknown) void revalidateSession();
  return identityBridge.isAuthenticated();
}

/** Reads a refusal's problem `code` without consuming the response the transport decodes. */
async function problemCode(response: Response): Promise<unknown> {
  try {
    const body: unknown = await response.clone().json();
    return typeof body === 'object' && body !== null ? (body as { code?: unknown }).code : undefined;
  } catch {
    return undefined;
  }
}

/** Sends a request and re-reads the session after a refusal it can explain; the refused write is never replayed. */
const refusalAwareFetch: typeof fetch = async (input, init) => {
  const response = await globalThis.fetch(input, init);
  if (response.status === 403 || (response.status === 400 && (await problemCode(response)) === AntiforgeryFailedCode))
    void revalidateSession();
  return response;
};

/** The transport of every private Catalogue call: the SDK envelope, the session's CSRF token and scope, no retry. */
export const catalogueHttp: ApiClient = createApiClient({
  envelope: wodEnvelope,
  retry: false,
  scope: identityBridge.scope,
  onUnauthorized: identityBridge.onUnauthorized,
  antiforgery: identityStrategy.antiforgery,
  fetch: refusalAwareFetch,
});
