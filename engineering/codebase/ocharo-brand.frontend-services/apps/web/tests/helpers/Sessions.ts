import { vi } from 'vitest';

import { OwnerSession } from './BrandApp';

/** The session of the organization's other member, `sub`, with the owner's permissions. */
export function memberSession(sub: string, permissions = OwnerSession.permissions) {
  return { ...OwnerSession, person: { ...OwnerSession.person, sub }, permissions };
}

/** Makes the session route answer `session` from now on, as after a sign-in in another tab. */
export function serveSession(session: Record<string, unknown>): void {
  const previous = globalThis.fetch;
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      String(input instanceof Request ? input.url : input).includes('/api/identity/session')
        ? Promise.resolve(Response.json({ data: session }))
        : previous(input, init),
    ),
  );
}
